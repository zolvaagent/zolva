"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";

/** Set to the wallet that closed the banner, so another account in this browser still sees its own. */
const closedKey = (address: string) => `zolva_real_money_banner_closed:${address}`;

function readClosed(address: string): boolean {
  try {
    return localStorage.getItem(closedKey(address)) !== null;
  } catch {
    return false;
  }
}

const subscribe = (onChange: () => void) => {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
};

/** Dashboard banner: real money is on for the wallet and the setup is not finished (lib/live/next-step.ts). */
export function RealMoneyBanner({ address, href }: { address: string; href: string }) {
  // Closed while rendering on the server and hydrating, so a banner that was closed never flashes.
  const stored = useSyncExternalStore(subscribe, () => readClosed(address), () => true);
  const [closed, setClosed] = useState(false);
  if (stored || closed) return null;

  const close = () => {
    try {
      localStorage.setItem(closedKey(address), "1");
    } catch {
      // Nothing to keep; the banner still closes for this visit.
    }
    setClosed(true);
  };

  return (
    <section className="card real-money-banner" aria-label="Real money is on">
      <i className="ph ph-wallet" aria-hidden="true" />
      <span className="real-money-banner__text">
        <strong>Real money is on for your wallet</strong>
        <span className="muted">Finish the setup to start your first real money agent.</span>
      </span>
      <Link className="button button--primary" href={href}>
        Finish setup
      </Link>
      <button className="agent-panel__close" type="button" onClick={close} aria-label="Close this message">
        <i className="ph ph-x" aria-hidden="true" />
      </button>
    </section>
  );
}
