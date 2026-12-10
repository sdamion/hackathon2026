import {
  MeshWallet,
  TxBuilder,
  YaciProvider,
  spend,
  guard,
  mConStr0,
} from "@meshsdk/core";
import { describe, expect, it } from "vitest";
import { hasBundledBlueprint } from "./contract.js";
import {
  buildReceiptTransaction,
  receiptContract,
} from "./audit-transaction.js";
import { resolveNetwork } from "./node.js";

const indexer = process.env.INDEXER_URL?.trim();
const adminUrl = process.env.YACI_ADMIN_URL ?? "http://localhost:10000";
(indexer && hasBundledBlueprint() ? describe : describe.skip)(
  "immutable receipt on Yaci",
  () => {
    it("issues a real inline object and rejects an issuer attempt to spend it", async () => {
      const provider = new YaciProvider(indexer!, adminUrl);
      const words = MeshWallet.brew() as string[];
      const wallet = new MeshWallet({
        networkId: 0,
        fetcher: provider,
        submitter: provider,
        key: { type: "mnemonic", words },
      });
      await wallet.init();
      const address = await wallet.getChangeAddress();
      await provider.addressTopup(address, "10");
      await provider.addressTopup(address, "1000");
      let utxos = await provider.fetchAddressUTxOs(address);
      for (let i = 0; utxos.length < 2 && i < 60; i++) {
        await new Promise((r) => setTimeout(r, 1000));
        utxos = await provider.fetchAddressUTxOs(address);
      }
      expect(utxos.length).toBeGreaterThanOrEqual(2);
      const network = await resolveNetwork(
        {
          network: "preview",
          networkId: 0,
          provider: { kind: "yaci", url: indexer!, adminUrl },
          mnemonic: words,
        },
        provider,
      );
      const builder = new TxBuilder({ network, provider });
      const contract = receiptContract(address);
      const built = await buildReceiptTransaction(builder, utxos, address, {
        receipt_id: "TX-08ed2d36-1f24-4b9e-933c-ecbda10a67bb",
        amount_minor: 1000,
      });
      await provider.submitTx(await wallet.signTx(built.tx));
      let outputs = [] as Awaited<ReturnType<YaciProvider["fetchUTxOs"]>>;
      for (let i = 0; i < 60; i++) {
        try {
          outputs = await provider.fetchUTxOs(built.txHash);
        } catch {
          /* Await indexing. */
        }
        if (outputs.length) break;
        await new Promise((r) => setTimeout(r, 1000));
      }
      const receipt = outputs.find(
        (u) => u.output.address === contract.address,
      );
      expect(receipt).toBeDefined();
      expect(receipt!.output.plutusData).toBeTruthy();
      expect(
        receipt!.output.amount.some(
          (a) => a.unit.startsWith(contract.policyId) && a.quantity === "1",
        ),
      ).toBe(true);
      await expect(
        builder.build(
          [
            guard.pubKey({ keyHash: contract.issuer }),
            spend.plutus({
              utxo: receipt!,
              script: { code: contract.code, version: "V3" },
              redeemer: { data: mConStr0([]) },
            }),
          ],
          { payer: wallet },
        ),
      ).rejects.toMatchObject({ code: "EVALUATION_FAILED" });
      const unchecked = new TxBuilder({ network, provider, evaluator: null });
      const attempt = await unchecked.build(
        [
          guard.pubKey({ keyHash: contract.issuer }),
          spend.plutus({
            utxo: receipt!,
            script: { code: contract.code, version: "V3" },
            redeemer: {
              data: mConStr0([]),
              exUnits: { mem: 1_000_000, steps: 500_000_000 },
            },
          }),
        ],
        { payer: wallet },
      );
      let rejection: unknown;
      try {
        await provider.submitTx(await wallet.signTx(attempt.tx));
      } catch (error) {
        rejection = error;
      }
      expect(JSON.stringify(rejection)).toMatch(
        /ValidationTagMismatch|ScriptWitnessNotValidating|script.*fail|ValidationFailed/i,
      );
      expect(
        (await provider.fetchUTxOs(built.txHash)).some(
          (u) => u.output.address === contract.address,
        ),
      ).toBe(true);
    }, 180000);
  },
);
