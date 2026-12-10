import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import {
  CURRENCY,
  contributionAllocation,
  decimalAmount,
  ledgerCsv,
  matchesMetadata,
  parseAmount,
  receiptMetadata,
  type Receipt,
} from "../lib/audit";
import { verifyReceipt } from "../lib/cardano";
import { createMolliePayment, type MolliePayment } from "../lib/mollie";
import { recordProviderPayment } from "../lib/payments";
import {
  claimReceipt,
  getPayment,
  listReceipts,
  type PaymentRow,
} from "../lib/store";

const reference = "TX-08ed2d36-1f24-4b9e-933c-ecbda10a67bb";
const expected: PaymentRow = {
  reference,
  amount_minor: 2500,
  fee_budget_minor: 100,
  currency: CURRENCY,
  campaign_id: "garden",
  payment_id: "tr_test123",
  checkout_url: "https://checkout.mollie.com/test",
  status: "open",
  mode: "test",
  created_at: "2026-12-10T12:00:00Z",
};
const paid: MolliePayment = {
  id: expected.payment_id!,
  mode: "test",
  status: "paid",
  amount: { currency: "EUR", value: "25.00" },
  metadata: { reference },
  paidAt: "2026-12-10T12:01:00Z",
  _links: {},
};
const receipt: Receipt = {
  reference,
  record_format: "metadata-v1",
  amount_minor: 2500,
  fee_budget_minor: 100,
  currency: "EUR",
  campaign_id: "garden",
  source_mode: "test",
  paid_at: paid.paidAt!,
  status: "submitted",
  tx_hash: "a".repeat(64),
  network: "preview",
};

