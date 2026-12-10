import { paymentMatches, providerMinor, type MolliePayment } from "./mollie";
import type { PaymentRow } from "./store";

export async function recordProviderPayment(
  db: D1Database,
  saved: PaymentRow,
  payment: MolliePayment,
) {
  if (!paymentMatches(payment, saved))
    throw new Error("Provider payment does not match the stored request.");
  const statements = [
    db
      .prepare(
        "UPDATE payments SET status = ?, refunded_minor = ?, charged_back_minor = ? WHERE reference = ?",
      )
      .bind(
        payment.status,
        providerMinor(payment.amountRefunded?.value),
        providerMinor(payment.amountChargedBack?.value),
        saved.reference,
      ),
  ];
  if (payment.status === "paid") {
    if (!payment.paidAt || Number.isNaN(Date.parse(payment.paidAt)))
      throw new Error("Provider payment has no valid paid time.");
    statements.push(
      db
        .prepare(
          "INSERT INTO receipts (reference, amount_minor, fee_budget_minor, currency, campaign_id, source_mode, paid_at, record_format) VALUES (?, ?, ?, ?, ?, ?, ?, 'inline-datum-v1') ON CONFLICT(reference) DO NOTHING",
        )
        .bind(
          saved.reference,
          saved.amount_minor,
          saved.fee_budget_minor,
          saved.currency,
          saved.campaign_id,
          saved.mode,
          payment.paidAt,
        ),
    );
  }
  await db.batch(statements);
}
