import { nftNameFromRef } from "@contracts-library/meshjs";
import {
  applyParamsToScript,
  builtinByteString,
  deserializeAddress,
  guard,
  mConStr0,
  mint,
  output,
  resolvePlutusScriptAddress,
  resolveScriptHash,
  resolveTxHash,
  spend,
  stringToHex,
  TxBuilder,
  type IFetcher,
  type MeshWallet,
  type NetworkInput,
  type UTxO,
} from "@meshsdk/core";
import { bundledBlueprint } from "./blueprint.generated.js";

export type ReceiptObject = { receipt_id: string; amount_minor: number };

export function receiptContract(address: string) {
  const issuer = deserializeAddress(address).pubKeyHash;
  if (!issuer)
    throw new Error("The issuer must have a payment verification key.");
  const validator = bundledBlueprint?.validators.find(
    (v) => v.title === "receipt.receipt.mint",
  );
  if (!validator)
    throw new Error(
      "Build the receipt blueprint with just -f on-chain/Justfile build first.",
    );
  const code = applyParamsToScript(
    validator.compiledCode,
    [builtinByteString(issuer)],
    "JSON",
  );
  const policyId = resolveScriptHash(code, "V3");
  const networkId = address.startsWith("addr1") ? 1 : 0;
  return {
    code,
    policyId,
    address: resolvePlutusScriptAddress({ code, version: "V3" }, networkId),
    issuer,
  };
}

export async function buildReceiptTransaction(
  builder: TxBuilder,
  utxos: UTxO[],
  address: string,
  object: ReceiptObject,
) {
  if (
    !/^TX-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      object.receipt_id,
    ) ||
    !Number.isSafeInteger(object.amount_minor) ||
    object.amount_minor < 1000 ||
    object.amount_minor > 1_000_000
  )
    throw new Error("Invalid receipt object.");
  const seed = utxos.find((u) =>
    u.output.amount.every((a) => a.unit === "lovelace"),
  );
  if (!seed)
    throw new Error(
      "Fund the issuer with separate ADA-only funding and collateral UTxOs.",
    );
  const contract = receiptContract(address);
  const name = nftNameFromRef(seed.input);
  return builder.build(
    [
      spend.pubKey({ utxo: seed, label: "seed" }),
      guard.pubKey({ keyHash: contract.issuer }),
      mint.plutus({
        script: { code: contract.code, version: "V3" },
        assets: { [name]: 1n },
        redeemer: {
          data: mConStr0([
            mConStr0([seed.input.txHash, seed.input.outputIndex]),
          ]),
        },
      }),
      output({
        address: contract.address,
        value: { lovelace: 2_000_000n, [contract.policyId + name]: 1n },
        datum: {
          type: "inline",
          data: mConStr0([stringToHex(object.receipt_id), object.amount_minor]),
        },
        label: "receipt",
      }),
    ],
    { payer: { changeAddress: address, utxos } },
  );
}

export async function prepareAuditTransaction(options: {
  wallet: Pick<MeshWallet, "getChangeAddress" | "signTx">;
  utxos: UTxO[];
  network: NetworkInput;
  object: ReceiptObject;
  fetcher: IFetcher;
}) {
  const { wallet, utxos, network, object, fetcher } = options;
  const built = await buildReceiptTransaction(
    new TxBuilder({ provider: fetcher, network }),
    utxos,
    await wallet.getChangeAddress(),
    object,
  );
  const signedCbor = await wallet.signTx(built.tx);
  return { signedCbor, txHash: resolveTxHash(signedCbor) };
}
