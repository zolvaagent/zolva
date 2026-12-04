import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { readFingerprint } from "@/lib/agents/fingerprint";
import { agentParams } from "@/lib/agents/plan";
import { backtestFor, DROP_MARGIN_POINTS, proofOf } from "@/lib/agents/proof";
import { canViewAgent } from "@/lib/agents/visibility";
import { getSessionAddress } from "@/lib/auth/session";
import { getAgentDetail } from "@/lib/data/agents";
import { ProofBadges } from "@/components/app/ProofBadges";
import { loadLiveCheck } from "@/lib/data/live-check";
import { loadReplayCheck } from "@/lib/data/proof";
import { cachedBody } from "@/lib/public-api/http";
import { dayAt, percent } from "@/lib/format";
import { db } from "@/lib/supabase";

export const dynamic = "force-dynamic";

type ProofProps = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: ProofProps): Promise<Metadata> {
  const { id } = await params;
  const [detail, address] = await Promise.all([getAgentDetail(db(), id), getSessionAddress()]);
  return { title: detail && canViewAgent(detail, address) ? `Proof: ${detail.agent.name}` : "Agent not found" };
}

/**
 * Proof page v1: the agent's fingerprint, its live record next to the backtest it launched on, and its
 * latest trades. Only agents Research stored a backtest for have a proof page (lib/agents/proof.ts).
 */
export default async function ProofPage({ params }: ProofProps) {
  const { id } = await params;
  const [detail, address] = await Promise.all([getAgentDetail(db(), id), getSessionAddress()]);
  if (!detail || !canViewAgent(detail, address)) notFound();
  const backtest = backtestFor({ tested: detail.summary.tested, params: agentParams(detail.agent), symbols: detail.summary.tokens.map((token) => token.symbol) });
  if (!backtest) notFound();

  const proof = proofOf(detail.runs, backtest);
  const replay = await loadReplayCheck(db(), detail.agent.id, detail.agent.mode === "live");
  // Real money agents: decisions and orders replayed since going live. Cached 5 minutes: it loads the agent's
  // whole live history and the closes behind it.
  const liveCheck = detail.agent.mode === "live" ? await cachedBody(`proof/live-check/${detail.agent.id}`, 300, () => loadLiveCheck(db(), detail.agent.id)) : null;
  const fingerprint = readFingerprint(detail.agent);
  const live = detail.agent.mode === "live";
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
            {live ? "Real money" : "Paper"} record next to the backtest it was launched on{since ? `, since ${since}` : ""}. Nothing here is a promise.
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
                {fingerprint.matches ? "The current settings still hash to it." : "The current settings no longer match it."} Not on chain yet.
              </p>
            </>
          ) : (
            <p className="strategy-prompt__note">No fingerprint recorded for this agent.</p>
          )}
        </section>

        <section className="rules-summary" aria-labelledby="proof-record">
          <h3 className="rules-summary__title" id="proof-record">
            Record vs backtest
          </h3>
          <table className="table">
            <thead>
              <tr>
                <th scope="col" />
                <th scope="col">{live ? "Live" : "Paper"}</th>
                <th scope="col">Backtest</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Period</th>
                <td>{proof.hours} hours</td>
                <td>{backtest.period}</td>
              </tr>
              <tr>
                <th scope="row">Return</th>
                <td>{percent(proof.returnPct)} (holding {percent(proof.holdReturnPct)})</td>
                <td>
                  {backtest.yearly} a year, {backtest.yearsUp} years up
                </td>
              </tr>
              <tr>
                <th scope="row">Worst drop</th>
                <td>{percent(-proof.liveDropPct, { signed: false })}</td>
                <td>{percent(-backtest.worstDropPct, { signed: false })}</td>
              </tr>
            </tbody>
          </table>
          <p className="strategy-prompt__note">
            {proof.pauseAtPct !== null && (
              <>
                {live ? "Paused automatically" : "The real money twin is paused automatically"} if the drop passes {proof.pauseAtPct}% (the backtest&apos;s worst drop plus{" "}
                {DROP_MARGIN_POINTS} points). {proof.withinLimit ? "It is inside that limit now." : "It is past that limit."}{" "}
              </>
            )}
            {proof.pauseAtPct === null && proof.liveDropPct > backtest.worstDropPct && "Its drop is already deeper than the backtest's worst. "}
            {proof.hours < 24 * 30 && "A record this short says little: compare it with the backtest again after 90 days."}
          </p>
        </section>

        <section className="rules-summary" aria-labelledby="proof-backtest">
          <h3 className="rules-summary__title" id="proof-backtest">
            The backtest
          </h3>
          <p className="strategy-prompt__note">
            {backtest.markets}
            {backtest.leverage > 1 ? `, ${backtest.leverage}x on the account` : ""}, {backtest.period}. Costs: {backtest.costs}. {backtest.caveat} Source: {backtest.source}.
          </p>
        </section>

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
            <p className="strategy-prompt__note">
              <strong>Replay check:</strong> {replay.text}
            </p>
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
              differ from the engine&apos;s prices, and Lighter is the record for the account. Checked again every 5 minutes at most.
            </p>
          </section>
        )}
      </div>
    </div>
  );
}
