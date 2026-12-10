/**
 * The replay check for a real money agent (proof page). Two claims, checked apart:
 *
 * 1. Decisions follow the rules: each hour is replayed with runHour, the only decision function, from the
 *    state the live runner decided from (agent_runs.start_state, synced from Lighter) on the closes the
 *    agent stored, and every market's action must equal the recorded one. Hours without a stored start
 *    state (before it was kept) cannot be checked and are counted apart.
 * 2. Orders follow the decisions: every trade a decision asked for (buy, sell, short, cover, including a
 *    daily resize) must be a recorded fill in that hour, and no fill may lack a decision.
 *
 * Values are not compared: real fills differ from the engine's prices, and Lighter, not the engine, is the
 * truth for a live account. Pure, so it is unit tested; the loader is lib/data/live-check.ts.
 */
import { runHour, type AgentParams, type Decision } from "../engine/engine.ts";
import { stateFromRows, type PositionRow } from "./plan.ts";
import { seriesFor, versionAt, type ParamsVersion } from "./settings-versions.ts";

export type LiveRun = {
  ts: number;
  decisions: Decision[];
  /** What the runner decided this hour from, or null for hours before start states were kept. */
  startState: { cash: number; positions: PositionRow[] } | null;
};
export type LiveTrade = { ts: number; token: string; side: string };

export type LiveCheckInput = {
  params: AgentParams;
  /**
   * The agent's settings versions (lib/agents/settings-versions.ts), oldest first, when its settings changed:
   * each hour is replayed with the settings in force when it was decided. Empty or absent: params for every hour.
   */
  versions?: readonly ParamsVersion[];
  /** Cleaned hourly closes per token address, index 0 at startTs. */
  series: Record<string, (number | null)[]>;
  funding: Record<string, (number | null)[]>;
  openInterest?: Record<string, (number | null)[]>;
  startTs: number;
  /** Hours since the agent went live, oldest first. */
  runs: LiveRun[];
  trades: LiveTrade[];
};

export type HourDifference = { at: number; detail: string };

export type LiveCheck = {
  /** since: the first hour with a stored start state (unix seconds), null when there is none. */
  decisions: { checked: number; matching: number; notCheckable: number; since: number | null; differences: HourDifference[] };
  orders: { hours: number; asked: number; filled: number; missing: number; extra: number; differences: HourDifference[] };
};

const TRADE_ACTIONS = new Set(["buy", "sell", "short", "cover"]);
const list = (keys: string[]) => (keys.length ? keys.join(", ") : "nothing");

/** token:action of every decision that asked for a trade, sorted. */
const asked = (decisions: Decision[]) => decisions.filter((decision) => TRADE_ACTIONS.has(decision.action)).map((decision) => `${decision.token}:${decision.action}`).sort();

/** Multiset difference: the keys of `a` not covered by `b`. */
function without(a: string[], b: string[]): string[] {
  const rest = [...b];
  return a.filter((key) => {
    const at = rest.indexOf(key);
    if (at < 0) return true;
    rest.splice(at, 1);
    return false;
  });
}

export function checkLive(input: LiveCheckInput): LiveCheck {
  const runs = [...input.runs].sort((a, b) => a.ts - b.ts);

  // The closes the agent saw: every close a decision stored put back in its hour (as lib/agents/verify.ts does).
  const seen: Record<string, (number | null)[]> = {};
  for (const [token, closes] of Object.entries(input.series)) seen[token] = [...closes];
  for (const run of runs) {
    const index = Math.round((run.ts - input.startTs) / 3600);
    for (const decision of run.decisions) {
      if (typeof decision.price === "number" && seen[decision.token] && index >= 0 && index < seen[decision.token].length) seen[decision.token][index] = decision.price;
    }
  }

  const decisions: LiveCheck["decisions"] = { checked: 0, matching: 0, notCheckable: 0, since: null, differences: [] };
  const orders: LiveCheck["orders"] = { hours: 0, asked: 0, filled: 0, missing: 0, extra: 0, differences: [] };
  const filledByHour = new Map<number, string[]>();
  for (const trade of input.trades) filledByHour.set(trade.ts, [...(filledByHour.get(trade.ts) ?? []), `${trade.token}:${trade.side}`]);

  for (const run of runs) {
    // 1. The decision, replayed from the stored start state.
    if (!run.startState) {
      decisions.notCheckable += 1;
    } else {
      const index = Math.round((run.ts - input.startTs) / 3600);
      const passed = run.decisions.filter((decision) => decision.ai?.verdict === "passed");
      const veto = passed.length ? new Map(passed.map((decision) => [decision.token, decision.ai!.reasoning])) : undefined;
      const options = { funding: input.funding, ...(input.openInterest ? { openInterest: input.openInterest } : {}), ...(veto ? { veto } : {}) };
      const version = versionAt(input.versions ?? [], run.ts);
      const replay = runHour(stateFromRows(run.startState.cash, run.startState.positions), version?.params ?? input.params, version ? seriesFor(seen, version.markets) : seen, index, run.ts, options);
      const replayActions = replay.decisions.map((decision) => `${decision.token}:${decision.action}`).sort();
      const recordedActions = run.decisions.map((decision) => `${decision.token}:${decision.action}`).sort();
      decisions.checked += 1;
      decisions.since ??= run.ts;
      if (replayActions.join("|") === recordedActions.join("|")) decisions.matching += 1;
      else decisions.differences.push({ at: run.ts, detail: `replay ${list(asked(replay.decisions))}, recorded ${list(asked(run.decisions))}` });
    }

    // 2. The orders, against what the recorded decision asked for.
    const wanted = asked(run.decisions);
    const filled = [...(filledByHour.get(run.ts) ?? [])].sort();
    orders.hours += 1;
    orders.asked += wanted.length;
    const missing = without(wanted, filled);
    const extra = without(filled, wanted);
    orders.filled += wanted.length - missing.length;
    orders.missing += missing.length;
    orders.extra += extra.length;
    if (missing.length || extra.length) {
      const parts = [missing.length ? `not filled: ${list(missing)}` : "", extra.length ? `filled without a decision: ${list(extra)}` : ""].filter(Boolean);
      orders.differences.push({ at: run.ts, detail: parts.join("; ") });
    }
  }
  return { decisions, orders };
}

