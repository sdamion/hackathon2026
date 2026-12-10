"use client";

import { useCallback, useEffect, useState } from "react";
import type { Receipt } from "@/lib/audit";

export type ServiceStatus = {
  payments: "not_configured" | "test" | "live";
  cardano: boolean;
  network: string;
  currency: string;
};
type LedgerData = {
  rows: Receipt[];
  nextOffset: number | null;
  totals: {
    count: number;
    total_minor: number;
    project_minor: number;
    fee_budget_minor: number;
    recorded: number;
  };
};

export async function fetchJson<T>(
  url: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(url, init);
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok)
    throw new Error(data.error ?? "Unable to complete this request.");
  return data;
}

export function useLedger() {
  const [data, setData] = useState<LedgerData | null>(null);
  const [status, setStatus] = useState<ServiceStatus | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [ledger, config] = await Promise.all([
        fetchJson<LedgerData>("/api/ledger"),
        fetchJson<ServiceStatus>("/api/status"),
      ]);
      setData(ledger);
      setStatus(config);
      setError("");
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  async function loadMore() {
    if (data?.nextOffset == null) return;
    setLoading(true);
    try {
      const next = await fetchJson<LedgerData>(
        "/api/ledger?offset=" + data.nextOffset,
      );
      setData({
        ...next,
        rows: Array.from(
          new Map(
            [...data.rows, ...next.rows].map((row) => [row.reference, row]),
          ).values(),
        ),
      });
      setError("");
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setLoading(false);
    }
  }
  return { data, status, error, loading, reload, loadMore };
}
