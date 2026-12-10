import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const payments = sqliteTable("payments", {
  reference: text("reference").primaryKey(),
  campaignId: text("campaign_id").notNull(),
  amountMinor: integer("amount_minor").notNull(),
  feeBudgetMinor: integer("fee_budget_minor").notNull().default(0),
  currency: text("currency").notNull(),
  paymentId: text("payment_id").unique(),
  checkoutUrl: text("checkout_url"),
  status: text("status").notNull().default("created"),
  mode: text("mode").notNull(),
  refundedMinor: integer("refunded_minor").notNull().default(0),
  chargedBackMinor: integer("charged_back_minor").notNull().default(0),
  createdAt: text("created_at").notNull(),
});

export const receipts = sqliteTable("receipts", {
  reference: text("reference")
    .primaryKey()
    .references(() => payments.reference),
  amountMinor: integer("amount_minor").notNull(),
  feeBudgetMinor: integer("fee_budget_minor").notNull().default(0),
  currency: text("currency").notNull(),
  campaignId: text("campaign_id").notNull(),
  sourceMode: text("source_mode").notNull(),
  recordFormat: text("record_format").notNull().default("metadata-v1"),
  paidAt: text("paid_at").notNull(),
  status: text("status").notNull().default("queued"),
  txHash: text("tx_hash").unique(),
  signedCbor: text("signed_cbor"),
  leaseToken: text("lease_token"),
  leaseUntil: integer("lease_until").notNull().default(0),
  network: text("network"),
});

export const checkoutLimits = sqliteTable("checkout_limits", {
  bucket: text("bucket").primaryKey(),
  count: integer("count").notNull().default(1),
  expiresAt: integer("expires_at").notNull(),
});
