import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { anchoredAfterStart } from "@/lib/agents/anchor";
import { readFingerprint } from "@/lib/agents/fingerprint";
import { symbolFor } from "@/lib/agents/settings-versions";
import { EXPLORER_URL } from "@/lib/chain";
import { agentParams } from "@/lib/agents/plan";
import { backtestFor, DROP_MARGIN_POINTS, proofOf } from "@/lib/agents/proof";
import { canViewAgent } from "@/lib/agents/visibility";
import { getSessionAddress } from "@/lib/auth/session";
import { loadAgentDetail } from "@/lib/data/agents";
import { ProofBadges } from "@/components/app/ProofBadges";
import { storedLiveCheck } from "@/lib/data/live-check";
import { loadReplayCheck } from "@/lib/data/proof";
import { dayAt, percent } from "@/lib/format";
import { db } from "@/lib/supabase";

export const dynamic = "force-dynamic";

type ProofProps = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: ProofProps): Promise<Metadata> {
  const { id } = await params;
  const [detail, address] = await Promise.all([loadAgentDetail(id, "none"), getSessionAddress()]);
  return { title: detail && canViewAgent(detail, address) ? `Proof: ${detail.agent.name}` : "Agent not found" };
}

/**
 * Proof page, for every agent: its fingerprint, badges, the replay check, its record next to holding the
 * same markets, and its latest trades. Agents Research stored a backtest for (lib/agents/proof.ts) also show
 * the backtest and, for the portfolio, the pause limit. Reads no decisions (database egress).
 */
