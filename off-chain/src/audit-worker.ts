import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { BlockfrostProvider, MeshWallet, resolveTxHash } from "@meshsdk/core";
import {
  prepareAuditTransaction,
  receiptContract,
} from "./audit-transaction.js";

config({
  path: [
    fileURLToPath(new URL("../.env", import.meta.url)),
    fileURLToPath(new URL("../../.env", import.meta.url)),
  ],
});

type Claim = {
  receipt: {
    reference: string;
    lease_token: string;
    tx_hash: string | null;
    signed_cbor: string | null;
    status: string;
  } | null;
  network: string;
  operatorAddress: string;
  policyId: string;
  contractAddress: string;
  object: { receipt_id: string; amount_minor: number } | null;
};

class WorkerError extends Error {}

function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value)
    throw new WorkerError(
      "Set " + name + " in off-chain/.env before running the audit worker.",
    );
  return value;
}

async function main() {
  const selectedNetwork = process.env.CARDANO_NETWORK ?? "preview";
  if (
    selectedNetwork !== "preview" &&
    selectedNetwork !== "preprod" &&
    selectedNetwork !== "mainnet"
  )
    throw new WorkerError("Unsupported CARDANO_NETWORK.");
  const network: "preview" | "preprod" | "mainnet" = selectedNetwork;
  if (network === "mainnet" && process.env.AUDIT_ALLOW_MAINNET !== "true")
    throw new WorkerError(
      "Set AUDIT_ALLOW_MAINNET=true to use the fee-paying operator wallet on mainnet.",
    );
  const provider = new BlockfrostProvider(required("BLOCKFROST_PROJECT_ID"));
  const wallet = new MeshWallet({
    networkId: network === "mainnet" ? 1 : 0,
    fetcher: provider,
    submitter: provider,
    key: { type: "mnemonic", words: required("AUDIT_MNEMONIC").split(/\s+/) },
  });
  await wallet.init();
  const address = await wallet.getChangeAddress();
  if (process.argv.includes("--address")) {
    console.log(address);
    return;
  }
  const contract = receiptContract(address);
  if (process.argv.includes("--contract")) {
    console.log(
      JSON.stringify(
        {
          CARDANO_OPERATOR_ADDRESS: address,
          CARDANO_RECEIPT_POLICY_ID: contract.policyId,
          CARDANO_RECEIPT_ADDRESS: contract.address,
        },
        null,
        2,
      ),
    );
    return;
  }
  const site = new URL(required("AUDIT_SITE_URL"));
  if (
    site.protocol !== "https:" &&
    !["127.0.0.1", "localhost"].includes(site.hostname)
  )
    throw new WorkerError("AUDIT_SITE_URL must use HTTPS.");
  const token = required("AUDIT_WORKER_TOKEN");

  async function api<T>(path: string, value: unknown): Promise<T> {
    const response = await fetch(new URL("/api/anchor/" + path, site), {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(value),
      signal: AbortSignal.timeout(30000),
      redirect: "error",
    });
    const result = (await response.json()) as T & { error?: string };
    if (!response.ok)
      throw new WorkerError(
        result.error ?? "The receipt service rejected the worker request.",
      );
    return result;
  }

  async function runOnce() {
    const claim = await api<Claim>("claim", {});
    if (!claim.receipt) {
      console.log("No available receipts.");
      return;
    }
    if (
      claim.network !== network ||
      claim.operatorAddress !== address ||
      claim.policyId !== contract.policyId ||
      claim.contractAddress !== contract.address
    )
      throw new WorkerError(
        "The site and operator wallet must use the same network, issuer and receipt contract.",
      );
    const receipt = claim.receipt;
    const lease = {
      reference: receipt.reference,
      leaseToken: receipt.lease_token,
    };
    let signed = receipt.signed_cbor;
    let hash = receipt.tx_hash;
    if (signed && resolveTxHash(signed) !== hash)
      throw new WorkerError(
        "The prepared transaction hash is inconsistent. Inspect this receipt before proceeding.",
      );
    if (!signed) {
      const utxos = await provider.fetchAddressUTxOs(address);
      if (!utxos.length)
        throw new WorkerError(
          "Fund the dedicated operator address with ADA before anchoring receipts.",
        );
      const prepared = await prepareAuditTransaction({
        wallet,
        utxos,
        network,
        object: claim.object!,
        fetcher: provider,
      });
      signed = prepared.signedCbor;
      hash = prepared.txHash;
      await api("prepare", { ...lease, txHash: hash, signedCbor: signed });
    }
    console.log("Processing " + receipt.reference + " · " + hash);
    const existing = await api<{ verified: boolean }>("check", lease);
    if (existing.verified) {
      console.log("Already recorded and verified.");
      return;
    }
    let submitted = false;
    try {
      await provider.submitTx(signed);
      submitted = true;
    } catch {
      console.warn(
        "Submission was not acknowledged; checking the original transaction without rebuilding it.",
      );
    }
    if (submitted) await api("submitted", lease);
    for (let attempt = 0; attempt < 18; attempt++) {
      await delay(10000);
      const result = await api<{
        verified: boolean;
        state: string;
        confirmations?: number;
      }>("check", lease);
      if (result.verified) {
        console.log(
          "Verified on Cardano · " + result.confirmations + " confirmations.",
        );
        return;
      }
      if (result.state === "mismatch")
        throw new WorkerError(
          "The on-chain transaction does not match this receipt. Operator review is required.",
        );
    }
    throw new WorkerError(
      "The original transaction is still pending. Its signed bytes are retained; rerun after the lease expires to retry safely.",
    );
  }

  do {
    await runOnce();
    if (!process.argv.includes("--watch")) break;
    await delay(15000);
  } while (true);
}

main().catch((error) => {
  console.error(
    error instanceof WorkerError
      ? error.message
      : "The audit worker stopped. Check connectivity, credentials and available ADA. Prepared transactions are retained.",
  );
  process.exitCode = 1;
});
