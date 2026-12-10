# Contracts Library attribution

The receipt validator composes the official `input-output-hk/contracts-library-aiken` v0.2.0 package, published by the [Contracts Library project](https://github.com/input-output-hk/contracts-library).

Its authorised-issuer and NFT-nonce rules use `lib/contracts_library/authorization.ak` and `lib/contracts_library/dao/utils.ak`. Its output validation is adapted from `lib/contracts_library/settings/mint.ak`, replacing Settings' mutable datum with an immutable receipt object and rejecting all spending.

Upstream source: https://github.com/input-output-hk/contracts-library-aiken/tree/v0.2.0

Upstream license: Apache License, Version 2.0. Preserve this notice when redistributing the extension. Resolved dependency versions are recorded in aiken.lock. The receipt extension has its own tests and is not covered by the upstream library's formal proofs or audit claims.