export default async function ProofPage({ params }: ProofProps) {
  const { id } = await params;
  const [detail, address] = await Promise.all([loadAgentDetail(id, "none"), getSessionAddress()]);
  if (!detail || !canViewAgent(detail, address)) notFound();
  const backtest = backtestFor({ tested: detail.summary.tested, params: agentParams(detail.agent), symbols: detail.summary.tokens.map((token) => token.symbol) });

  const live = detail.agent.mode === "live";
  const proof = proofOf(detail.runs, backtest);
  const client = db();
  const [replay, liveCheck] = await Promise.all([
    loadReplayCheck(client, detail.agent.id, live, detail.agent.published_at !== null),
    // Real money agents: decisions and orders replayed since going live, stored once an hour by the tick.
    live ? storedLiveCheck(client, detail.agent.id) : Promise.resolve(null),
  ]);
  const fingerprint = readFingerprint(detail.agent, detail.settingsVersions, symbolFor(detail));
  const since = detail.runs[0] ? dayAt(detail.runs[0].ts) : null;

  return (
    <div className="container page">
      <div className="page__head">
        <div>
          <Link className="text-link" href={`/agents/${detail.agent.id}`}>
            ← {detail.agent.name}
          </Link>
          <h1 className="page__title" style={{ marginTop: "var(--space-100)" }}>
            Proof
          </h1>
          <div className="agent-head__meta">
            <ProofBadges tested={detail.summary.tested} verified={liveCheck?.verified ?? null} />
          </div>
          <p className="muted">
            {live ? "Real money" : "Paper"} record {backtest ? "next to the backtest it was launched on" : "next to holding the same markets"}
            {since ? `, since ${since}` : ""}. Nothing here is a promise.{" "}
            <Link className="text-link" href="/docs/methodology">
              How these checks work
            </Link>
          </p>
        </div>
      </div>

      <div className="stack">
        <section className="rules-summary" aria-labelledby="proof-fingerprint">
          <h3 className="rules-summary__title" id="proof-fingerprint">
            Rules fingerprint
          </h3>
          {fingerprint ? (
            <>
              <code className="rules-fingerprint__hash" style={{ wordBreak: "break-all" }}>
                {fingerprint.sha256}
              </code>
              <p className="strategy-prompt__note">
                Recorded by Zolva on {dayAt(Date.parse(fingerprint.recordedAt) / 1000)}.{" "}
                {fingerprint.versions.length > 0
                  ? fingerprint.matches
                    ? `The current settings are version ${fingerprint.versions[fingerprint.versions.length - 1].version}, listed below.`
                    : "The current settings match no recorded version."
                  : fingerprint.matches
                    ? "The current settings still hash to it."
                    : "The current settings no longer match it."}{" "}
                {fingerprint.anchorTx && fingerprint.anchoredAt ? (
                  <>
                    Written on Robinhood Chain on {dayAt(Date.parse(fingerprint.anchoredAt) / 1000)} (
                    <a className="text-link" href={`${EXPLORER_URL}/tx/${fingerprint.anchorTx}`} target="_blank" rel="noreferrer">
                      transaction
                    </a>
                    ): its input data is <code>zolva:zr1:</code> followed by this hash.
                    {anchoredAfterStart(detail.agent.created_at, fingerprint.anchoredAt) && " That was after the agent started, so it proves the settings from that day on."}
                  </>
                ) : (
                  "Not on chain yet."
                )}
              </p>
              {fingerprint.versions.length > 0 && (
                <>
                  <p className="strategy-prompt__note">
                    <strong>Settings changed after the start.</strong> The hash above is version 1. Each later version is recorded with the time it took effect and written on chain
                    the same way; the replay checks use the settings that were in force each hour.
                  </p>
                  <ul className="strategy-prompt__note">
                    {fingerprint.versions.map((version) => (
                      <li key={version.version}>
                        Version {version.version}, from {new Date(version.validFrom).toISOString().slice(0, 16).replace("T", " ")} UTC
                        {version.timeSource === "zolva" ? " (time entered by Zolva: this change was made before the database recorded changes)" : ""}:{" "}
                        {version.changes.join("; ") || "no visible change"}.{" "}
                        {version.sha256 ? <code style={{ wordBreak: "break-all" }}>{version.sha256}</code> : "Hash pending."}{" "}
                        {version.anchorTx ? (
                          <a className="text-link" href={`${EXPLORER_URL}/tx/${version.anchorTx}`} target="_blank" rel="noreferrer">
                            transaction
                          </a>
                        ) : (
                          "Not on chain yet."
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          ) : (
            <p className="strategy-prompt__note">No fingerprint recorded for this agent.</p>
          )}
        </section>

        <section className="rules-summary" aria-labelledby="proof-record">
          <h3 className="rules-summary__title" id="proof-record">
            {backtest ? "Record vs backtest" : "Record"}
          </h3>
          <table className="table">
            <thead>
              <tr>
                <th scope="col" />
                <th scope="col">{live ? "Live" : "Paper"}</th>
                {backtest && <th scope="col">Backtest</th>}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Period</th>
                <td>{proof.hours} hours</td>
                {backtest && <td>{backtest.period}</td>}
              </tr>
              <tr>
                <th scope="row">Return</th>
                <td>{percent(proof.returnPct)} (holding {percent(proof.holdReturnPct)})</td>
                {backtest && (
                  <td>
                    {backtest.yearly} a year, {backtest.yearsUp} years up
                  </td>
                )}
              </tr>
              <tr>
                <th scope="row">Worst drop</th>
                <td>{percent(-proof.liveDropPct, { signed: false })}</td>
                {backtest && <td>{percent(-backtest.worstDropPct, { signed: false })}</td>}
              </tr>
            </tbody>
          </table>
          <p className="strategy-prompt__note">
            {backtest && proof.pauseAtPct !== null && (
              <>
                {live ? "Paused automatically" : "The real money twin is paused automatically"} if the drop passes {proof.pauseAtPct}% (the backtest&apos;s worst drop plus{" "}
                {DROP_MARGIN_POINTS} points). {proof.withinLimit ? "It is inside that limit now." : "It is past that limit."}{" "}
              </>
            )}
            {backtest && proof.pauseAtPct === null && proof.liveDropPct > backtest.worstDropPct && "Its drop is already deeper than the backtest's worst. "}
            {!backtest && (detail.summary.tested ? "Research stored no backtest figures for these exact settings. " : "An Experiment: its rule has not passed Research's 6 year test, so there is no backtest to stand next to. ")}
            {proof.hours < 24 * 30 && (backtest ? "A record this short says little: compare it with the backtest again after 90 days." : "A record this short says little.")}
          </p>
        </section>

        {backtest && (
          <section className="rules-summary" aria-labelledby="proof-backtest">
            <h3 className="rules-summary__title" id="proof-backtest">
              The backtest
            </h3>
            <p className="strategy-prompt__note">
              {backtest.markets}
              {backtest.leverage > 1 ? `, ${backtest.leverage}x on the account` : ""}, {backtest.period}. Costs: {backtest.costs}. {backtest.caveat} Source: {backtest.source}.
            </p>
          </section>
        )}

        <section className="rules-summary" aria-labelledby="proof-trades">
          <h3 className="rules-summary__title" id="proof-trades">
            Latest trades
          </h3>
          {detail.trades.length === 0 ? (
            <p className="strategy-prompt__note">No trades yet.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">When</th>
                  <th scope="col">Market</th>
                  <th scope="col">Side</th>
                  <th scope="col">Price</th>
                  <th scope="col">Why</th>
                </tr>
              </thead>
              <tbody>
                {detail.trades.slice(0, 20).map((trade) => (
                  <tr key={`${trade.ts}-${trade.token}-${trade.side}`}>
                    <td>{dayAt(trade.ts)}</td>
                    <td>{trade.symbol}</td>
                    <td>{trade.side}</td>
                    <td>{trade.price.toLocaleString("en-US", { maximumFractionDigits: 4 })}</td>
                    <td>{trade.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {!liveCheck && (
            <>
              <p className="strategy-prompt__note">
                <strong>Replay check:</strong> {replay.text}
              </p>
              {replay.differences.length > 0 && (
                <ul className="strategy-prompt__note">
                  {replay.differences.map((difference) => (
                    <li key={difference.at}>
                      {new Date(difference.at * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC: {difference.detail}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>

        {liveCheck && (
          <section className="rules-summary" aria-labelledby="proof-live-check">
            <h3 className="rules-summary__title" id="proof-live-check">
              Real money replay check
            </h3>
            <p className="strategy-prompt__note">
              <strong>Decisions:</strong> {liveCheck.decisions}
            </p>
            <p className="strategy-prompt__note">
              <strong>Orders:</strong> {liveCheck.orders}
            </p>
            {liveCheck.differences.length > 0 && (
              <ul className="strategy-prompt__note">
                {liveCheck.differences.map((difference) => (
                  <li key={`${difference.at}-${difference.text}`}>
                    {new Date(difference.at * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC: {difference.text}
                  </li>
                ))}
              </ul>
            )}
            <p className="strategy-prompt__note">
              Each hour is replayed with the same engine function the agent runs, from the positions and cash it synced from Lighter before deciding. Values are not compared: real fills
              differ from the engine&apos;s prices, and Lighter is the record for the account. Checked once an hour.
            </p>
          </section>
        )}
      </div>
    </div>
  );
}
