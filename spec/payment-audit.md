# Payment audit proof of concept

## Purpose

Fundraising is the first frontend for a reusable payment-to-Cardano receipt service. Card payments go to the merchant through Mollie; the operator pays Cardano fees separately. The app does not custody or move the donation on Cardano.

## Contribution allocation

New contributions have a €10 minimum and include a fixed €1 recordkeeping budget: a €10 card payment allocates €9 to the project and €1 to recording and network costs. This is a merchant accounting allocation, not an automatic bank split or EUR-to-ADA conversion. The actual Cardano fee varies and is paid in ADA from the dedicated operator wallet; it need not equal €1. Project figures are before payment-provider charges and refunds. The app does not claim that €1 always covers all costs or that unspent budget was charged by Cardano.

Store the fee budget on the payment attempt when it is created, and copy it to the immutable receipt on confirmation. Historical records retain their original allocation (zero before this policy); replayed webhooks must never retrofit a charge. Project allocation is derived from total paid minus the stored fee budget. Checkout, the public ledger and CSV show both figures. Funding progress uses the project allocation, not the gross card payment. These are original allocations, not current settlement balances.

The two-field on-chain payload continues to contain the full amount paid (1000 cents for a €10 payment). Fee and project allocations remain backend accounting fields and are not independently proved by the chain comparison.

## Receipt contract

Each provider-confirmed paid transaction creates exactly one immutable receipt row and one queued Cardano transaction. New receipts use the immutable inline object contract specified in [receipt-object.md](receipt-object.md): exactly `receipt_id` (an opaque UUID-based reference) and `amount_minor` (integer EUR cents), with an authorised receipt NFT. Metadata label 1741 is verified only for explicitly marked historical rows. Currency is fixed to EUR in this deployment. No donor name, email, card detail, campaign identifier, or provider payment identifier is included in that payload. Ordinary Cardano addresses, inputs, outputs, fees, and block data remain public.

Metadata is native Cardano functionality; no new smart contract is required. Existing gift-card scaffolding is not used by the audit flow. If contract functionality is added, its sole implementation source remains input-output-hk/contracts-library. Reviewed upstream: `34747a100eb1be1c0477eec2ff09c2e76b9c614e`, including its README, smart-wallet specification, and MeshJS common utilities. No unrelated contract source is introduced.

## Payment lifecycle

1. Validate a decimal EUR amount between €10.00 and €10,000.00 inclusive, a UUID idempotency key, campaign, origin, and checkout request rate on the server. The frontend uses the same amount limits.
2. Save an attempt and create a Mollie credit-card payment using the same idempotency reference. Redirect to Mollie's hosted checkout; never collect card details in this app.
3. On Mollie's webhook, fetch the known payment from Mollie's authenticated API. Match its ID, reference, amount, currency, and test/live mode against the stored attempt.
4. Only a paid response creates a receipt, using an atomic, idempotent database batch. Return-page visits never assert payment success. Failed, expired, pending, and canceled attempts never create receipts.
5. Refund and chargeback totals are refreshed from Mollie without rewriting the original receipt. This PoC records the original paid transaction, not a complete settlement ledger; separate on-chain reversal receipts are future work.

## Cardano lifecycle

A separate Node.js worker holds the operator signing key outside the website runtime. A bearer-token-protected endpoint leases one queued receipt at a time. The worker persists signed CBOR and its hash before submitting, and retries the same bytes after a crash. It does not rebuild a prepared receipt into a different transaction. The server verifies the indexed transaction's inline datum, trusted receipt NFT, contract output and issuing input address before reporting a match. Confirmation counts are shown; a match at one block is not a guarantee of final settlement. An expired transaction requires explicit operator recovery, not an automatic duplicate receipt.

Receipts progress through queued, prepared, submitted, and confirmed. Amount, reference, currency, and paid time have no update/delete API. The backend remains mutable infrastructure: chain comparison exposes edits to recorded fields, but cannot independently prove provider truth, omissions, current refunds, or completeness of a selectively exported list.

## Access and reuse

The campaign, safe ledger, CSV export, and individual chain verification are public. Dashboard access requires the configured owner's authenticated email. Queue, preparation, and submission endpoints require a separate worker secret. Missing credentials fail closed and remain visible as setup requirements; no synthetic payment or blockchain hash is presented as real.

The generic audit payload, provider adapter, receipt storage, chain verifier, and signing worker are separate modules. Campaign content is isolated in website/lib/config.ts. This deployment serves one merchant and one EUR campaign; selling to other businesses means separate deployments with their own credentials and operator wallet, not an unimplemented shared multi-tenant payment platform.
