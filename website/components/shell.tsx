import {
  Building2,
  Fingerprint,
  HeartHandshake,
  ShieldCheck,
} from "lucide-react";

export function Brand() {
  return (
    <a href="/" className="brand" aria-label="Trace home">
      <span className="brand-symbol">
        <span />
        <span />
        <span />
        <span />
      </span>
      trace<span className="brand-period">.</span>
    </a>
  );
}

export function Header({ active = "project" }: { active?: string }) {
  return (
    <header className="site-header">
      <div className="header-inner">
        <Brand />
        <nav aria-label="Main navigation">
          <a className={active === "project" ? "active" : ""} href="/">
            The project
          </a>
          <a className={active === "ledger" ? "active" : ""} href="/ledger">
            Public ledger
          </a>
          <a href="/#how-it-works">How it works</a>
        </nav>
        <a className="organisation-link" href="/platform">
          <Building2 size={16} />
          For organisations
        </a>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="site-footer">
      <div>
        <Brand />
        <span>Every contribution, accounted for.</span>
      </div>
      <div>
        <span className="poc-label">Proof of concept</span>
        <a href="/admin">Owner dashboard</a>
        <a
          href="https://github.com/sdamion/hackathon2026"
          target="_blank"
          rel="noreferrer"
        >
          Source code
        </a>
      </div>
    </footer>
  );
}

export function TrustStrip() {
  return (
    <div className="trust-strip">
      <div>
        <HeartHandshake />
        <span>
          <strong>Give with confidence</strong>
          <small>Card payments handled by Mollie</small>
        </span>
      </div>
      <div>
        <Fingerprint />
        <span>
          <strong>A record, without your details</strong>
          <small>Only a reference and amount on-chain</small>
        </span>
      </div>
      <div>
        <ShieldCheck />
        <span>
          <strong>Proof anyone can check</strong>
          <small>Compare each receipt with Cardano</small>
        </span>
      </div>
    </div>
  );
}

export const money = (minor: number) =>
  new Intl.NumberFormat("en-IE", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: minor % 100 ? 2 : 0,
  }).format(minor / 100);

export function Pill({ status }: { status: string }) {
  const label: Record<string, string> = {
    queued: "Queued for Cardano",
    prepared: "Ready to submit",
    submitted: "Awaiting confirmation",
    confirmed: "Recorded on Cardano",
  };
  return (
    <span
      className={
        "status-pill " + (status === "confirmed" ? "recorded" : "pending")
      }
    >
      <span />
      {label[status] ?? status}
    </span>
  );
}
