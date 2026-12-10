CREATE TABLE `checkout_limits` (
	`bucket` text PRIMARY KEY NOT NULL,
	`count` integer DEFAULT 1 NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `payments` (
	`reference` text PRIMARY KEY NOT NULL,
	`campaign_id` text NOT NULL,
	`amount_minor` integer NOT NULL,
	`currency` text NOT NULL,
	`payment_id` text,
	`checkout_url` text,
	`status` text DEFAULT 'created' NOT NULL,
	`mode` text NOT NULL,
	`refunded_minor` integer DEFAULT 0 NOT NULL,
	`charged_back_minor` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `payments_payment_id_unique` ON `payments` (`payment_id`);--> statement-breakpoint
CREATE TABLE `receipts` (
	`reference` text PRIMARY KEY NOT NULL,
	`amount_minor` integer NOT NULL,
	`currency` text NOT NULL,
	`campaign_id` text NOT NULL,
	`source_mode` text NOT NULL,
	`paid_at` text NOT NULL,
	`status` text DEFAULT 'queued' NOT NULL,
	`tx_hash` text,
	`signed_cbor` text,
	`lease_token` text,
	`lease_until` integer DEFAULT 0 NOT NULL,
	`network` text,
	FOREIGN KEY (`reference`) REFERENCES `payments`(`reference`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `receipts_tx_hash_unique` ON `receipts` (`tx_hash`);