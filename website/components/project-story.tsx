"use client";

import { useState } from "react";
import { Blocks, ChevronDown, ExternalLink, ReceiptText } from "lucide-react";
import { money } from "./shell";

const questions = [
  [
    "How is my contribution allocated?",
    "The minimum payment is €10. Each payment includes a €1 recordkeeping budget, so €10 allocates €9 to the project and €1 to recording and network costs. The Cardano transaction records the full amount paid. The actual network fee is paid separately in ADA and can differ from €1. Each object also permanently locks an ADA deposit; project allocations are before payment-provider charges and refunds.",
  ],
  [
    "What is recorded on Cardano?",
    "A receipt object containing only an opaque ID and the amount in euro cents, embedded in a contract output. An authorised receipt token identifies it, and the contract prevents later edits or removal. Your name, email and card details are not part of the receipt payload. Cardano’s normal wallet addresses and transaction fees remain public.",
  ],
  [
    "Do I need a crypto wallet?",
    "No. You pay by card through Mollie. The organiser’s separate wallet pays the Cardano transaction fee and the ADA deposit permanently locked with each object.",
  ],
  [
    "What can I verify?",
    "You can compare each receipt’s reference and amount with its Cardano record. This proves what was recorded; it does not independently prove a bank settlement, that every payment was included, or how the donation was spent.",
  ],
  [
    "Is this a real campaign?",
    "This is an illustrative fundraising project and a working integration proof of concept. Card payments are available only after the owner connects Mollie; test payments are clearly labelled.",
  ],
];

export function ProjectStory({
  network,
  showExample,
}: {
  network: string;
  showExample: () => void;
}) {
  const [tab, setTab] = useState("story");
  return (
    <section className="story-grid" id="story">
      <div>
        <div className="tabs" role="tablist" aria-label="Project details">
          {[
            ["story", "The story"],
            ["budget", "Plan & budget"],
            ["questions", "Questions"],
          ].map(([value, label]) => (
            <button
              key={value}
              id={"tab-" + value}
              role="tab"
              aria-selected={tab === value}
              aria-controls={"panel-" + value}
              onClick={() => setTab(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <div
          className="story-content"
          id={"panel-" + tab}
          role="tabpanel"
          aria-labelledby={"tab-" + tab}
        >
          {tab === "story" ? (
            <>
              <span className="section-kicker">
                A SMALL PLOT. A SHARED POSSIBILITY.
              </span>
              <h2>Let’s make room for something better.</h2>
              <p>
                There’s a little corner of our neighbourhood waiting for a new
                beginning. We want to fill it with raised beds, native flowers,
                and a table where neighbours become friends.
              </p>
              <p>
                Your contribution will help create an accessible community
                garden: a space to grow fresh food, share skills, and spend a
                little more time outside.
              </p>
              <p>
                This is an example campaign showing how ordinary payments can
                leave a record anyone can check. The same receipt service can
                support other organisations and use cases.
              </p>
            </>
          ) : tab === "budget" ? (
            <>
              <span className="section-kicker">WHERE THE FUNDING WOULD GO</span>
              <h2>A practical plan for a shared space.</h2>
              <div className="budget-list">
                {[
                  ["Raised beds & garden infrastructure", 1000000],
                  ["Soil, plants & growing supplies", 750000],
                  ["Accessible paths & shared seating", 750000],
                ].map(([label, amount]) => (
                  <div key={label}>
                    <span>{label}</span>
                    <strong>{money(Number(amount))}</strong>
                  </div>
                ))}
              </div>
              <p>
                These are illustrative budget allocations for the proof of
                concept. Payment receipts verify recorded contributions, rather
                than how funds are later spent.
              </p>
            </>
          ) : (
            <>
              <h2>A few things you might be wondering.</h2>
              {questions.map(([title, answer]) => (
                <details key={title}>
                  <summary>
                    {title}
                    <ChevronDown size={16} />
                  </summary>
                  <p>{answer}</p>
                </details>
              ))}
            </>
          )}
        </div>
      </div>
      <aside className="proof-card">
        <span className="proof-icon">
          <ReceiptText size={28} strokeWidth={1.5} />
        </span>
        <span className="section-kicker">A LITTLE MORE TRANSPARENCY</span>
        <h3>
          Your support.
          <br />A record you can follow.
        </h3>
        <p>
          Every confirmed payment gets a unique receipt. Once recorded on
          Cardano, you can compare it with the public ledger.
        </p>
        <button className="text-button" onClick={showExample}>
          See what a receipt looks like
          <ExternalLink size={14} />
        </button>
        <div className="proof-card-footer">
          <Blocks size={17} />
          <span>
            Powered by Cardano<span>{network} network</span>
          </span>
        </div>
      </aside>
    </section>
  );
}
