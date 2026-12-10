import type { Receipt } from "./audit";

export type PaymentRow = {
  reference: string;
  campaign_id: string;
  amount_minor: number;
  fee_budget_minor: number;
  currency: string;
  payment_id: string | null;
  checkout_url: string | null;
  status: string;
  mode: string;
  created_at: string;
};
export type ClaimedReceipt = Receipt & {
  lease_token: string;
  signed_cbor: string | null;
};

export async function listReceipts(
  db: D1Database,
  limit = 100,
  offset = 0,
): Promise<Receipt[]> {
  const result = await db
    .prepare(
      "SELECT r.reference, r.record_format, r.amount_minor, r.fee_budget_minor, r.currency, r.campaign_id, r.source_mode, r.paid_at, r.status, r.tx_hash, r.network, p.refunded_minor, p.charged_back_minor FROM receipts r JOIN payments p ON p.reference = r.reference ORDER BY r.paid_at DESC, r.reference LIMIT ? OFFSET ?",
    )
    .bind(limit, offset)
    .all<Receipt>();
  return result.results;
}

export function getPayment(db: D1Database, reference: string) {
  return db
    .prepare("SELECT * FROM payments WHERE reference = ?")
    .bind(reference)
    .first<PaymentRow>();
}

export function getReceipt(db: D1Database, reference: string) {
  return db
    .prepare("SELECT * FROM receipts WHERE reference = ?")
    .bind(reference)
    .first<Receipt>();
}

export async function claimReceipt(db: D1Database, network: string) {
  const now = Math.floor(Date.now() / 1000);
  return db
    .prepare(
      "UPDATE receipts SET lease_token = ?, lease_until = ?, network = COALESCE(network, ?) WHERE reference = (SELECT reference FROM receipts WHERE record_format = 'inline-datum-v1' AND status != 'confirmed' AND lease_until < ? AND (network IS NULL OR network = ?) AND NOT EXISTS (SELECT 1 FROM receipts WHERE lease_until >= ? AND status != 'confirmed') ORDER BY CASE WHEN signed_cbor IS NOT NULL THEN 0 ELSE 1 END, paid_at LIMIT 1) RETURNING *",
    )
    .bind(crypto.randomUUID(), now + 300, network, now, network, now)
    .first<ClaimedReceipt>();
}

export async function allowCheckout(db: D1Database, identity: string) {
  const minute = Math.floor(Date.now() / 60000);
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(identity + ":" + minute),
  );
  const bucket = Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  const result = await db
    .prepare(
      "INSERT INTO checkout_limits (bucket, count, expires_at) VALUES (?, 1, ?) ON CONFLICT(bucket) DO UPDATE SET count = count + 1 RETURNING count",
    )
    .bind(bucket, minute + 2)
    .first<{ count: number }>();
  await db
    .prepare("DELETE FROM checkout_limits WHERE expires_at < ?")
    .bind(minute)
    .run();
  return (result?.count ?? 11) <= 10;
}
