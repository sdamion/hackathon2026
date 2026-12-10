import { matchesMetadata, METADATA_LABEL, type Receipt } from "./audit";

type CardanoEnv = Pick<
  Cloudflare.Env,
  "BLOCKFROST_PROJECT_ID" | "CARDANO_NETWORK" | "CARDANO_OPERATOR_ADDRESS"
>;

export function cardanoBase(network = "preview") {
  if (!["preview", "preprod", "mainnet"].includes(network))
    throw new Error("Unsupported Cardano network.");
  return "https://cardano-" + network + ".blockfrost.io/api/v0";
}

async function chainGet<T>(env: CardanoEnv, path: string): Promise<T | null> {
  const response = await fetch(cardanoBase(env.CARDANO_NETWORK) + path, {
    headers: { project_id: env.BLOCKFROST_PROJECT_ID! },
    signal: AbortSignal.timeout(15000),
  });
  if (response.status === 404) return null;
  if (!response.ok)
    throw new Error(
      "The Cardano verification service is unavailable. Try again shortly.",
    );
  return response.json();
}

export async function verifyReceipt(env: CardanoEnv, receipt: Receipt) {
  if (!receipt.tx_hash)
    return {
      verified: false,
      state: "queued",
      message: "This payment has not been submitted to Cardano yet.",
    };
  if (!env.BLOCKFROST_PROJECT_ID || !env.CARDANO_OPERATOR_ADDRESS)
    return {
      verified: false,
      state: "unavailable",
      message: "Cardano verification is not configured.",
    };
  if (receipt.network !== (env.CARDANO_NETWORK ?? "preview"))
    return {
      verified: false,
      state: "mismatch",
      message: "The receipt belongs to a different Cardano network.",
    };
  const [transaction, metadata, utxos, latest] = await Promise.all([
    chainGet<{ block_height: number; valid_contract: boolean }>(
      env,
      "/txs/" + receipt.tx_hash,
    ),
    chainGet<{ label: string; json_metadata: unknown }[]>(
      env,
      "/txs/" + receipt.tx_hash + "/metadata",
    ),
    chainGet<{ inputs: { address: string }[] }>(
      env,
      "/txs/" + receipt.tx_hash + "/utxos",
    ),
    chainGet<{ height: number }>(env, "/blocks/latest"),
  ]);
  if (!transaction || !metadata || !utxos || !latest)
    return {
      verified: false,
      state: "pending",
      message: "The transaction is not indexed on Cardano yet.",
    };
  const payload = metadata.find(
    (item) => item.label === String(METADATA_LABEL),
  )?.json_metadata;
  const operatorMatches = utxos.inputs.some(
    (input) => input.address === env.CARDANO_OPERATOR_ADDRESS,
  );
  const matches =
    transaction.valid_contract !== false &&
    matchesMetadata(receipt, payload) &&
    operatorMatches;
  return {
    verified: matches,
    state: matches ? "verified" : "mismatch",
    message: matches
      ? "Reference, amount, and issuing wallet match the Cardano record."
      : "The on-chain record does not match this receipt or the configured issuing wallet.",
    confirmations: Math.max(0, latest.height - transaction.block_height + 1),
    metadata: payload,
    explorerUrl:
      "https://" +
      (receipt.network === "mainnet" ? "" : receipt.network + ".") +
      "cardanoscan.io/transaction/" +
      receipt.tx_hash,
  };
}
