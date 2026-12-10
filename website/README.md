# Trace

A fundraising frontend for a reusable Mollie-to-Cardano audit service. The website stores payment attempts and receipts in D1. A separate Node.js worker issues one immutable Cardano contract object per confirmed payment. Each output embeds the two-field receipt as an inline datum with an authorised NFT; the contract rejects all later spends.

## Run locally

Requires Node.js 24 and npm.

```sh
npm ci
npm run build
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_mixed_supernaut.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0001_fee_budget.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0002_yielding_microchip.sql
npm run dev
```

The preview runs at http://127.0.0.1:5173. Apply each migration once per local database. Hosted deployments apply migrations separately through Sites.

Run `npm test` and `npm run typecheck` to check the audit flow. The tests use isolated SQLite and mocked provider responses; they do not charge cards or submit transactions.

## Configure the hosted website

Set these server environment values through Sites environment settings, never through frontend code or tracked files:

| Name                       | Purpose                                                                                                     |
| -------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `SITE_ORIGIN`              | Exact public HTTPS origin of this deployment.                                                               |
| `ADMIN_EMAIL`              | Verified ChatGPT email allowed to use `/admin`. The published instance is configured for the owner.         |
| `MOLLIE_API_KEY`           | Mollie `test_` or `live_` API key. The credit-card payment method must be active on that merchant account.  |
| `BLOCKFROST_PROJECT_ID`    | Blockfrost project key for the selected Cardano network.                                                    |
| `CARDANO_NETWORK`          | `preview`, `preprod`, or `mainnet`. Default: `preview`.                                                     |
| `CARDANO_OPERATOR_ADDRESS` | Dedicated operator address derived by the signing worker. Verification requires an input from this address. |
| `CARDANO_RECEIPT_POLICY_ID` | Trusted issuer-specific policy ID from the worker `--contract` command. |
| `CARDANO_RECEIPT_ADDRESS` | Immutable receipt contract address from the same command. |
| `AUDIT_WORKER_TOKEN`       | A strong random secret shared only with the signing worker.                                                 |

Configure the same worker token and Blockfrost key on the separate signer as described below. Publish after changing server environment values. No API keys have been provisioned for Mollie or Blockfrost by this proof of concept.

The public webhook endpoint is `/api/webhooks/mollie`. The app passes this URL to Mollie automatically when creating a payment. It must remain reachable without ChatGPT sign-in. Webhook bodies are notifications, not trusted payment evidence: the backend retrieves each known payment from Mollie's authenticated API before accepting its state. Browser return URLs cannot confirm a payment.

The dashboard and `/api/admin` require the configured owner's authenticated identity. Public routes expose only safe receipt fields. Worker endpoints use their own bearer token and do not accept browser-owner identity as a substitute.

For local dashboard checks, an untracked `.dev.vars` may set `ADMIN_EMAIL=seedy@sites.test`. Visit `/signin-with-chatgpt?return_to=/admin` to use the starter's loopback-only test identity. This mock is absent from production builds.

## Signing worker

From the parent repository, put the following values in **off-chain/.env**, which is ignored by Git:

```dotenv
AUDIT_SITE_URL=https://your-public-site.example
AUDIT_WORKER_TOKEN=<same-secret-as-the-website>
BLOCKFROST_PROJECT_ID=<network-specific-key>
AUDIT_MNEMONIC=<dedicated-operator-wallet-mnemonic>
CARDANO_NETWORK=preview
```

Use a dedicated wallet for fees. Keep the mnemonic on the signer machine, never in the website or Sites environment.

```sh
just -f on-chain/Justfile build
cd off-chain
npm ci
npm run bundle-blueprint
npm run audit:anchor -- --contract # print public issuer, policy and contract address; no submission
# Set these three values on the website. Fund the issuer with separate ADA funding/collateral UTxOs.
npm run audit:anchor             # process one queued receipt
npm run audit:anchor -- --watch  # continue processing receipts
```

