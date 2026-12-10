ALTER TABLE `payments` ADD `fee_budget_minor` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `receipts` ADD `fee_budget_minor` integer DEFAULT 0 NOT NULL;