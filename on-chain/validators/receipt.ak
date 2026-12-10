// SPDX-License-Identifier: Apache-2.0
// Extends contracts-library Settings mint guards; see ../NOTICE.md.
use aiken/collection/list
use aiken/crypto.{VerificationKeyHash}
use aiken/primitive/bytearray
use cardano/address.{
  Address, Script, VerificationKey, from_script, from_verification_key,
  with_delegation_key,
}
use cardano/assets.{PolicyId, has_nft_strict, quantity_of}
use cardano/transaction.{
  InlineDatum, Input, NoDatum, Output, OutputReference, Transaction, find_input,
  placeholder,
}
use contracts_library/authorization.{is_authorized}
use contracts_library/dao/utils.{get_unique_token_name, token_name_from_ref}

pub type ReceiptObject {
  receipt_id: ByteArray,
  amount_minor: Int,
}

const test_issuer = #"11111111111111111111111111111111111111111111111111111111"

const test_policy = #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"

const test_other = #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"

fn test_seed() -> OutputReference {
  OutputReference {
    transaction_id: #"0000000000000000000000000000000000000000000000000000000000000000",
    output_index: 0,
  }
}

fn test_object(amount: Int) -> ReceiptObject {
  ReceiptObject {
    receipt_id: "TX-08ed2d36-1f24-4b9e-933c-ecbda10a67bb",
    amount_minor: amount,
  }
}

fn issue_tx() -> Transaction {
  let token = token_name_from_ref(test_seed())
  Transaction {
    ..placeholder,
    inputs: [
      Input {
        output_reference: test_seed(),
        output: Output {
          address: from_verification_key(test_issuer),
          value: assets.from_lovelace(10000000),
          datum: NoDatum,
          reference_script: None,
        },
      },
    ],
    outputs: [
      Output {
        address: from_script(test_policy),
        value: assets.from_lovelace(2000000)
          |> assets.add(test_policy, token, 1),
        datum: InlineDatum(test_object(1000)),
        reference_script: None,
      },
    ],
    mint: assets.from_asset(test_policy, token, 1),
    extra_signatories: [test_issuer],
  }
}

fn replace_output(output: Output) -> Transaction {
  Transaction { ..issue_tx(), outputs: [output] }
}

fn first_output() -> Output {
  expect [output] = issue_tx().outputs
  output
}

fn check_issue(tx: Transaction) -> Bool {
  receipt.mint(test_issuer, Issue { seed: test_seed() }, test_policy, tx)
}

test issue_valid_object() {
  check_issue(issue_tx())
}

test issue_maximum_amount() {
  check_issue(
    replace_output(
      Output { ..first_output(), datum: InlineDatum(test_object(1000000)) },
    ),
  )
}

test issue_without_issuer() fail {
  check_issue(Transaction { ..issue_tx(), extra_signatories: [] })
}

test issue_wrong_issuer() fail {
  check_issue(Transaction { ..issue_tx(), extra_signatories: [test_other] })
}

test issue_without_seed() fail {
  check_issue(Transaction { ..issue_tx(), inputs: [] })
}

test issue_two_tokens() fail {
  check_issue(
    Transaction {
      ..issue_tx(),
      mint: assets.from_asset(test_policy, token_name_from_ref(test_seed()), 2),
    },
  )
}

test issue_burn() fail {
  check_issue(
    Transaction {
      ..issue_tx(),
      mint: assets.from_asset(test_policy, token_name_from_ref(test_seed()), -1),
    },
  )
}

test issue_wrong_token_name() fail {
  check_issue(
    Transaction {
      ..issue_tx(),
      mint: assets.from_asset(test_policy, "wrong", 1),
    },
  )
}

test issue_missing_receipt_output() fail {
  check_issue(Transaction { ..issue_tx(), outputs: [] })
}

test issue_duplicate_receipt_output() fail {
  check_issue(
    Transaction { ..issue_tx(), outputs: [first_output(), first_output()] },
  )
}