The worker reads root `.env` defaults followed by `off-chain/.env` overrides; existing process environment takes precedence. Mainnet also requires `AUDIT_ALLOW_MAINNET=true` on the signer. Each receipt permanently locks an operator-funded ADA deposit (the builder starts at 2 ADA, subject to ledger minimums) and costs a variable minting transaction fee. Donation money stays with the Mollie merchant.

Signed CBOR and its hash are saved before broadcast. A five-minute exclusive lease prevents competing workers from selecting the operator's same UTxOs. Retries reuse the original signed transaction. After an interrupted or unacknowledged submission, wait for the lease to expire before rerunning. The watch process exits on an error instead of hiding it; operate it under a process supervisor for persistent service. If an operator spends the prepared transaction's inputs elsewhere, investigate explicitly rather than creating a second transaction for that receipt.

## Receipt format and verification

Inside the contract output as an inline Plutus datum (human-readable representation):

```json
{
  "receipt_id": "TX-08ed2d36-1f24-4b9e-933c-ecbda10a67bb",
  "amount_minor": 2500
}
```

This example represents EUR 25.00. The deployment uses EUR exclusively. No donor, campaign, card or Mollie identifier appears in that payload. Cardano still publishes ordinary inputs, outputs, addresses, fees and block data.

The minimum contribution is €10, including a fixed €1 recordkeeping budget: €10 paid allocates €9 to the project and €1 to recording and network costs. The on-chain amount is the full payment; for €25, this is 2500 cents, while the backend shows €24 project allocation and €1 budget. The policy is stored per payment and copied to its receipt, so old records keep their original fee budget. CSV exports include both allocations. Project totals are before payment-provider charges and refunds, not a settlement balance.

The budget stays with the merchant as an accounting allocation. It does not automatically transfer euros, buy ADA, or enforce an exact €1 network charge. The dedicated operator wallet pays the actual variable Cardano fee in ADA. The receipt contract does not charge euros or manage the Mollie funds. The €1 budget may not cover the ADA deposit and fees at every exchange rate.

Verification fetches the transaction, outputs, inline datum, input addresses and latest block from Blockfrost. It requires the pinned contract address and authorised NFT, compares the exact two-field object, checks issuer and network, then reports confirmations. Object receipts never fall back to metadata verification. Historical rows retain `metadata-v1` and are not reissued; new paid rows use `inline-datum-v1`. Stored `confirmed` status means the transaction matched at its last check; use **Verify** for a fresh chain lookup. A one-block match is not a finality guarantee.

A receipt proves the recorded values. It cannot independently prove provider truth, omissions, current refunds, or the completeness of a selectively exported list. Refund and chargeback totals update the backend without rewriting original receipts. Separate on-chain reversal receipts and shared multi-merchant hosting are outside this PoC.

## Reuse

- `lib/config.ts`: example campaign and branding content.
- `lib/audit.ts`: generic receipt payload, money validation and CSV format.
- `lib/mollie.ts`, `lib/payments.ts`: provider communication and idempotent recording.
- `lib/store.ts`: receipt persistence, pagination and worker leases.
- `lib/cardano.ts`: independent chain comparison.
- `app/api/[...path]/route.ts`: HTTP routing and access checks.
- `../off-chain/src/audit-worker.ts`: operator signing process.

Deploy separately for each business, with its own merchant credentials, database and operator wallet. This contract extends [input-output-hk/contracts-library](https://github.com/input-output-hk/contracts-library) and follow the parent repository's AGENTS.md. The Aiken and MeshJS library packages are pinned to v0.2.0. See `../spec/receipt-object.md` and `../on-chain/NOTICE.md` for source modules and permanent-storage costs. Contract tests and local-chain checks do not constitute an independent audit.

The campaign image is served from Unsplash and is illustrative, not evidence of a real fundraising project.
