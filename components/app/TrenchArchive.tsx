import type { ReactNode } from "react";
import Link from "next/link";

/** The house agent's whole record, counted from trench_trades after its last sell on 16 December 2026. */
const RESULTS = [
  { value: "25", label: "tokens bought and sold, 17 November to 16 December 2026" },
  { value: "3 of 25", label: "closed with a profit" },
  { value: "-$25.66", label: "in total, on $99.07 of buys, all of it our own money" },
] as const;

const BUILT = [
  { icon: "sliders-horizontal", title: "Presets, no code", body: "Curve Rider for tokens near graduation, Graduated Safe for tokens after it, or your own numbers with the stop loss locked." },
  { icon: "wallet", title: "Its own wallet", body: "Each agent had a separate wallet that belonged to the account. Zolva could only trade from it and send funds back." },
  { icon: "timer", title: "A decision every minute", body: "It scanned Pons tokens, ran Rushr's safety check and its own filters, and wrote down why it bought, sold or passed." },
  { icon: "shield-check", title: "Every trade checked", body: "Rushr built each trade. Zolva checked every field of it before signing." },
] as const;

/** /trenches while lib/trench/open.ts is false: what it was and how it did. `children` holds the reader's own agents. */
export function TrenchArchive({ children }: { children?: ReactNode }) {
  return (
    <div className="container page trenches-page">
      <div className="page__head">
        <div>
          <h1 className="page__title">Trenches</h1>
          <p className="page__lead">No-code agents that traded memecoins on Robinhood Chain through Rushr, from November to December 2026.</p>
        </div>
      </div>
      <TrenchArchivedNote />

      {children}

      <section className="trench-section" aria-labelledby="trench-results">
        <h2 id="trench-results" className="trench-section__title">How it did</h2>
        <div className="trench-costs">
          {RESULTS.map((result) => (
            <div key={result.value}>
              <strong>{result.value}</strong>
              <span className="muted">{result.label}</span>
            </div>
          ))}
        </div>
        <p className="muted">
          This is the agent Zolva ran on this page. The backtest came out as a no-go too. Both are in the <Link className="text-link" href="/devlog?area=trenches">dev log</Link>.
        </p>
      </section>

      <section className="trench-section" aria-labelledby="trench-built">
        <h2 id="trench-built" className="trench-section__title">What we built</h2>
        <ul className="trench-steps-grid">
          {BUILT.map((item) => (
            <li key={item.title} className="trench-step">
              <span className="trench-step__icon" aria-hidden="true">
                <i className={`ph ph-${item.icon}`} />
              </span>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export function TrenchArchivedNote() {
  return (
    <p className="trenches-warning trenches-warning--archived" role="note">
      <i className="ph ph-archive" aria-hidden="true" />
      <span>Archived. Rushr, the platform these agents traded through, has shut down, so they no longer trade and new ones can&apos;t be made.</span>
    </p>
  );
}
