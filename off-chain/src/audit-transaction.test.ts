import { describe, expect, it } from "vitest";
import { MeshWallet, resolveTxHash } from "@meshsdk/core";
import { Transaction } from "@meshsdk/core-cst";
import { prepareAuditTransaction } from "./audit-transaction.js";

describe("native Cardano audit receipts", () => {
  it("signs a receipt with exactly two metadata fields and returns funds only to the operator", async () => {
    const wallet = new MeshWallet({
      networkId: 0,
      key: { type: "mnemonic", words: MeshWallet.brew() as string[] },
    });
    await wallet.init();
    const address = await wallet.getChangeAddress();
    const metadata = {
      transaction: "TX-08ed2d36-1f24-4b9e-933c-ecbda10a67bb",
      amount: 2500,
    };
    const { signedCbor, txHash } = await prepareAuditTransaction({
      wallet,
      network: "preview",
      label: 1741,
      metadata,
      utxos: [
        {
          input: { txHash: "0".repeat(64), outputIndex: 0 },
          output: {
            address,
            amount: [{ unit: "lovelace", quantity: "10000000" }],
          },
        },
      ],
    });
    const transaction = Transaction.fromCbor(signedCbor).toCore();
    expect(txHash).toBe(resolveTxHash(signedCbor));
    expect(transaction.auxiliaryData?.blob?.get(1741n)).toEqual(
      new Map([
        ["transaction", metadata.transaction],
        ["amount", 2500n],
      ]),
    );
    expect(
      transaction.body.outputs.every(
        (output) => String(output.address) === address,
      ),
    ).toBe(true);
    expect(transaction.body.fee).toBeGreaterThan(0n);
    expect(transaction.witness.signatures?.size).toBeGreaterThan(0);
    expect(transaction.body.mint?.size ?? 0).toBe(0);
  });
});
