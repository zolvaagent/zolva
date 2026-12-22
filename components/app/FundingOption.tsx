import type { ReactNode } from "react";

/**
 * One way to fund the real money wallet, shown as a card in Studio's "Fund your wallet" step (Spice Flow, RAVN).
 * Cards sit in a `.fund-options` grid; a card alone in it takes the full width.
 */
export function FundingOption({ logo, title, note, children }: { logo: ReactNode; title: string; note: ReactNode; children: ReactNode }) {
  return (
    <div className="fund-option">
      <div className="fund-head">
        {logo}
        <strong>{title}</strong>
      </div>
      <span className="muted">{note}</span>
      <div className="fund-actions">{children}</div>
    </div>
  );
}

/** Spicenet's logo (Spice Flow has none of its own), decorative. */
export function SpiceFlowLogo() {
  return <img className="fund-logo" src="/brand/partners/spicenet-64.png" alt="" width={32} height={32} />;
}

/** RAVN's mark, unchanged from app.ravn.exchange, on its dark tile. Decorative. */
export function RavnLogo() {
  return (
    <span className="fund-logo fund-logo--ravn" aria-hidden="true">
      <img src="/brand/partners/ravn-mark.svg" alt="" width={19} height={22} />
    </span>
  );
}
