"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Circle,
  Download,
  RefreshCw,
  Settings2,
} from "lucide-react";
import { Footer, Header, money, Pill } from "./shell";
import { fetchJson, type ServiceStatus } from "./use-ledger";
import type { Receipt } from "@/lib/audit";
import { Allocation } from "./allocation";

type AdminData = ServiceStatus & {
  rows: Receipt[];
  attempts: { status: string; mode: string; count: number }[];
};

export function Admin() {
  const [data, setData] = useState<AdminData | null>(null);
  const [error, setError] = useState("");
  async function load() {
    try {
      setData(await fetchJson<AdminData>("/api/admin"));
      setError("");
    } catch (failure) {
      setError((failure as Error).message);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  return (
    <>
      <Header active="admin" />
      <main className="page-width admin-page">
        <span className="eyebrow">
          <Settings2 size={15} />
          OWNER DASHBOARD
        </span>
        <div className="ledger-heading">
          <div>
            <h1>
              The view behind
              <br />
              the public record.
            </h1>
            <p>
              Payment confirmations, receipt status, and integration readiness.
            </p>
          </div>
          <button className="button secondary" onClick={() => void load()}>
            <RefreshCw size={16} />
            Refresh
          </button>
        </div>
        {error && <div className="notice error-text">{error}</div>}
        <div className="admin-grid">
          <section className="admin-card">
            <h2>Integration status</h2>
            {[
              [
                "Mollie card payments",
                data?.payments === "live" || data?.payments === "test",
                data?.payments === "test"
                  ? "Test mode"
                  : data?.payments === "live"
                    ? "Live mode"
                    : "Not connected",
              ],
              [
                "Cardano signer & verification",
                data?.cardano,
                data?.cardano ? data.network + " network" : "Not connected",
              ],
            ].map(([label, ready, note]) => (
              <div className="integration-row" key={String(label)}>
                {ready ? (
                  <CheckCircle2 className="green" size={21} />
                ) : (
                  <Circle size={21} />
                )}
                <span>
                  <strong>{String(label)}</strong>
                  <small>{String(note)}</small>
                </span>
              </div>
            ))}
            <p className="muted">
              Credentials are configured as server secrets. Signing keys remain
              in the separate operator worker and never enter the website.
            </p>
            <a
              className="text-button"
              href="https://github.com/sdamion/hackathon2026/tree/main/website"
              target="_blank"
              rel="noreferrer"
            >
              Open setup guide
            </a>
          </section>
          <section className="admin-card">
            <h2>Payment attempts</h2>
            {data?.attempts.length ? (
              data.attempts.map((row) => (
                <div className="attempt-row" key={row.mode + row.status}>
                  <span>
                    {row.status}
                    <small>{row.mode} mode</small>
                  </span>
                  <strong>{row.count}</strong>
                </div>
              ))
            ) : (
              <p className="muted">
                No checkout attempts yet. Payments enter the receipt ledger only
                after Mollie confirms them.
              </p>
            )}
            <a className="text-button" href="/ledger">
              View the public ledger
            </a>
          </section>
        </div>
        <div className="section-title">
          <h2>Latest receipts</h2>
          <a className="button secondary" href="/api/export">
            <Download size={16} />
            Export CSV
          </a>
        </div>
        <div className="recent-list">
          {data?.rows.length ? (
            data.rows.map((row) => (
              <div key={row.reference}>
                <span className="mono break-text">{row.reference}</span>
                <strong>{money(row.amount_minor)}</strong>
                <Allocation
                  amountMinor={row.amount_minor}
                  feeBudgetMinor={row.fee_budget_minor}
                />
                <span className="test-badge">{row.source_mode}</span>
                <Pill status={row.status} />
              </div>
            ))
          ) : (
            <div className="empty-recent">
              No confirmed payments have been received.
            </div>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
