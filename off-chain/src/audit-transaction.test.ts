import { describe, expect, it } from "vitest";
import {
  MeshWallet,
  TxBuilder,
  DEFAULT_PROTOCOL_PARAMETERS,
  DEFAULT_V1_COST_MODEL_LIST,
  DEFAULT_V2_COST_MODEL_LIST,
  DEFAULT_V3_COST_MODEL_LIST,
  resolveTxHash,
} from "@meshsdk/core";
import { Transaction } from "@meshsdk/core-cst";
import {
  buildReceiptTransaction,
  receiptContract,
} from "./audit-transaction.js";
import { hasBundledBlueprint } from "./contract.js";

(hasBundledBlueprint() ? describe : describe.skip)(
  "contract receipt transaction",
  () => {
    it("evaluates and signs a two-field inline object with one authentic token", async () => {
      const wallet = new MeshWallet({
        networkId: 0,
        key: { type: "mnemonic", words: MeshWallet.brew() as string[] },
      });
      await wallet.init();
      const address = await wallet.getChangeAddress();
      const contract = receiptContract(address);
      const object = {
        receipt_id: "TX-08ed2d36-1f24-4b9e-933c-ecbda10a67bb",
        amount_minor: 2500,
      };
      const utxos = [0, 1].map((outputIndex) => ({
        input: { txHash: "0".repeat(64), outputIndex },
        output: {
          address,
          amount: [{ unit: "lovelace", quantity: "10000000" }],
        },
      }));
      const builder = new TxBuilder({
        network: "preview",
        params: DEFAULT_PROTOCOL_PARAMETERS,
        costModels: [
          DEFAULT_V1_COST_MODEL_LIST,
          DEFAULT_V2_COST_MODEL_LIST,
          DEFAULT_V3_COST_MODEL_LIST,
        ],
      });
      const built = await buildReceiptTransaction(
        builder,
        utxos,
        address,
        object,
      );
      const signed = await wallet.signTx(built.tx);
      const tx = Transaction.fromCbor(signed).toCore();
      expect(resolveTxHash(signed)).toBe(built.txHash);
      expect(tx.auxiliaryData?.blob?.size ?? 0).toBe(0);
      expect(tx.body.mint?.size).toBe(1);
      const receipt = tx.body.outputs.find(
        (o) => String(o.address) === contract.address,
      )!;
      expect(receipt).toBeDefined();
      expect(receipt.value.assets?.size).toBe(1);
      expect(receipt.datum).toBeDefined();
      expect(
        tx.body.outputs.filter((o) => String(o.address) !== address),
      ).toHaveLength(1);
      expect(tx.witness.signatures?.size).toBeGreaterThan(0);
      expect(built.exUnits.mem).toBeGreaterThan(0);
      await expect(
        buildReceiptTransaction(builder, utxos, address, {
          ...object,
          amount_minor: 999,
        }),
      ).rejects.toThrow("Invalid receipt");
    });
  },
);
