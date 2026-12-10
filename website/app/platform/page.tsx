import Link from "next/link";
import {
  Blocks,
  Building2,
  CreditCard,
  Fingerprint,
  ShieldCheck,
} from "lucide-react";
import { Footer, Header } from "@/components/shell";

export default function PlatformPage() {
  return (
    <>
      <Header active="platform" />
      <main className="page-width platform-page">
        <span className="eyebrow">
          <Building2 size={15} />
          FOR ORGANISATIONS
        </span>
        <h1>
          Your business.
          <br />A trail people can trust.
        </h1>
        <p className="platform-lead">
          Fundraising is one example. The reusable part is the receipt: a
          payment reference and amount that can be compared with an independent
          Cardano record.
        </p>
        <div className="platform-band">
          <Fingerprint size={48} strokeWidth={1.2} />
          <p>
            Keep the experience yours.
            <br />
            <strong>Make the record verifiable.</strong>
          </p>
        </div>
        <div className="flow-grid">
          <div>
            <span className="flow-icon">
              <CreditCard size={24} />
            </span>
            <h3>Your payment experience</h3>
            <p>
              Use your brand, your campaign or product, and your own Mollie
              merchant account.
            </p>
          </div>
          <div>
            <span className="flow-icon">
              <Blocks size={24} />
            </span>
            <h3>A reusable receipt service</h3>
            <p>
              Confirmed payments create minimal audit records. A separate
              signing worker submits them to Cardano.
            </p>
          </div>
          <div>
            <span className="flow-icon">
              <ShieldCheck size={24} />
            </span>
            <h3>An open verification layer</h3>
            <p>
              Offer a transaction list, CSV export and per-record chain checks
              without exposing customers’ details in the receipt payload.
            </p>
          </div>
        </div>
        <section className="platform-detail">
          <h2>A small foundation, built to adapt.</h2>
          <p>
            Each business can deploy its own frontend, credentials and operator
            wallet. The proof of concept keeps payment handling, receipt
            storage, chain verification and signing separate, so the fundraising
            story can change without rewriting the audit flow.
          </p>
          <p>
            It records payment evidence rather than proving fulfilment, spending
            or accounting completeness. Shared multi-merchant hosting and
            on-chain refund receipts are future extensions.
          </p>
          <div>
            <Link className="button primary" href="/">
              Explore the fundraising example
            </Link>
            <a
              className="button secondary"
              href="https://github.com/sdamion/hackathon2026"
              target="_blank"
              rel="noreferrer"
            >
              View the source
            </a>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
