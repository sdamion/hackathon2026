import {
  matchesMetadata,
  matchesReceiptDatum,
  METADATA_LABEL,
  type Receipt,
} from "./audit";

type CardanoEnv = Pick<
  Cloudflare.Env,
  | "BLOCKFROST_PROJECT_ID"
  | "CARDANO_NETWORK"
  | "CARDANO_OPERATOR_ADDRESS"
  | "CARDANO_RECEIPT_POLICY_ID"
  | "CARDANO_RECEIPT_ADDRESS"
>;
type ChainOutput = {
  address: string;
  output_index: number;
  amount: { unit: string; quantity: string }[];
  inline_datum: string | null;
  data_hash: string | null;
  reference_script_hash: string | null;
};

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

export type Verification = {
  verified: boolean;
  state: string;
  message: string;
  confirmations?: number;
  recordFormat?: string;
  object?: unknown;
  metadata?: unknown;
  outputReference?: string;
  receiptToken?: string;
  explorerUrl?: string;
};

export async function verifyReceipt(
  env: CardanoEnv,
  receipt: Receipt,
): Promise<Verification> {
  if (!receipt.tx_hash)
    return {
      verified: false,
      state: "queued",
      message: "This payment has not been submitted to Cardano yet.",
    };
  const inline = receipt.record_format === "inline-datum-v1";
  if (receipt.record_format !== "metadata-v1" && !inline)
    return {
      verified: false,
      state: "mismatch",
      message: "Unsupported receipt format.",
    };
  if (
    !env.BLOCKFROST_PROJECT_ID ||
    !env.CARDANO_OPERATOR_ADDRESS ||
    (inline &&
      (!/^[0-9a-f]{56}$/.test(env.CARDANO_RECEIPT_POLICY_ID ?? "") ||
        !env.CARDANO_RECEIPT_ADDRESS))
  )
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
  const [transaction, utxos, latest] = await Promise.all([
    chainGet<{ block_height: number; valid_contract: boolean }>(
      env,
      "/txs/" + receipt.tx_hash,
    ),
    chainGet<{ inputs: { address: string }[]; outputs: ChainOutput[] }>(
      env,
      "/txs/" + receipt.tx_hash + "/utxos",
    ),
    chainGet<{ height: number }>(env, "/blocks/latest"),
  ]);
  if (!transaction || !utxos || !latest)
    return {
      verified: false,
      state: "pending",
      message: "The transaction is not indexed on Cardano yet.",
    };
  let payload: unknown;
  let outputIndex: number | undefined;
  let receiptToken: string | undefined;
  let payloadMatches = false;
  if (inline) {
    const candidates = utxos.outputs.filter(
      (o) =>
        o.address === env.CARDANO_RECEIPT_ADDRESS &&
        o.inline_datum &&
        o.data_hash &&
        !o.reference_script_hash &&
        o.amount.length === 2 &&
        o.amount.some(
          (a) =>
            a.unit === "lovelace" &&
            /^\d+$/.test(a.quantity) &&
            BigInt(a.quantity) > BigInt(0),
        ) &&
        o.amount.some(
          (a) =>
            a.unit.startsWith(env.CARDANO_RECEIPT_POLICY_ID!) &&
            /^[0-9a-f]{120}$/.test(a.unit) &&
            a.quantity === "1",
        ),
    );
    if (candidates.length === 1) {
      const candidate = candidates[0];
      const datum = await chainGet<{ json_value: unknown }>(
        env,
        "/scripts/datum/" + candidate.data_hash,
      );
      if (!datum)
        return {
          verified: false,
          state: "pending",
          message: "The receipt object is not indexed yet.",
        };
      payload = datum.json_value;
      payloadMatches = matchesReceiptDatum(receipt, payload);
      outputIndex = candidate.output_index;
      receiptToken = candidate.amount.find((a) => a.unit !== "lovelace")!.unit;
    }
  } else {
    const metadata = await chainGet<
      { label: string; json_metadata: unknown }[]
    >(env, "/txs/" + receipt.tx_hash + "/metadata");
    if (!metadata)
      return {
        verified: false,
        state: "pending",
        message: "The legacy metadata is not indexed yet.",
      };
    payload = metadata.find(
      (item) => item.label === String(METADATA_LABEL),
    )?.json_metadata;
    payloadMatches = matchesMetadata(receipt, payload);
  }
  const matches =
    transaction.valid_contract === true &&
    payloadMatches &&
    utxos.inputs.some(
      (input) => input.address === env.CARDANO_OPERATOR_ADDRESS,
    );
  return {
    verified: matches,
    state: matches ? "verified" : "mismatch",
    message: matches
      ? inline
        ? "The immutable receipt object, authorised token and issuer match."
        : "Legacy metadata and issuing wallet match; this is not a contract object."
      : "The on-chain record does not match the receipt or trusted issuer contract.",
    confirmations: Math.max(0, latest.height - transaction.block_height + 1),
    recordFormat: receipt.record_format,
    ...(inline
      ? {
          object: payload,
          outputReference:
            outputIndex === undefined
              ? undefined
              : receipt.tx_hash + "#" + outputIndex,
          receiptToken,
        }
      : { metadata: payload }),
    explorerUrl:
      "https://" +
      (receipt.network === "mainnet" ? "" : receipt.network + ".") +
      "cardanoscan.io/transaction/" +
      receipt.tx_hash,
  };
}
