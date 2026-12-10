import {
  MeshTxBuilder,
  resolveTxHash,
  type IFetcher,
  type MeshWallet,
  type Network,
  type UTxO,
} from "@meshsdk/core";

export async function prepareAuditTransaction(options: {
  wallet: Pick<MeshWallet, "getChangeAddress" | "signTx">;
  utxos: UTxO[];
  network: Network;
  label: number;
  metadata: { transaction: string; amount: number };
  fetcher?: IFetcher;
}) {
  const { wallet, utxos, network, label, metadata, fetcher } = options;
  const address = await wallet.getChangeAddress();
  const unsigned = await new MeshTxBuilder({ fetcher, network })
    .txOut(address, [{ unit: "lovelace", quantity: "1000000" }])
    .metadataValue(label, metadata)
    .changeAddress(address)
    .selectUtxosFrom(utxos)
    .complete();
  const signedCbor = await wallet.signTx(unsigned);
  return { signedCbor, txHash: resolveTxHash(signedCbor) };
}