/** Differences kept in a stored running check (newest first is what the page shows; counts cover the rest). */
export const STORED_DIFFERENCES_MAX = 200;

/**
 * Adds the check of later hours to the check of earlier ones, so the hourly job replays only the new
 * hour (egress: docs/real-money-users-plan.md 6a). `later` must cover only hours after every hour of
 * `earlier`. Equal to one check over all hours, except that a later hour's look-back then uses the stored
 * candles instead of the closes earlier decisions saw; the weekly full check (lib/data/live-check.ts)
 * replaces the running one, so a candle repaired after the fact cannot leave a difference behind for long.
 */
export function mergeLiveChecks(earlier: LiveCheck, later: LiveCheck): LiveCheck {
  const keep = (a: HourDifference[], b: HourDifference[]) => [...a, ...b].slice(-STORED_DIFFERENCES_MAX);
  return {
    decisions: {
      checked: earlier.decisions.checked + later.decisions.checked,
      matching: earlier.decisions.matching + later.decisions.matching,
      notCheckable: earlier.decisions.notCheckable + later.decisions.notCheckable,
      since: earlier.decisions.since ?? later.decisions.since,
      differences: keep(earlier.decisions.differences, later.decisions.differences),
    },
    orders: {
      hours: earlier.orders.hours + later.orders.hours,
      asked: earlier.orders.asked + later.orders.asked,
      filled: earlier.orders.filled + later.orders.filled,
      missing: earlier.orders.missing + later.orders.missing,
      extra: earlier.orders.extra + later.orders.extra,
      differences: keep(earlier.orders.differences, later.orders.differences),
    },
  };
}

export type LiveCheckSummary ={ decisions: string; orders: string; differences: { at: number; text: string }[] };

/** Most differences listed on the page; the counts above them cover the rest. */
export const LIVE_DIFFERENCES_SHOWN = 5;

/** The proof page's plain words for a live check. `name` turns a token address into its market symbol. */
export function describeLiveCheck(check: LiveCheck, liveSince: number, name: (token: string) => string = (token) => token): LiveCheckSummary {
  const day = new Date(liveSince * 1000).toISOString().slice(0, 16).replace("T", " ");
  const rename = (text: string) => text.replace(/([0-9a-zA-Z:_-]+):(buy|sell|short|cover)/g, (_, token: string, side: string) => `${name(token)} ${side}`);
  const { decisions: d, orders: o } = check;
  const apart = d.notCheckable ? ` ${d.notCheckable} earlier hours have no stored start state and are not checked.` : "";
  const decisions = d.checked
    ? `${d.matching} of ${d.checked} hours replayed from the state they were decided from match the rules.${apart}`
    : `No hour can be replayed yet: the state each hour is decided from is kept from now on.${apart}`;
  const orders = o.asked || o.extra
    ? `Since ${day} UTC the decisions asked for ${o.asked} trades: ${o.filled} filled, ${o.missing} not filled${o.extra ? `, and ${o.extra} filled without a decision` : ""}.`
    : `Since ${day} UTC no decision asked for a trade.`;
  const differences = [...d.differences.map((x) => ({ at: x.at, text: `Decision: ${rename(x.detail)}` })), ...o.differences.map((x) => ({ at: x.at, text: `Orders: ${rename(x.detail)}` }))]
    .sort((a, b) => b.at - a.at)
    .slice(0, LIVE_DIFFERENCES_SHOWN);
  return { decisions, orders, differences };
}

/** Hours of matching record a real money agent needs before it is called Verified live: a full day. */
export const VERIFIED_LIVE_MIN_HOURS = 24;

export type VerifiedLive = { ok: boolean; since: number | null; hours: number };

/**
 * The "Verified live" badge (docs/zolva-v2-plan.md, Pillar A): over every hour that can be checked (from the
 * first stored start state on), each decision matches a replay of the rules and every trade a decision asked
 * for filled, with no fill lacking a decision. At least VERIFIED_LIVE_MIN_HOURS such hours. Order problems
 * before that window stay on the proof page; they do not count here because no decision there can be checked.
 */
export function verifiedLive(check: LiveCheck): VerifiedLive {
  const { checked, matching, since } = check.decisions;
  const ordersClean = since !== null && check.orders.differences.every((difference) => difference.at < since);
  return { ok: checked >= VERIFIED_LIVE_MIN_HOURS && matching === checked && ordersClean, since, hours: checked };
}
