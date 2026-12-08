/**
 * Proof page (/agents/[id]/proof): what an agent's record looks like next to the backtest of its rule.
 * Pure functions over the agent detail; nothing here reads the database.
 *
 * The backtest figures are fixed numbers from Research, stored as Research wrote them and never
 * recomputed (portfolio: docs/perps-research.md "Many-coin momentum portfolio", 2026-11-25; single coin
 * agents: Research's answer of 2026-12-04). A rerun is a new record with its own date. Only Tested agents
 * (lib/agents/tested.ts) get a backtest record: an Experiment has no backtest of its own to stand next to.
 */
import type { AgentParams } from "../engine/engine.ts";

/** A portfolio agent is held to its backtest's worst drop plus this many points (docs/zolva-v2-plan.md, Pillar B guardrails). */
export const DROP_MARGIN_POINTS = 5;

export type BacktestRecord = {
  /** Where the numbers come from. */
  source: string;
  period: string;
  markets: string;
  leverage: number;
  /** Compound return a year, as Research wrote it ("+45%", "about +15%"). */
  yearly: string;
  worstDropPct: number;
  yearsUp: string;
  /** The costs the test charged. */
  costs: string;
  /** What the test did and did not cover, in plain words. */
  caveat: string;
  /** A real money twin of this rule pauses at the worst drop plus DROP_MARGIN_POINTS (the portfolio only). */
  livePause: boolean;
};

/** Vol Trend portfolio on the 6 Lighter perps Zolva lists, equal sleeves, L+S rule, 2x on the account. */
export const VOL_TREND_PORTFOLIO_2X: BacktestRecord = {
  source: "docs/perps-research.md, Many-coin momentum portfolio (2026-11-25)",
  period: "2021 to 2026",
  markets: "BTC, ETH, SOL, XRP, NEAR, ZEC perps",
  leverage: 2,
  yearly: "+45%",
  worstDropPct: 20,
  yearsUp: "6 of 6",
  costs: "0.05% a fill plus real funding, Binance prices, hourly closes",
  caveat: "These 6 markets include the coins the rule was first tuned on; the 19-coin check (+31%/yr, worst drop 15%) is the more independent result.",
  livePause: true,
};

const PERPS_SOURCE = "scripts/research-alt-funding.mts, run 2026-11-25 (commit a720cdc), Binance hourly 2020-10-15 to 2026-11-25";
const PERPS_CAVEAT = "One coin only, so drops run larger than the portfolio's. Binance prices and funding, not Lighter's own. Past results, not a promise.";
const SPOT_SOURCE = "scripts/research-preset-years.mts, run 2026-11-16";
const SPOT_CAVEAT = "Spot costs 10x more per trade than perps; long only, so it sits in cash in downtrends.";

/** One coin, one rule (Research, 2026-12-04). Keyed by market symbol and side ("long" or "long_short"). */
const SINGLE: Record<string, { yearly: string; worstDropPct: number; yearsUp: string; extra?: string }> = {
  "SOL-PERP:long": { yearly: "+19%", worstDropPct: 20, yearsUp: "5 of 6" },
  "XRP-PERP:long": { yearly: "+13%", worstDropPct: 21, yearsUp: "5 of 6" },
  "NEAR-PERP:long": { yearly: "+14%", worstDropPct: 30, yearsUp: "4 of 6", extra: "Its worst drop touched the 30% limit." },
  "ZEC-PERP:long": { yearly: "+16%", worstDropPct: 26, yearsUp: "4 of 6" },
  "SOL-PERP:long_short": { yearly: "+22%", worstDropPct: 22, yearsUp: "5 of 6" },
  "XRP-PERP:long_short": { yearly: "+10%", worstDropPct: 28, yearsUp: "4 of 6" },
  "NEAR-PERP:long_short": { yearly: "+21%", worstDropPct: 23, yearsUp: "4 of 6" },
  "ZEC-PERP:long_short": { yearly: "+14%", worstDropPct: 26, yearsUp: "5 of 6" },
  "BTC:long": { yearly: "about +15%", worstDropPct: 19, yearsUp: "4 of 6 (2025 flat)" },
  "ETH:long": { yearly: "about +14%", worstDropPct: 17, yearsUp: "6 of 6" },
};

/**
 * The backtest record that applies to an agent, or null when Research stored none for it. Only for a Tested
 * agent (so its settings are exactly the tested rule's): the 2x portfolio, or one of the single coin agents
 * above. The 1x portfolio, BTC-PERP and ETH-PERP singles and the OI agents have no stored figures.
 */
export function backtestFor(agent: { tested: boolean | undefined; params: Pick<AgentParams, "portfolio" | "venue" | "rules">; symbols: string[] }): BacktestRecord | null {
  if (!agent.tested) return null;
  const { params } = agent;
  if (params.portfolio) return Number(params.portfolio.leverage) === VOL_TREND_PORTFOLIO_2X.leverage ? VOL_TREND_PORTFOLIO_2X : null;
  if (agent.symbols.length !== 1) return null;
  const symbol = agent.symbols[0];
  const side = params.rules?.shortEntry ? "long_short" : "long";
  const row = SINGLE[`${symbol}:${side}`];
  if (!row) return null;
  const perps = params.venue === "perps";
  return {
    source: perps ? PERPS_SOURCE : SPOT_SOURCE,
    period: perps ? "2021 to 2026 (2026 to date)" : "2021 to 2026-11-16",
    markets: perps ? `${symbol} (${side === "long" ? "long only" : "long and short"})` : `${symbol} spot, long only`,
    leverage: 1,
    yearly: row.yearly,
    worstDropPct: row.worstDropPct,
    yearsUp: row.yearsUp,
    costs: perps ? "0.05% a fill plus real funding" : "0.5% a fill, no funding",
    caveat: [perps ? PERPS_CAVEAT : SPOT_CAVEAT, row.extra].filter(Boolean).join(" "),
    livePause: false,
  };
}