function testDatabase() {
  const sqlite = new DatabaseSync(":memory:");
  const migrations = new URL("../drizzle/", import.meta.url);
  for (const file of readdirSync(migrations)
    .filter((file) => file.endsWith(".sql"))
    .sort()) {
    sqlite.exec(readFileSync(new URL(file, migrations), "utf8"));
  }
  function prepare(sql: string) {
    let values: (string | number | null)[] = [];
    return {
      bind(...args: (string | number | null)[]) {
        values = args;
        return this;
      },
      async first() {
        return sqlite.prepare(sql).get(...values) ?? null;
      },
      async all() {
        return { results: sqlite.prepare(sql).all(...values) };
      },
      async run() {
        return sqlite.prepare(sql).run(...values);
      },
    };
  }
  const db = {
    prepare,
    async batch(statements: ReturnType<typeof prepare>[]) {
      sqlite.exec("BEGIN");
      try {
        for (const statement of statements) await statement.run();
        sqlite.exec("COMMIT");
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  } as unknown as D1Database;
  sqlite
    .prepare(
      "INSERT INTO payments (reference, campaign_id, amount_minor, currency, payment_id, checkout_url, status, mode, created_at, fee_budget_minor) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .run(
      reference,
      "garden",
      2500,
      "EUR",
      expected.payment_id,
      expected.checkout_url,
      "open",
      "test",
      expected.created_at,
      expected.fee_budget_minor,
    );
  return { db, sqlite };
}

test("amounts use exact integer cents and reject ambiguous or invalid inputs", () => {
  assert.equal(parseAmount("25.01"), 2501);
  assert.equal(parseAmount("10"), 1000);
  assert.equal(parseAmount("10.01"), 1001);
  assert.equal(parseAmount("10000.00"), 1000000);
  assert.equal(decimalAmount(2501), "25.01");
  for (const value of [
    "0",
    "1",
    "9.99",
    "-1",
    "1e3",
    "25,50",
    "1.001",
    "10000.01",
    "Infinity",
    25,
    null,
  ])
    assert.throws(() => parseAmount(value));
});

test("the on-chain payload contains only the opaque reference and integer amount", () => {
  assert.deepEqual(receiptMetadata(receipt), {
    transaction: reference,
    amount: 2500,
  });
  assert(matchesMetadata(receipt, { transaction: reference, amount: 2500 }));
  assert(!matchesMetadata(receipt, { transaction: reference, amount: "2500" }));
  assert(!matchesMetadata(receipt, { transaction: reference, amount: 2501 }));
  assert(
    !matchesMetadata(receipt, {
      transaction: reference,
      amount: 2500,
      email: "not-allowed@example.test",
    }),
  );
});

test("the included €1 budget leaves €9 from the minimum €10 contribution", () => {
  assert.deepEqual(contributionAllocation(parseAmount("10")), {
    projectMinor: 900,
    feeBudgetMinor: 100,
  });
  assert.deepEqual(contributionAllocation(parseAmount("25.01")), {
    projectMinor: 2401,
    feeBudgetMinor: 100,
  });
  assert.deepEqual(contributionAllocation(2500, 0), {
    projectMinor: 2500,
    feeBudgetMinor: 0,
  });
  assert.throws(() => contributionAllocation(1000, 1001));
  assert.throws(() => contributionAllocation(1000, -100));
  assert.throws(() => contributionAllocation(1000.5));
});

test("fee policy is stored per receipt and never added to historical payments", async () => {
  const { db, sqlite } = testDatabase();
  try {
    sqlite
      .prepare("UPDATE payments SET fee_budget_minor = 0 WHERE reference = ?")
      .run(reference);
    const historical = await getPayment(db, reference);
    assert(historical);
    await recordProviderPayment(db, historical, paid);
    await recordProviderPayment(db, expected, paid);
    const rows = await listReceipts(db);
    assert.equal(rows[0].fee_budget_minor, 0);
    assert.equal(rows[0].amount_minor, 2500);
  } finally {
    sqlite.close();
  }
});

test("Mollie checkout uses server-defined amounts and a stable idempotency reference", async (t) => {
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "https://api.mollie.com/v2/payments");
    const body = JSON.parse(String(init.body));
    assert.deepEqual(body.amount, { currency: "EUR", value: "25.00" });
    assert.equal(body.method, "creditcard");
    assert.equal(body.webhookUrl, "https://example.test/api/webhooks/mollie");
    assert.deepEqual(body.metadata, { reference });
    assert.equal(
      (init.headers as Record<string, string>)["Idempotency-Key"],
      reference,
    );
    return Response.json(paid);
  });
  await createMolliePayment(
    "test_example",
    "https://example.test",
    reference,
    2500,
    "Garden",
  );
});

test("only paid provider responses create receipts; webhook replays do not duplicate them", async () => {
  const { db, sqlite } = testDatabase();
  try {
    for (const status of [
      "open",
      "pending",
      "authorized",
      "failed",
      "expired",
      "canceled",
    ]) {
      await recordProviderPayment(db, expected, { ...paid, status });
      assert.equal((await listReceipts(db)).length, 0);
    }
    await recordProviderPayment(db, expected, paid);
    await recordProviderPayment(db, expected, paid);
    const rows = await listReceipts(db);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].status, "queued");
    assert.equal(rows[0].amount_minor, 2500);
    assert.equal(rows[0].fee_budget_minor, 100);
    assert.equal((await getPayment(db, reference))?.status, "paid");
  } finally {
    sqlite.close();
  }
});

test("mismatched references, amounts, currencies, modes and IDs cannot become receipts", async () => {
  const { db, sqlite } = testDatabase();
  try {
    for (const payment of [
      { ...paid, amount: { currency: "EUR", value: "25.01" } },
      { ...paid, amount: { currency: "USD", value: "25.00" } },
      { ...paid, id: "tr_other" },
      { ...paid, mode: "live" as const },
      { ...paid, metadata: { reference: "other" } },
      { ...paid, paidAt: undefined },
    ])
      await assert.rejects(recordProviderPayment(db, expected, payment));
    assert.equal((await listReceipts(db)).length, 0);
  } finally {
    sqlite.close();
  }
});

