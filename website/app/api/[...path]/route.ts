import { env } from "cloudflare:workers";
import {
  CURRENCY,
  FEE_BUDGET_MINOR,
  decimalAmount,
  ledgerCsv,
  parseAmount,
  receiptObject,
  REFERENCE_PATTERN,
  type Receipt,
} from "@/lib/audit";
import { createMolliePayment, mollieRequest } from "@/lib/mollie";
import { recordProviderPayment } from "@/lib/payments";
import { verifyReceipt } from "@/lib/cardano";
import {
  allowCheckout,
  claimReceipt,
  getPayment,
  getReceipt,
  listReceipts,
  type PaymentRow,
} from "@/lib/store";
import { campaign, paymentMode } from "@/lib/config";

export const dynamic = "force-dynamic";

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function json(value: unknown, status = 200) {
  return Response.json(value, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function database() {
  if (!env.DB)
    throw new HttpError(503, "The ledger database is not configured.");
  return env.DB;
}

function owner(request: Request) {
  const email = request.headers.get("oai-authenticated-user-email");
  if (
    !env.ADMIN_EMAIL ||
    !request.headers.get("oai-authenticated-user-id") ||
    email?.toLowerCase() !== env.ADMIN_EMAIL.toLowerCase()
  ) {
    throw new HttpError(403, "This dashboard is available only to the owner.");
  }
}

async function worker(request: Request) {
  const supplied = request.headers.get("authorization") ?? "";
  const expected = env.AUDIT_WORKER_TOKEN
    ? "Bearer " + env.AUDIT_WORKER_TOKEN
    : "";
  if (!expected || supplied.length !== expected.length)
    throw new HttpError(401, "Worker authentication required.");
  const [a, b] = await Promise.all(
    [supplied, expected].map((value) =>
      crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
    ),
  );
  const left = new Uint8Array(a),
    right = new Uint8Array(b);
  if (left.reduce((difference, byte, i) => difference | (byte ^ right[i]), 0))
    throw new HttpError(401, "Worker authentication required.");
}

function status() {
  return {
    payments: paymentMode(env.MOLLIE_API_KEY),
    cardano: Boolean(
      env.BLOCKFROST_PROJECT_ID &&
      env.CARDANO_OPERATOR_ADDRESS &&
      env.CARDANO_RECEIPT_POLICY_ID &&
      env.CARDANO_RECEIPT_ADDRESS &&
      env.AUDIT_WORKER_TOKEN,
    ),
    network: env.CARDANO_NETWORK ?? "preview",
    currency: CURRENCY,
  };
}

async function body(request: Request) {
  const text = await request.text();
  if (text.length > 50000) throw new HttpError(413, "Request is too large.");
  try {
    const data: unknown = JSON.parse(text);
    if (!data || typeof data !== "object" || Array.isArray(data))
      throw new Error("Expected an object.");
    return data as Record<string, unknown>;
  } catch {
    throw new HttpError(400, "Invalid request body.");
  }
}

async function checkout(request: Request) {
  if (paymentMode(env.MOLLIE_API_KEY) === "not_configured" || !env.SITE_ORIGIN)
    throw new HttpError(
      503,
      "Card payments are not enabled yet. The organiser needs to connect Mollie.",
    );
  const origin = new URL(env.SITE_ORIGIN).origin;
  if (request.headers.get("origin") !== origin)
    throw new HttpError(403, "Checkout must be started on this website.");
  const data = await body(request);
  let amountMinor: number;
  try {
    amountMinor = parseAmount(data.amount);
  } catch (error) {
    throw new HttpError(400, (error as Error).message);
  }
  if (data.campaign !== campaign.id || typeof data.requestId !== "string")
    throw new HttpError(400, "Invalid campaign or request reference.");
  const reference = "TX-" + data.requestId;
  if (!REFERENCE_PATTERN.test(reference))
    throw new HttpError(400, "Invalid request reference.");
  const db = database();
  if (
    !(await allowCheckout(
      db,
      request.headers.get("cf-connecting-ip") ?? "anonymous",
    ))
  )
    throw new HttpError(
      429,
      "Too many checkout attempts. Please wait one minute.",
    );
  const mode = paymentMode(env.MOLLIE_API_KEY);
  await db
    .prepare(
      "INSERT INTO payments (reference, campaign_id, amount_minor, fee_budget_minor, currency, mode, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(reference) DO NOTHING",
    )
    .bind(
      reference,
      campaign.id,
      amountMinor,
      FEE_BUDGET_MINOR,
      CURRENCY,
      mode,
      new Date().toISOString(),
    )
    .run();
  const saved = await getPayment(db, reference);
  if (!saved || saved.amount_minor !== amountMinor || saved.mode !== mode)
    throw new HttpError(
      409,
      "This request reference has already been used for another payment.",
    );
  if (saved.checkout_url)
    return json({ reference, checkoutUrl: saved.checkout_url });
  const payment = await createMolliePayment(
    env.MOLLIE_API_KEY!,
    origin,
    reference,
    amountMinor,
    campaign.name,
  );
  const checkoutUrl = payment._links.checkout?.href;
  if (
    !checkoutUrl ||
    !/^tr_[A-Za-z0-9]+$/.test(payment.id) ||
    new URL(checkoutUrl).protocol !== "https:" ||
    !new URL(checkoutUrl).hostname.endsWith(".mollie.com")
  ) {
    throw new HttpError(502, "Mollie did not return a valid checkout link.");
  }
  await db
    .prepare(
      "UPDATE payments SET payment_id = ?, checkout_url = ? WHERE reference = ? AND payment_id IS NULL",
    )
    .bind(payment.id, checkoutUrl, reference)
    .run();
  return json({ reference, checkoutUrl });
}

async function webhook(request: Request) {
  if (!env.MOLLIE_API_KEY)
    throw new HttpError(503, "Payment provider is not configured.");
  const raw = await request.text();
  if (raw.length > 2048) throw new HttpError(413, "Request is too large.");
  const id = new URLSearchParams(raw).get("id");
  if (!id || !/^tr_[A-Za-z0-9]+$/.test(id))
    throw new HttpError(400, "Invalid payment ID.");
  const db = database();
  const saved = await db
    .prepare("SELECT * FROM payments WHERE payment_id = ?")
    .bind(id)
    .first<PaymentRow>();
  if (!saved) return json({ received: true });
  const payment = await mollieRequest(env.MOLLIE_API_KEY, "/" + id);
  await recordProviderPayment(db, saved, payment);
  return json({ received: true });
}

async function handle(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api\//, "");
  if (request.method === "GET" && path === "status") return json(status());
  if (request.method === "GET" && path === "ledger") {
    const offset = Number(url.searchParams.get("offset") ?? 0);
    if (!Number.isSafeInteger(offset) || offset < 0)
      throw new HttpError(400, "Invalid page offset.");
    const rows = await listReceipts(database(), 101, offset);
    const totals = await database()
      .prepare(
        "SELECT COUNT(*) AS count, COALESCE(SUM(amount_minor), 0) AS total_minor, COALESCE(SUM(amount_minor - fee_budget_minor), 0) AS project_minor, COALESCE(SUM(fee_budget_minor), 0) AS fee_budget_minor, COALESCE(SUM(CASE WHEN status = 'confirmed' THEN 1 ELSE 0 END), 0) AS recorded FROM receipts WHERE source_mode = 'live'",
      )
      .first();
    return json({
      rows: rows.slice(0, 100),
      nextOffset: rows.length > 100 ? offset + 100 : null,
      totals,
    });
  }
  if (request.method === "GET" && path === "export") {
    const rows: Receipt[] = [];
    for (let offset = 0; ; offset += 1000) {
      const page = await listReceipts(database(), 1000, offset);
      rows.push(...page);
      if (page.length < 1000) break;
      if (rows.length >= 100000)
        throw new HttpError(413, "This ledger needs a paginated export.");
    }
    return new Response(ledgerCsv(rows), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="trace-ledger.csv"',
        "Cache-Control": "no-store",
      },
    });
  }
  if (request.method === "GET" && path.startsWith("payment/")) {
    const saved = await getPayment(database(), path.slice(8));
    if (!saved) throw new HttpError(404, "Payment not found.");
    return json({
      reference: saved.reference,
      status: saved.status,
      mode: saved.mode,
    });
  }
  if (request.method === "GET" && path.startsWith("verify/")) {
    const receipt = await getReceipt(database(), path.slice(7));
    if (!receipt) throw new HttpError(404, "Receipt not found.");
    const verification = await verifyReceipt(env, receipt);
    if (verification.verified)
      await database()
        .prepare("UPDATE receipts SET status = 'confirmed' WHERE reference = ?")
        .bind(receipt.reference)
        .run();
    else if (
      receipt.status === "confirmed" &&
      verification.state !== "unavailable"
    )
      await database()
        .prepare("UPDATE receipts SET status = 'submitted' WHERE reference = ?")
        .bind(receipt.reference)
        .run();
    return json({
      receipt: {
        reference: receipt.reference,
        amount: decimalAmount(receipt.amount_minor),
        currency: receipt.currency,
        txHash: receipt.tx_hash,
        network: receipt.network,
      },
      ...verification,
    });
  }
  if (request.method === "GET" && path === "admin") {
    owner(request);
    const attempts = await database()
      .prepare(
        "SELECT status, mode, COUNT(*) AS count FROM payments GROUP BY status, mode",
      )
      .all();
    return json({
      ...status(),
      attempts: attempts.results,
      rows: await listReceipts(database()),
    });
  }
  if (request.method === "POST" && path === "payments")
    return checkout(request);
  if (request.method === "POST" && path === "webhooks/mollie")
    return webhook(request);
  if (request.method === "POST" && path.startsWith("anchor/")) {
    await worker(request);
    if (!status().cardano)
      throw new HttpError(
        503,
        "Configure the Cardano provider and operator address first.",
      );
    const network = env.CARDANO_NETWORK ?? "preview";
    const db = database();
    if (path === "anchor/claim") {
      const receipt = await claimReceipt(db, network);
      return json({
        receipt,
        object: receipt ? receiptObject(receipt) : null,
        policyId: env.CARDANO_RECEIPT_POLICY_ID,
        contractAddress: env.CARDANO_RECEIPT_ADDRESS,
        network,
        operatorAddress: env.CARDANO_OPERATOR_ADDRESS,
      });
    }
    const data = await body(request);
    if (
      typeof data.reference !== "string" ||
      typeof data.leaseToken !== "string"
    )
      throw new HttpError(400, "Missing receipt lease.");
    const receipt = await db
      .prepare(
        "SELECT * FROM receipts WHERE reference = ? AND lease_token = ? AND lease_until >= ?",
      )
      .bind(data.reference, data.leaseToken, Math.floor(Date.now() / 1000))
      .first<Receipt>();
    if (!receipt)
      throw new HttpError(
        409,
        "The receipt lease expired or belongs to another worker.",
      );
    if (path === "anchor/prepare") {
      if (
        typeof data.txHash !== "string" ||
        !/^[0-9a-f]{64}$/.test(data.txHash) ||
        typeof data.signedCbor !== "string" ||
        !/^(?:[0-9a-f]{2}){1,16384}$/.test(data.signedCbor)
      )
        throw new HttpError(400, "Invalid signed transaction.");
      if (receipt.tx_hash && receipt.tx_hash !== data.txHash)
        throw new HttpError(
          409,
          "This receipt already has a prepared transaction. Retry the original transaction.",
        );
      await db
        .prepare(
          "UPDATE receipts SET tx_hash = ?, signed_cbor = ?, status = 'prepared' WHERE reference = ? AND lease_token = ? AND tx_hash IS NULL",
        )
        .bind(data.txHash, data.signedCbor, data.reference, data.leaseToken)
        .run();
      return json({ prepared: true });
    }
    if (path === "anchor/submitted") {
      if (!receipt.tx_hash)
        throw new HttpError(
          409,
          "Prepare the transaction before submitting it.",
        );
      await db
        .prepare(
          "UPDATE receipts SET status = 'submitted' WHERE reference = ? AND lease_token = ? AND status = 'prepared'",
        )
        .bind(data.reference, data.leaseToken)
        .run();
      return json({ submitted: true });
    }
    if (path === "anchor/check") {
      const result = await verifyReceipt(env, receipt);
      if (result.verified)
        await db
          .prepare(
            "UPDATE receipts SET status = 'confirmed', lease_until = 0, lease_token = NULL WHERE reference = ?",
          )
          .bind(data.reference)
          .run();
      return json(result);
    }
  }
  throw new HttpError(404, "Endpoint not found.");
}

async function dispatch(request: Request) {
  try {
    return await handle(request);
  } catch (error) {
    if (error instanceof HttpError)
      return json({ error: error.message }, error.status);
    console.error(
      "Request failed",
      error instanceof Error ? error.message : "Unknown error",
    );
    return json(
      {
        error:
          "The service could not complete this request. Please try again shortly.",
      },
      502,
    );
  }
}

export const GET = dispatch;
export const POST = dispatch;
