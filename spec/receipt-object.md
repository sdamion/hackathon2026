# Immutable receipt objects

## Object and identity

New paid contributions are stored in a Plutus V3 contract output as an inline datum, not transaction metadata. The object has only `receipt_id` (the existing opaque payment reference) and `amount_minor` (the total paid, in EUR cents). Fee allocations remain backend accounting. The blockchain transaction hash is only a locator for the output and is not the stored object's content.

The contract is parameterised by the authorised issuer's payment-key hash. Each issuance consumes a fresh seed UTxO and mints exactly one receipt NFT whose name is the contracts-library hash of that consumed output reference. This gives each object a unique on-chain identity. An output with copied data but no authentic receipt NFT is not a valid receipt.

## Issuance rules

- The issuer must sign the transaction.
- The seed identified in the redeemer must be consumed.
- Exactly one token is minted under this policy, quantity one, with the derived seed name.
- Exactly one output holds that token, at this same validator's enterprise address, with ADA and the receipt NFT only, no reference script, and an inline datum.
- The datum is exactly the two-field receipt object. The identifier is a 39-byte TX-prefixed reference; amount is an integer from 1000 to 1000000 inclusive.
- Every spend and every other script purpose is rejected. No party, including the issuer, can update, delete, move or reclaim an issued receipt output.

The issuer may create multiple receipts in separate transactions. This contract does not maintain a global index of business references: uniqueness of the opaque payment reference is enforced by the payment database. The issuer remains responsible for confirming the underlying Mollie payment; the contract does not independently observe bank settlement.

## Source foundation

Compose `contracts_library/authorization.is_authorized` and `contracts_library/dao/utils.{get_unique_token_name,token_name_from_ref}` from the official contracts-library Aiken package, pinned to v0.2.0. Extend the output-identity and inline-datum guards from `contracts_library/settings/mint.validate_mint` for a read-only receipt object. This replaces Settings' mutable configuration model with an immutable receipt; it does not use another contract library. Preserve upstream Apache-2.0 attribution in on-chain/NOTICE.md.

## Cost and lifecycle

Each object locks an operator-funded ADA deposit permanently, in addition to the minting transaction fee. The builder starts with 2 ADA per object; ledger minimum-UTxO rules still apply. The €1 budget is an accounting allocation, not an assurance that it covers storage and fees at every ADA/EUR rate. Donor card funds remain with Mollie.

The worker derives the configured policy and script address from the built blueprint and its own issuer key. It checks these against the website's pinned configuration before signing. Prepared signed bytes are persisted before submission and retried unchanged.

Verification reads the transaction outputs, finds the configured contract address and receipt NFT, fetches the inline datum by its datum hash, decodes the object and compares its contents with the ledger row. It also checks the configured issuing input and reports block confirmations. Transaction metadata is not accepted as proof for an object receipt.

Existing metadata receipts retain their explicit legacy format and read-only verification path. Only newly confirmed payments enter the contract-object queue. The original two-field payload and legacy rows are not rewritten.

## Validation

Test each issuance guard independently, every prohibited spend, object encoding and decoding, counterfeit/missing NFTs, wrong contract addresses, mismatched amounts, malformed or missing inline datums, and legacy separation. Run a real issuance and a rejected spend on an isolated local Yaci devnet. Unit and devnet checks do not constitute an independent contract audit.