test("refunds update provider state without rewriting the original immutable receipt", async () => {
  const { db, sqlite } = testDatabase();
  try {
    await recordProviderPayment(db, expected, paid);
    await recordProviderPayment(db, expected, {
      ...paid,
      amountRefunded: { value: "10.00" },
    });
    const rows = await listReceipts(db);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].amount_minor, 2500);
    assert.equal(rows[0].refunded_minor, 1000);
  } finally {
    sqlite.close();
  }
});

test("only one worker can lease receipts; a prepared transaction is retained for retry", async () => {
  const { db, sqlite } = testDatabase();
  try {
    await recordProviderPayment(db, expected, paid);
    const first = await claimReceipt(db, "preview");
    assert(first?.lease_token);
    assert.equal(await claimReceipt(db, "preview"), null);
    sqlite
      .prepare(
        "UPDATE receipts SET lease_until = 0, signed_cbor = 'deadbeef', tx_hash = ?, status = 'prepared'",
      )
      .run("a".repeat(64));
    const retry = await claimReceipt(db, "preview");
    assert.equal(retry?.signed_cbor, "deadbeef");
    assert.equal(retry?.tx_hash, "a".repeat(64));
    assert.notEqual(retry?.lease_token, first?.lease_token);
  } finally {
    sqlite.close();
  }
});

test("Cardano verification checks the payload, network, issuing input and confirmations", async (t) => {
  let amount = 2500;
  let operator = "operator";
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url.endsWith("/metadata"))
      return Response.json([
        { label: "1741", json_metadata: { transaction: reference, amount } },
      ]);
    if (url.endsWith("/utxos"))
      return Response.json({ inputs: [{ address: operator }] });
    if (url.endsWith("/blocks/latest")) return Response.json({ height: 110 });
    return Response.json({ block_height: 100, valid_contract: true });
  });
  const env = {
    BLOCKFROST_PROJECT_ID: "preview_example",
    CARDANO_NETWORK: "preview" as const,
    CARDANO_OPERATOR_ADDRESS: "operator",
  };
  const result = await verifyReceipt(env, receipt);
  assert.equal(result.verified, true);
  assert.equal(result.confirmations, 11);
  amount = 2501;
  assert.equal((await verifyReceipt(env, receipt)).verified, false);
  amount = 2500;
  operator = "another-wallet";
  assert.equal((await verifyReceipt(env, receipt)).verified, false);
  assert.equal(
    (await verifyReceipt(env, { ...receipt, network: "mainnet" })).state,
    "mismatch",
  );
});

test("unsubmitted, unconfigured and unindexed receipts never report as verified", async (t) => {
  const env = {
    BLOCKFROST_PROJECT_ID: "preview_example",
    CARDANO_NETWORK: "preview" as const,
    CARDANO_OPERATOR_ADDRESS: "operator",
  };
  assert.equal((await verifyReceipt({}, receipt)).verified, false);
  assert.equal(
    (await verifyReceipt(env, { ...receipt, tx_hash: null })).state,
    "queued",
  );
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(null, { status: 404 }),
  );
  assert.equal((await verifyReceipt(env, receipt)).state, "pending");
});

test("CSV exports retain exact cents, test labels and chain references", () => {
  const csv = ledgerCsv([receipt]);
  assert(csv.includes('"2500","EUR","test"'));
  assert(csv.includes('"' + reference + '"'));
  assert(csv.includes('"' + receipt.tx_hash + '"'));
  assert(!csv.includes("payment_id"));
  assert(csv.endsWith('"2400","100"'));
});