test issue_wrong_address() fail {
  check_issue(
    replace_output(
      Output { ..first_output(), address: from_script(test_other) },
    ),
  )
}

test issue_staking_credential() fail {
  check_issue(
    replace_output(
      Output {
        ..first_output(),
        address: from_script(test_policy) |> with_delegation_key(test_issuer),
      },
    ),
  )
}

test issue_extra_asset() fail {
  check_issue(
    replace_output(
      Output {
        ..first_output(),
        value: first_output().value |> assets.add(test_other, "extra", 1),
      },
    ),
  )
}

test issue_no_inline_object() fail {
  check_issue(replace_output(Output { ..first_output(), datum: NoDatum }))
}

test issue_wrong_object_shape() fail {
  check_issue(
    replace_output(Output { ..first_output(), datum: InlineDatum(42) }),
  )
}

test issue_below_minimum() fail {
  check_issue(
    replace_output(
      Output { ..first_output(), datum: InlineDatum(test_object(999)) },
    ),
  )
}

test issue_above_maximum() fail {
  check_issue(
    replace_output(
      Output { ..first_output(), datum: InlineDatum(test_object(1000001)) },
    ),
  )
}

test issue_negative_amount() fail {
  check_issue(
    replace_output(
      Output { ..first_output(), datum: InlineDatum(test_object(-1)) },
    ),
  )
}

test issue_wrong_reference() fail {
  check_issue(
    replace_output(
      Output {
        ..first_output(),
        datum: InlineDatum(
          ReceiptObject { receipt_id: "bad", amount_minor: 1000 },
        ),
      },
    ),
  )
}

test issuer_cannot_spend_or_update() {
  !receipt.spend(
    test_issuer,
    Some(test_object(1000)),
    Void,
    test_seed(),
    issue_tx(),
  )
}

test issue_wrong_reference_prefix() fail {
  check_issue(
    replace_output(
      Output {
        ..first_output(),
        datum: InlineDatum(
          ReceiptObject {
            receipt_id: "XX-08ed2d36-1f24-4b9e-933c-ecbda10a67bb",
            amount_minor: 1000,
          },
        ),
      },
    ),
  )
}

test issue_reference_script() fail {
  check_issue(
    replace_output(
      Output { ..first_output(), reference_script: Some(test_other) },
    ),
  )
}

test issue_extra_object_field() fail {
  check_issue(
    replace_output(
      Output {
        ..first_output(),
        datum: InlineDatum(
          ("TX-08ed2d36-1f24-4b9e-933c-ecbda10a67bb", 1000, "private"),
        ),
      },
    ),
  )
}

pub type Issue {
  Issue { seed: OutputReference }
}

validator receipt(issuer: VerificationKeyHash) {
  mint(action: Issue, own_policy: PolicyId, tx: Transaction) {
    expect
      is_authorized(
        VerificationKey(issuer),
        tx.extra_signatories,
        tx.withdrawals,
      )
    expect Some(_) = find_input(tx.inputs, action.seed)
    let token_name = token_name_from_ref(action.seed)
    expect get_unique_token_name(tx.mint, own_policy) == token_name
    expect [receipt_output] = list.filter(
      tx.outputs,
      fn(output) { quantity_of(output.value, own_policy, token_name) == 1 },
    )
    expect
      receipt_output.address == Address {
        payment_credential: Script(own_policy),
        stake_credential: None,
      }
    expect has_nft_strict(receipt_output.value, own_policy, token_name)
    expect receipt_output.reference_script == None
    expect InlineDatum(data) = receipt_output.datum
    expect object: ReceiptObject = data
    and {
      bytearray.length(object.receipt_id) == 39,
      bytearray.take(object.receipt_id, 3) == #"54582d",
      object.amount_minor >= 1000,
      object.amount_minor <= 1000000,
    }
  }

  spend(
    _datum: Option<ReceiptObject>,
    _redeemer: Data,
    _own_ref: OutputReference,
    _tx: Transaction,
  ) {
    False
  }

  else(_) {
    fail
  }
}
