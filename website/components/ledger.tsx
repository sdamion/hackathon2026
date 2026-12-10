"use client";

import { useMemo, useState } from "react";
import {
  Blocks,
  Check,
  Copy,
  Download,
  ExternalLink,
  Fingerprint,
  RefreshCw,
  Search,
  ShieldCheck,
} from "lucide-react";
import { contributionAllocation, type Receipt } from "@/lib/audit";
import { Allocation } from "./allocation";
import { Footer, Header, money, Pill } from "./shell";
import { fetchJson, useLedger } from "./use-ledger";
import { Modal } from "./modal";

type Verification = {
  verified: boolean;
  message: string;
  confirmations?: number;
  metadata?: unknown;
  object?: unknown;
  outputReference?: string;
  receiptToken?: string;
  explorerUrl?: string;
  state: string;
};

export function Ledger() {
  const { data, status, error, loading, reload, loadMore } = useLedger();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState<Receipt | null>(null);
  const [verification, setVerification] = useState<Verification | null>(null);
  const [verifyError, setVerifyError] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [copied, setCopied] = useState(false);
  const rows = useMemo(
    () =>
      (data?.rows ?? []).filter(
        (row) =>
          row.reference.toLowerCase().includes(search.toLowerCase()) &&
          (filter === "all" ||
            (filter === "recorded"
              ? row.status === "confirmed"
              : row.status !== "confirmed")),
      ),
    [data, search, filter],
  );

  async function inspect(receipt: Receipt) {
    setSelected(receipt);
    setVerification(null);
    setVerifyError("");
    setVerifying(true);
    setCopied(false);
    try {
      setVerification(
        await fetchJson<Verification>("/api/verify/" + receipt.reference),
      );
    } catch (failure) {
      setVerifyError((failure as Error).message);
    } finally {
      setVerifying(false);
    }
  }

  return (
    <>
      <Header active="ledger" />
      <main className="page-width ledger-page">
        <div className="project-topline">
          <span className="eyebrow">
            <Fingerprint size={15} />
            PUBLIC BY DESIGN
          </span>
          <span className="network-label">
            Cardano {status?.network ?? "preview"}
          </span>
        </div>
        <div className="ledger-heading">
          <div>
            <h1>
              A clear view of
              <br />
              every contribution.
            </h1>
            <p>
              One payment. One receipt object. A record you can compare with
              Cardano.
            </p>
          </div>
          <a className="button secondary" href="/api/export">
            <Download size={17} />
            Export CSV
          </a>
        </div>
        <div className="ledger-metrics">
          <div>
            <span>Confirmed card payments</span>
            <strong>{data ? money(data.totals.total_minor) : "—"}</strong>
            <small>Live payments only</small>
          </div>
          <div>
            <span>Project allocation</span>
            <strong>{data ? money(data.totals.project_minor) : "—"}</strong>
            <small>Before provider charges and refunds</small>
          </div>
          <div>
            <span>Recordkeeping budget</span>
            <strong>{data ? money(data.totals.fee_budget_minor) : "—"}</strong>
            <small>Allocated · not the network fee</small>
          </div>
          <div>
            <span>Recorded on Cardano</span>
            <strong>{data?.totals.recorded ?? "—"}</strong>
            <small>Last checked matches · live payments</small>
          </div>
        </div>
        <div className="ledger-toolbar">
          <label className="search-box">
            <Search size={17} />
            <input
              placeholder="Search a transaction reference"
              aria-label="Search transaction references"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <div className="ledger-actions">
            <label className="filter-label">
              Status
              <select
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
              >
                <option value="all">All records</option>
                <option value="recorded">Recorded</option>
                <option value="pending">Pending</option>
              </select>
            </label>
            <button
              className="button secondary"
              disabled={loading}
              onClick={() => void reload()}
            >
              <RefreshCw size={16} className={loading ? "spin" : ""} />
              Refresh
            </button>
          </div>
        </div>
        {error && (
          <div role="alert" className="notice error-text">
            {error}
          </div>
        )}
        <div className="ledger-table-wrap">
          <table className="ledger-table">
            <thead>
              <tr>
                <th>Transaction reference</th>
                <th>Total paid</th>
                <th>Project allocation</th>
                <th>Fee budget</th>
                <th>Payment confirmed</th>
                <th>Cardano receipt</th>
                <th>
                  <span className="sr-only">Verification</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.reference}>
                  <td>
                    <span className="mono" title={row.reference}>
                      {row.reference.slice(0, 15)}…{row.reference.slice(-6)}
                    </span>
                    {row.source_mode === "test" && (
                      <span className="test-badge">Test payment</span>
                    )}
                    {Boolean(row.refunded_minor || row.charged_back_minor) && (
                      <small className="refund-label">
                        {row.charged_back_minor
                          ? "Chargeback reported"
                          : "Refund reported"}{" "}
                        · original receipt preserved
                      </small>
                    )}
                  </td>
                  <td className="table-amount">{money(row.amount_minor)}</td>
                  <td>
                    {money(
                      contributionAllocation(
                        row.amount_minor,
                        row.fee_budget_minor,
                      ).projectMinor,
                    )}
                  </td>
                  <td>{money(row.fee_budget_minor)}</td>
                  <td>
                    {new Date(row.paid_at).toLocaleDateString("en-GB", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                      timeZone: "Europe/Amsterdam",
                    })}
                  </td>
                  <td>
                    <Pill status={row.status} />
                  </td>
                  <td>
                    <button
                      className="text-button"
                      onClick={() => void inspect(row)}
                    >
                      {row.tx_hash ? "Verify" : "Details"}
                      <ExternalLink size={13} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && (
            <div className="ledger-empty">
              <span className="large-empty-icon">
                <Blocks size={30} strokeWidth={1.4} />
              </span>
              <h2>
                {loading
                  ? "Loading the ledger…"
                  : search || filter !== "all"
                    ? "No matching contributions."
                    : "The first contribution starts the trail."}
              </h2>
              <p>
                {search || filter !== "all"
                  ? "Try a different reference or status."
                  : "Provider-confirmed payments will appear here automatically. There are no invented payments or blockchain hashes in this ledger."}
              </p>
              <a className="button secondary" href="/">
                View the project
              </a>
            </div>
          )}
        </div>
        {data?.nextOffset != null && (
          <button
            className="button secondary load-more"
            disabled={loading}
            onClick={() => void loadMore()}
          >
            Load more records
          </button>
        )}
        <div className="ledger-explainer">
          <ShieldCheck size={24} />
          <div>
            <h3>Verify the record. Understand what it proves.</h3>
            <p>
              Verification checks the embedded object, authorised receipt token,
              contract address and issuing wallet on Cardano. It does not
              independently prove the card settlement, that every payment was
              included, or how funds were spent. The CSV includes test/live
              labels, project allocations, fee budgets and refund totals.
              Allocations are before payment-provider charges and refunds. The
              chain verifies the total paid, while the allocation is kept in the
              backend. Each verification shows its network and confirmation
              count.
            </p>
          </div>
        </div>
      </main>
      <Footer />
      {selected && (
        <Modal title="Check the trail." close={() => setSelected(null)}>
          <p className="modal-subtitle">
            Compare this receipt with its on-chain record.
          </p>
          <div className="receipt-detail">
            <span>Transaction reference</span>
            <strong className="mono break-text">{selected.reference}</strong>
            <button
              className="text-button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(selected.reference);
                  setCopied(true);
                } catch {
                  setVerifyError(
                    "Could not copy. Select the reference above to copy it manually.",
                  );
                }
              }}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? "Copied" : "Copy reference"}
            </button>
            <hr />
            <div>
              <span>Record format</span>
              <strong>
                {selected.record_format === "inline-datum-v1"
                  ? "Contract object"
                  : "Legacy metadata"}
              </strong>
            </div>
            <div>
              <span>Total paid · on-chain amount</span>
              <strong>{money(selected.amount_minor)}</strong>
            </div>
            <div>
              <span>Payment mode</span>
              <strong>{selected.source_mode}</strong>
            </div>
            <div>
              <span>Network</span>
              <strong>
                {selected.network ?? status?.network ?? "preview"}
              </strong>
            </div>
          </div>
          <Allocation
            amountMinor={selected.amount_minor}
            feeBudgetMinor={selected.fee_budget_minor}
          />
          {verifying ? (
            <p className="notice" role="status">
              Checking Cardano…
            </p>
          ) : (
            verification && (
              <div
                className={
                  "verification-result " +
                  (verification.verified ? "success" : "")
                }
              >
                <ShieldCheck size={23} />
                <div>
                  <strong>
                    {verification.verified
                      ? "On-chain values match"
                      : verification.state === "queued"
                        ? "Waiting for the Cardano signer"
                        : "Not verified"}
                  </strong>
                  <p>{verification.message}</p>
                  {verification.confirmations != null && (
                    <small>
                      {verification.confirmations} block confirmations · checked
                      just now
                    </small>
                  )}
                </div>
              </div>
            )
          )}
          {verifyError && (
            <p className="error-text" role="alert">
              {verifyError}
            </p>
          )}
          {verification?.outputReference && (
            <p className="mono break-text">
              Contract output: {verification.outputReference}
            </p>
          )}
          {(verification?.object ?? verification?.metadata) != null && (
            <pre className="payload-example">
              {JSON.stringify(
                verification?.object ?? verification?.metadata,
                null,
                2,
              )}
            </pre>
          )}
          {verification?.explorerUrl && (
            <a
              className="button secondary full-width"
              href={verification.explorerUrl}
              target="_blank"
              rel="noreferrer"
            >
              View on Cardanoscan
              <ExternalLink size={15} />
            </a>
          )}
          {!verifying && selected.tx_hash && (
            <button
              className="text-button retry-verify"
              onClick={() => void inspect(selected)}
            >
              Check again
            </button>
          )}
        </Modal>
      )}
    </>
  );
}
