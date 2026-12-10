"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Check,
  CreditCard,
  Heart,
  Leaf,
  LockKeyhole,
  MapPin,
  ReceiptText,
  ShieldCheck,
  Sprout,
  Users,
} from "lucide-react";
import { campaign } from "@/lib/config";
import {
  decimalAmount,
  parseAmount,
  MIN_CONTRIBUTION_MINOR,
  MAX_CONTRIBUTION_MINOR,
} from "@/lib/audit";
import { Footer, Header, money, Pill, TrustStrip } from "./shell";
import { Modal } from "./modal";
import { Allocation } from "./allocation";
import { ProjectStory } from "./project-story";
import { fetchJson, useLedger } from "./use-ledger";

export function Fundraising() {
  const { data, status, error, reload } = useLedger();
  const [amount, setAmount] = useState("25");
  const [modal, setModal] = useState<"donate" | "example" | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [requestId, setRequestId] = useState("");
  const [paymentNotice, setPaymentNotice] = useState("");
  const total = data?.totals.project_minor ?? 0;
  const count = data?.totals.count ?? 0;
  const previewAmount = useMemo(() => {
    try {
      return parseAmount(amount);
    } catch {
      return null;
    }
  }, [amount]);

  useEffect(() => {
    const reference = new URLSearchParams(location.search).get("payment");
    if (!reference) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    let attempts = 0;
    const check = async () => {
      try {
        const payment = await fetchJson<{ status: string; mode: string }>(
          "/api/payment/" + encodeURIComponent(reference),
        );
        if (!active) return;
        setPaymentNotice(
          payment.status === "paid"
            ? payment.mode === "test"
              ? "Test payment confirmed. No real money was charged."
              : "Thank you. Mollie confirmed your payment. Your Cardano receipt is queued."
            : ["failed", "expired", "canceled"].includes(payment.status)
              ? "Your payment was " +
                payment.status +
                ". No contribution was recorded."
              : "Waiting for Mollie to confirm your payment. You can safely return later.",
        );
        if (payment.status === "paid") {
          void reload();
          return;
        }
        if (
          ++attempts < 12 &&
          !["failed", "expired", "canceled"].includes(payment.status)
        )
          timer = setTimeout(check, 5000);
      } catch (failure) {
        if (active) setPaymentNotice((failure as Error).message);
      }
    };
    void check();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [reload]);

  function chooseAmount(value: string) {
    setAmount(value);
    setRequestId("");
    setMessage("");
  }
  function openDonation() {
    try {
      parseAmount(amount);
      setMessage("");
      setModal("donate");
    } catch (failure) {
      setMessage((failure as Error).message);
    }
  }
  async function pay() {
    setBusy(true);
    setMessage("");
    const id = requestId || crypto.randomUUID();
    setRequestId(id);
    try {
      const result = await fetchJson<{ checkoutUrl: string }>("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: decimalAmount(parseAmount(amount)),
          requestId: id,
          campaign: campaign.id,
        }),
      });
      window.location.assign(result.checkoutUrl);
    } catch (failure) {
      setMessage((failure as Error).message);
      setBusy(false);
    }
  }

  return (
    <>
      <Header />
      <main className="page-width">
        <div className="project-topline">
          <span className="eyebrow">
            <Leaf size={14} />
            COMMUNITY & ENVIRONMENT
          </span>
          <span className="location">
            <MapPin size={14} />
            {campaign.location}
          </span>
        </div>
        <div className="project-heading">
          <div>
            <h1>
              A greener space.
              <br />A stronger community.
            </h1>
            <p>
              Help us turn an empty city plot into a garden that brings people
              together.
            </p>
          </div>
          <span className="transparent-tag">
            <ShieldCheck size={18} />
            <span>
              Small contributions.
              <br />
              <strong>A traceable difference.</strong>
            </span>
          </span>
        </div>
        {paymentNotice && (
          <div role="status" className="notice payment-notice">
            <ReceiptText size={19} />
            {paymentNotice}
            <a href="/ledger">View ledger</a>
          </div>
        )}
        <section className="campaign-grid" aria-label="Support the garden">
          <div className="campaign-photo">
            <img
              src={campaign.image}
              alt="Young vegetable seedlings growing in pots"
            />
            <div className="photo-shade" />
            <span className="photo-label">
              <Sprout size={16} />
              More than a garden. A place to belong.
            </span>
            <span className="image-credit">
              Photo: Unsplash · Illustrative project
            </span>
          </div>
          <div className="funding-card">
            <div className="funding-heading">
              <span className="small-label">LET’S GROW SOMETHING GOOD</span>
              <Heart size={20} />
            </div>
            <div className="raised">
              {data ? money(total) : "—"}
              <span>for the project</span>
            </div>
            <p className="goal">of our {money(campaign.goalMinor)} goal</p>
            <p className="allocation-note">
              Before payment-provider charges and refunds.
            </p>
            <div
              className="progress-track"
              role="progressbar"
              aria-label="Fundraising progress"
              aria-valuemin={0}
              aria-valuemax={campaign.goalMinor}
              aria-valuenow={total}
            >
              <span
                style={{
                  width:
                    Math.min(100, (total / campaign.goalMinor) * 100) + "%",
                }}
              />
            </div>
            <div className="funding-stats">
              <span>
                <Users size={15} />
                <strong>{count}</strong>{" "}
                {count === 1 ? "contribution" : "contributions"}
              </span>
              <span>
                {Math.floor((total / campaign.goalMinor) * 100)}% funded
              </span>
            </div>
            <hr />
            <label className="amount-label" htmlFor="donation-amount">
              Choose your contribution. Minimum €10.
            </label>
            <div className="amount-choices">
              {["10", "25", "50", "100"].map((value) => (
                <button
                  key={value}
                  className={amount === value ? "chosen" : ""}
                  aria-pressed={amount === value}
                  onClick={() => chooseAmount(value)}
                >
                  €{value}
                </button>
              ))}
            </div>
            <div className="custom-amount">
              <span>€</span>
              <input
                id="donation-amount"
                type="number"
                min={MIN_CONTRIBUTION_MINOR / 100}
                max={MAX_CONTRIBUTION_MINOR / 100}
                step="0.01"
                inputMode="decimal"
                value={amount}
                onChange={(event) => chooseAmount(event.target.value)}
                aria-label="Donation amount in euros"
              />
              <span>EUR</span>
            </div>
            {previewAmount != null && (
              <Allocation amountMinor={previewAmount} />
            )}
            <button
              className="button primary support-button"
              onClick={openDonation}
            >
              <Heart size={17} />
              Support this project
            </button>
            {message && !modal && (
              <p role="alert" className="error-text">
                {message}
              </p>
            )}
            <p className="secure-checkout">
              <LockKeyhole size={13} />
              Secure card checkout with <strong>mollie</strong>
            </p>
            <p className="setup-note">
              {status?.payments === "not_configured"
                ? "This example project is not accepting payments yet."
                : status?.payments === "test"
                  ? "Mollie test mode · No real money is charged."
                  : status?.payments === "live"
                    ? "Real card payments · Cardano receipt follows confirmation."
                    : "Checking payment availability…"}
            </p>
          </div>
        </section>
        <div className="organiser">
          <span className="organiser-icon">
            <Sprout size={22} />
          </span>
          <span>
            Organised by <strong>{campaign.organiser}</strong>
            <small>Community-led. Open by design.</small>
          </span>
          <span className="example-project">Example campaign</span>
        </div>
        <TrustStrip />
        <ProjectStory
          network={status?.network ?? "preview"}
          showExample={() => setModal("example")}
        />
        <section className="how-section" id="how-it-works">
          <div className="section-title">
            <div>
              <span className="section-kicker">
                SIMPLE TO GIVE. POSSIBLE TO VERIFY.
              </span>
              <h2>From your contribution to a lasting record.</h2>
            </div>
            <span className="network-label">
              Cardano {status?.network ?? "preview"}
            </span>
          </div>
          <div className="flow-grid">
            <div>
              <span className="flow-icon">
                <CreditCard size={22} />
              </span>
              <h3>Support with your card</h3>
              <p>
                Choose an amount and complete secure checkout on Mollie. No
                crypto wallet needed.
              </p>
            </div>
            <div>
              <span className="flow-icon">
                <ReceiptText size={22} />
              </span>
              <h3>Receive a unique reference</h3>
              <p>
                The backend confirms your payment with Mollie and queues an
                on-chain receipt.
              </p>
            </div>
            <div>
              <span className="flow-icon">
                <ShieldCheck size={22} />
              </span>
              <h3>Follow the proof</h3>
              <p>
                Check the reference and amount against Cardano from the public
                ledger.
              </p>
            </div>
          </div>
        </section>
        <section className="recent-section">
          <div className="section-title">
            <div>
              <span className="section-kicker">
                NOTHING HIDDEN IN THE TOTAL
              </span>
              <h2>Every contribution has a place.</h2>
            </div>
            <a className="button secondary" href="/ledger">
              Open public ledger
            </a>
          </div>
          {error ? (
            <div className="notice">
              <span>{error}</span>
              <button className="text-button" onClick={() => void reload()}>
                Try again
              </button>
            </div>
          ) : data?.rows.length ? (
            <div className="recent-list">
              {data.rows.slice(0, 3).map((row) => (
                <div key={row.reference}>
                  <span className="receipt-icon">
                    <ReceiptText size={19} />
                  </span>
                  <span className="mono">
                    {row.reference.slice(0, 15)}…
                    {row.source_mode === "test" && <small>Test payment</small>}
                  </span>
                  <strong>{money(row.amount_minor)}</strong>
                  <Pill status={row.status} />
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-recent">
              <span className="receipt-icon">
                <ReceiptText size={23} />
              </span>
              <div>
                <strong>
                  {data
                    ? "A fresh start, with an open ledger."
                    : "Loading the public ledger…"}
                </strong>
                <p>
                  {data
                    ? "Confirmed contributions will appear here. No sample payments are included in the total."
                    : "Checking for confirmed contributions."}
                </p>
              </div>
              <span className="empty-total">
                {data ? "0 recorded payments" : ""}
              </span>
            </div>
          )}
        </section>
      </main>
      <Footer />
      {modal === "donate" && (
        <Modal
          title="A little support goes a long way."
          close={() => {
            if (!busy) {
              setModal(null);
              setMessage("");
            }
          }}
        >
          <p className="modal-subtitle">
            Your contribution to {campaign.name}.
          </p>
          <div className="donation-summary">
            <span>Total card payment</span>
            <strong>{money(parseAmount(amount))}</strong>
          </div>
          <Allocation amountMinor={parseAmount(amount)} />
          <p className="muted">
            The €1 recordkeeping budget is included in your payment. It supports
            recording and network costs; the actual Cardano fee varies and is
            paid separately in ADA. Project allocation is before
            payment-provider charges and refunds.
          </p>
          <div className="modal-info">
            <ShieldCheck size={21} />
            <p>
              Pay securely on Mollie. After confirmation, only your transaction
              reference and amount are queued for Cardano.
            </p>
          </div>
          {status?.payments === "not_configured" && (
            <div className="notice">
              The organiser has not connected Mollie yet. No money will be
              charged.
            </div>
          )}
          {status?.payments === "test" && (
            <div className="notice">
              Mollie test mode. This will not charge real money.
            </div>
          )}
          {status && !status.cardano && (
            <p className="muted">
              The Cardano signer is not connected yet. Confirmed payments will
              remain queued until it is configured.
            </p>
          )}
          {message && (
            <p className="error-text" role="alert">
              {message}
            </p>
          )}
          <button
            className="button primary full-width"
            disabled={busy || status?.payments === "not_configured" || !status}
            onClick={() => void pay()}
          >
            {busy ? "Opening secure checkout…" : "Continue to Mollie"}
            <LockKeyhole size={16} />
          </button>
          <p className="secure-checkout">Card details stay with Mollie.</p>
        </Modal>
      )}
      {modal === "example" && (
        <Modal
          title="A receipt with nothing extra."
          close={() => setModal(null)}
        >
          <span className="example-badge">
            Illustrative example · not an on-chain record
          </span>
          <p className="modal-subtitle">
            A €25 payment would produce this payload under Cardano metadata
            label 1741:
          </p>
          <Allocation amountMinor={2500} />
          <pre className="payload-example">
            {
              '{\n  "transaction": "TX-<unique-reference>",\n  "amount": 2500\n}'
            }
          </pre>
          <div className="receipt-features">
            <span>
              <Check size={16} />
              Amount expressed in euro cents
            </span>
            <span>
              <Check size={16} />
              No donor or card details in the payload
            </span>
            <span>
              <Check size={16} />
              One Cardano transaction per payment
            </span>
          </div>
          <p className="muted">
            The network also exposes its normal transaction data, including the
            operator wallet’s addresses and fees. A recorded receipt is evidence
            of the recorded values, not independent proof of a card settlement.
          </p>
          <a className="button secondary full-width" href="/ledger">
            Explore the public ledger
          </a>
        </Modal>
      )}
    </>
  );
}