test("contract objects require the trusted token, inline datum, issuer and exact amount", async (t) => {
  const policy = "b".repeat(56);
  const objectReceipt: Receipt = {
    ...receipt,
    record_format: "inline-datum-v1",
  };
  const env = {
    BLOCKFROST_PROJECT_ID: "preview_example",
    CARDANO_NETWORK: "preview" as const,
    CARDANO_OPERATOR_ADDRESS: "operator",
    CARDANO_RECEIPT_POLICY_ID: policy,
    CARDANO_RECEIPT_ADDRESS: "contract",
  };
  const validOutput = {
    address: "contract",
    output_index: 0,
    amount: [
      { unit: "lovelace", quantity: "2000000" },
      { unit: policy + "c".repeat(64), quantity: "1" },
    ],
    inline_datum: "d879",
    data_hash: "d".repeat(64),
    reference_script_hash: null,
  };
  const validDatum = {
    constructor: 0,
    fields: [{ bytes: Buffer.from(reference).toString("hex") }, { int: 2500 }],
  };
  let outputs: unknown[] = [validOutput];
  let datum: unknown = validDatum;
  let issuer = "operator";
  let validContract = true;
  t.mock.method(globalThis, "fetch", async (url: string) => {
    assert(
      !url.endsWith("/metadata"),
      "an object receipt must never fall back to metadata",
    );
    if (url.includes("/scripts/datum/"))
      return Response.json({ json_value: datum });
    if (url.endsWith("/utxos"))
      return Response.json({ inputs: [{ address: issuer }], outputs });
    if (url.endsWith("/blocks/latest")) return Response.json({ height: 110 });
    return Response.json({ block_height: 100, valid_contract: validContract });
  });
  const result = await verifyReceipt(env, objectReceipt);
  assert(result.verified);
  assert.equal(result.outputReference, receipt.tx_hash + "#0");
  assert.equal(result.receiptToken, policy + "c".repeat(64));
  for (const invalid of [
    { ...validOutput, address: "counterfeit" },
    { ...validOutput, inline_datum: null },
    { ...validOutput, reference_script_hash: "script" },
    { ...validOutput, amount: [validOutput.amount[0]] },
    {
      ...validOutput,
      amount: [validOutput.amount[0], { unit: "a".repeat(120), quantity: "1" }],
    },
    {
      ...validOutput,
      amount: [
        validOutput.amount[0],
        { ...validOutput.amount[1], quantity: "2" },
      ],
    },
    {
      ...validOutput,
      amount: [...validOutput.amount, { unit: "a".repeat(120), quantity: "1" }],
    },
  ]) {
    outputs = [invalid];
    assert.equal((await verifyReceipt(env, objectReceipt)).state, "mismatch");
  }
  outputs = [validOutput, validOutput];
  assert.equal((await verifyReceipt(env, objectReceipt)).verified, false);
  outputs = [validOutput];
  for (const invalid of [
    null,
    {},
    { ...validDatum, constructor: 1 },
    { ...validDatum, fields: [validDatum.fields[0], { int: 2501 }] },
    { ...validDatum, fields: [{ bytes: "00" }, { int: 2500 }] },
    {
      ...validDatum,
      fields: [...validDatum.fields, { bytes: "private-data" }],
    },
    { ...validDatum, fields: [null, { int: 2500 }] },
  ]) {
    datum = invalid;
    assert.equal((await verifyReceipt(env, objectReceipt)).verified, false);
  }
  datum = validDatum;
  issuer = "other";
  assert.equal((await verifyReceipt(env, objectReceipt)).verified, false);
  issuer = "operator";
  validContract = false;
  assert.equal((await verifyReceipt(env, objectReceipt)).verified, false);
  assert.equal(
    (
      await verifyReceipt(
        { ...env, CARDANO_RECEIPT_POLICY_ID: undefined },
        objectReceipt,
      )
    ).state,
    "unavailable",
  );
});

test("new payments queue contract objects while historical metadata is never reissued", async () => {
  const { db, sqlite } = testDatabase();
  try {
    await recordProviderPayment(db, expected, paid);
    assert.equal((await listReceipts(db))[0].record_format, "inline-datum-v1");
    sqlite.exec("UPDATE receipts SET record_format = 'metadata-v1'");
    await recordProviderPayment(db, expected, paid);
    assert.equal((await listReceipts(db))[0].record_format, "metadata-v1");
    assert.equal(await claimReceipt(db, "preview"), null);
  } finally {
    sqlite.close();
  }
});