/** Largest peak to trough fall of an equity series, in % (0 for fewer than 2 points). */
export function worstDropPct(equity: readonly number[]): number {
  let peak = -Infinity;
  let worst = 0;
  for (const value of equity) {
    peak = Math.max(peak, value);
    if (peak > 0) worst = Math.max(worst, ((peak - value) / peak) * 100);
  }
  return worst;
}

/** The latest stored "Verify this agent" result (agent_verify_status), as the proof page reads it. */
export type StoredVerify = {
  status: "match" | "differs" | "no_history";
  hours: number;
  hoursDiffering: number;
  /** Hours whose look-back predates stored closes (before 2026-11-14) that differ; they do not decide the status. */
  unverifiableDiffering: number;
  /** The most recent differing hours (at most 20, oldest first), in plain words with market symbols. */
  differences: { at: number; detail: string }[];
  checkedAt: string;
};

/** A stored result older than this is shown as out of date rather than as the current state. */
export const VERIFY_STALE_HOURS = 48;

export type ReplayCheck = {
  kind: "match" | "differs" | "none" | "stale";
  text: string;
  /** The hours to list under the sentence: the most recent differing hours when the result differs, else none. */
  differences: { at: number; detail: string }[];
};

/**
 * One plain sentence on whether the agent's record matches a replay of its rules with the open source engine
 * (lib/agents/verify.ts, refreshed in rotation by the hourly tick). Paper agents only: a real money agent's
 * check is its stored live check (lib/agents/live-check.ts); this sentence shows only while it has none.
 */
export function replayCheck(verify: StoredVerify | null, options: { live: boolean; published: boolean; nowSeconds: number }): ReplayCheck {
  const none = (text: string): ReplayCheck => ({ kind: "none", text, differences: [] });
  if (options.live) return none("Real money hours are not replayed yet: the hourly check starts once the agent has hours with a stored start state. Every order is listed on the agent page.");
  // The rotation covers published agents only (database egress, owner's call 2026-12-08); a stored result from
  // before an agent was unpublished is not shown either, since it is no longer kept up to date.
  if (!options.published) return none("The replay check runs on published agents only. Publish this agent to have it replayed in the hourly rotation.");
  if (!verify) return none("Not replayed yet. The hourly check replays two published agents an hour in rotation, so it reaches each one within a day or two.");
  const checkedSeconds = Date.parse(verify.checkedAt) / 1000;
  const when = new Date(verify.checkedAt).toISOString().slice(0, 16).replace("T", " ");
  if (options.nowSeconds - checkedSeconds > VERIFY_STALE_HOURS * 3600) {
    return { kind: "stale", text: `Last replayed ${when} UTC, more than ${VERIFY_STALE_HOURS} hours ago; it is checked again in rotation.`, differences: [] };
  }
  if (verify.status === "no_history") return none("No hours to replay yet.");
  if (verify.status === "differs") {
    const listed = verify.differences.length;
    const which = listed === 0 ? "" : listed < verify.hoursDiffering ? ` The most recent ${listed} are listed below.` : " They are listed below.";
    return { kind: "differs", text: `Replayed ${when} UTC: ${verify.hoursDiffering} of ${verify.hours} hours differ from the record.${which}`, differences: verify.differences };
  }
  const apart = verify.unverifiableDiffering ? ` ${verify.unverifiableDiffering} older hours could not be checked on the closes the agent saw and are reported apart.` : "";
  return { kind: "match", text: `Replayed ${when} UTC with the open source engine: all ${verify.hours} hours match the record, trades and value.${apart}`, differences: [] };
}

export type Proof = {
  hours: number;
  returnPct: number;
  holdReturnPct: number;
  liveDropPct: number;
  /** The drop at which the agent is paused: the backtest's worst drop plus the margin. Null without a backtest. */
  pauseAtPct: number | null;
  withinLimit: boolean | null;
};

/** The live (or paper) record against the backtest. `runs` are oldest first, as AgentDetail gives them. */
export function proofOf(runs: readonly { equity: number; holdEquity: number }[], backtest: BacktestRecord | null): Proof {
  const first = runs[0];
  const last = runs[runs.length - 1];
  const liveDropPct = worstDropPct(runs.map((run) => run.equity));
  // Only a rule with a real money twin has a pause limit; a single coin agent's backtest is shown for comparison only.
  const pauseAtPct = backtest?.livePause ? backtest.worstDropPct + DROP_MARGIN_POINTS : null;
  return {
    hours: runs.length,
    returnPct: first && last && first.equity > 0 ? (last.equity / first.equity - 1) * 100 : 0,
    holdReturnPct: first && last && first.holdEquity > 0 ? (last.holdEquity / first.holdEquity - 1) * 100 : 0,
    liveDropPct,
    pauseAtPct,
    withinLimit: pauseAtPct === null ? null : liveDropPct <= pauseAtPct,
  };
}
