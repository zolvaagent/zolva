"use client";

import { useToast } from "@/components/ui/Providers";
import type { Fingerprint } from "@/lib/agents/fingerprint";
import { EXPLORER_URL } from "@/lib/chain";
import { dayAt } from "@/lib/format";

/**
 * The hash recorded for this agent's trading settings (lib/agents/fingerprint.ts), with the day it was
 * recorded: agents made before fingerprints got theirs later than their start.
 */
export function RulesFingerprint({ fingerprint }: { fingerprint: Fingerprint }) {
  const toast = useToast();
  const { sha256, recordedAt, matches, anchorTx, anchoredAt, versions } = fingerprint;
  const latest = versions[versions.length - 1];
  const copy = () => {
    navigator.clipboard?.writeText(sha256).then(
      () => toast("Fingerprint copied"),
      () => toast("Copy failed"),
    );
  };

  return (
    <section className="rules-summary" aria-labelledby="rules-fingerprint-title">
      <h3 className="rules-summary__title" id="rules-fingerprint-title">
        Rules fingerprint
      </h3>
      <div className="rules-fingerprint__row">
        <code className="rules-fingerprint__hash" title={sha256}>
          {sha256.slice(0, 10)}…{sha256.slice(-8)}
        </code>
        <button className="button button--ghost button--small" type="button" onClick={copy}>
          Copy
        </button>
      </div>
      {latest && (
        <p className="strategy-prompt__note" role="status">
          Settings changed {versions.length === 1 ? "once" : `${versions.length} times`} since the start; version {latest.version} since{" "}
          {dayAt(Date.parse(latest.validFrom) / 1000)}: {latest.changes.join("; ") || "no visible change"}. The proof page lists every version.
        </p>
      )}
      {!matches && (
        <p className="strategy-prompt__note rules-fingerprint__warning" role="status">
          <i className="ph ph-warning" aria-hidden="true" /> The current settings no longer match this fingerprint.
        </p>
      )}
      <p className="strategy-prompt__note">
        SHA-256 of the trading settings and markets, recorded by Zolva on {dayAt(Date.parse(recordedAt) / 1000)}.{" "}
        {anchorTx && anchoredAt ? (
          <>
            Written on Robinhood Chain on {dayAt(Date.parse(anchoredAt) / 1000)}:{" "}
            <a className="text-link" href={`${EXPLORER_URL}/tx/${anchorTx}`} target="_blank" rel="noreferrer">
              view the transaction
            </a>
            .
          </>
        ) : (
          "Not on chain yet."
        )}
      </p>
    </section>
  );
}
