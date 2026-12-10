export const METADATA_LABEL = 1741;
export const CURRENCY = "EUR";
export const MIN_CONTRIBUTION_MINOR = 1000;
export const MAX_CONTRIBUTION_MINOR = 1_000_000;
export const FEE_BUDGET_MINOR = 100;
export const REFERENCE_PATTERN =
  /^TX-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type Receipt = {
  reference: string;
  record_format: "metadata-v1" | "inline-datum-v1";
  amount_minor: number;
  fee_budget_minor: number;
  currency: string;
  campaign_id: string;
  source_mode: "live" | "test";
  paid_at: string;
  status: "queued" | "prepared" | "submitted" | "confirmed";
  tx_hash: string | null;
  network: string | null;
  refunded_minor?: number;
  charged_back_minor?: number;
};

export function parseAmount(value: unknown): number {
  if (typeof value !== "string" || !/^\d{1,5}(\.\d{1,2})?$/.test(value)) {
    throw new Error("Enter an amount with at most two decimal places.");
  }
  const [whole, fraction = ""] = value.split(".");
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (amount < MIN_CONTRIBUTION_MINOR || amount > MAX_CONTRIBUTION_MINOR)
    throw new Error("Choose an amount between €10 and €10,000.");
  return amount;
}

export function decimalAmount(amountMinor: number): string {
  if (!Number.isSafeInteger(amountMinor))
    throw new Error("Invalid minor-unit amount.");
  return (amountMinor / 100).toFixed(2);
}

export function contributionAllocation(
  amountMinor: number,
  feeBudgetMinor = FEE_BUDGET_MINOR,
) {
  if (
    !Number.isSafeInteger(amountMinor) ||
    !Number.isSafeInteger(feeBudgetMinor) ||
    feeBudgetMinor < 0 ||
    amountMinor < feeBudgetMinor
  ) {
    throw new Error("Invalid contribution allocation.");
  }
  return { projectMinor: amountMinor - feeBudgetMinor, feeBudgetMinor };
}

export function receiptMetadata(
  receipt: Pick<Receipt, "reference" | "amount_minor">,
) {
  if (
    !REFERENCE_PATTERN.test(receipt.reference) ||
    !Number.isSafeInteger(receipt.amount_minor) ||
    receipt.amount_minor <= 0
  ) {
    throw new Error("Invalid receipt payload.");
  }
  return { transaction: receipt.reference, amount: receipt.amount_minor };
}

export function receiptObject(
  receipt: Pick<Receipt, "reference" | "amount_minor">,
) {
  receiptMetadata(receipt);
  if (
    receipt.amount_minor < MIN_CONTRIBUTION_MINOR ||
    receipt.amount_minor > MAX_CONTRIBUTION_MINOR
  )
    throw new Error("Invalid receipt amount.");
  return { receipt_id: receipt.reference, amount_minor: receipt.amount_minor };
}

export function matchesReceiptDatum(
  receipt: Pick<Receipt, "reference" | "amount_minor">,
  value: unknown,
): boolean {
  if (!value || typeof value !== "object") return false;
  const data = value as {
    constructor?: unknown;
    fields?: { bytes?: unknown; int?: unknown }[];
  };
  const expectedHex = Array.from(
    new TextEncoder().encode(receipt.reference),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
  return (
    Object.keys(data).length === 2 &&
    data.constructor === 0 &&
    Array.isArray(data.fields) &&
    data.fields.length === 2 &&
    data.fields.every((f) => f && typeof f === "object" && !Array.isArray(f)) &&
    Object.keys(data.fields[0]).length === 1 &&
    Object.keys(data.fields[1]).length === 1 &&
    data.fields[0].bytes === expectedHex &&
    data.fields[1].int === receipt.amount_minor
  );
}

export function matchesMetadata(
  receipt: Pick<Receipt, "reference" | "amount_minor">,
  value: unknown,
): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const data = value as Record<string, unknown>;
  return (
    Object.keys(data).length === 2 &&
    data.transaction === receipt.reference &&
    data.amount === receipt.amount_minor
  );
}

export function ledgerCsv(rows: Receipt[]): string {
  const header = [
    "transaction",
    "amount_minor",
    "currency",
    "payment_mode",
    "record_format",
    "paid_at",
    "audit_status",
    "cardano_tx_hash",
    "network",
    "refunded_minor",
    "charged_back_minor",
    "project_allocation_minor",
    "fee_budget_minor",
  ];
  const quote = (value: unknown) =>
    '"' + String(value ?? "").replaceAll('"', '""') + '"';
  return [
    header,
    ...rows.map((r) => [
      r.reference,
      r.amount_minor,
      r.currency,
      r.source_mode,
      r.record_format,
      r.paid_at,
      r.status,
      r.tx_hash,
      r.network,
      r.refunded_minor ?? 0,
      r.charged_back_minor ?? 0,
      contributionAllocation(r.amount_minor, r.fee_budget_minor).projectMinor,
      r.fee_budget_minor,
    ]),
  ]
    .map((row) => row.map(quote).join(","))
    .join("\r\n");
}
