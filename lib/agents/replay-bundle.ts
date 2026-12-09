/**
 * "Replay it yourself": everything one published paper agent's replay needs, as one JSON document (the
 * bundle), and the function that replays it. The server (lib/data/verify.ts, GET /api/public/v1/agents/{id}/verify)
 * and the local script (scripts/verify-local.mts, `npm run verify:local`) both call replayBundle, so a replay run
 * on anyone's computer is the same code as Zolva's. No database or server imports here: Node runs this file
 * directly (relative .ts imports, like the engine).
 *
 * The bundle holds rows as the database returned them (strings for numeric columns included) and the raw
 * candles; cleaning the closes (buildCloseSeries) and every conversion happen in replayBundle.
 */
import { paramsLookback, type AgentParams, type Decision } from "../engine/engine.ts";
import { buildCloseSeries, HOUR_SECONDS, OUTLIER_WINDOW } from "../engine/series.ts";
import { agentParams, type AgentRow } from "./plan.ts";
import { paramsVersions, type ParamsVersion, type SettingsVersionRow } from "./settings-versions.ts";
import { anchorsFromRecord, verifyAgent, type HourWindow, type VerifyResult } from "./verify.ts";

export const BUNDLE_FORMAT = "zolva-replay/1";

/** One market's stored hours from candle_closes_for: [unix time, close, funding rate?, open interest?]. */
export type RawCandle = [number, number | string, (number | string | null)?, (number | string | null)?];
/** One market's hourly highs and lows from candle_ranges_for: [unix time, high, low]. */
export type RawRange = [number, number | string | null, number | string | null];

export type ReplayBundle = {
  format: typeof BUNDLE_FORMAT;
  agentId: string;
  /** Git commit of the engine that built the bundle (github.com/zolvaagent/zolva); null when unknown. */
  engineCommit: string | null;
  builtAt: string;
  /** The agents row: strategy, params, markets and start capital (agentParams reads it). */
  agent: AgentRow & { start_capital: number | string };
  /** Settings versions, oldest first (agent_settings_versions); empty when the settings never changed. */
  versions: SettingsVersionRow[];
  /** Every hour the agent ran, oldest first. Decisions carry the close the agent saw (from 2026-11-14). */
  runs: { ts: string; equity: number | string; cash: number | string; decisions: Decision[] | null }[];
  trades: { ts: string; token_address: string; side: string; quantity: number | string; price: number | string; cost_usd: number | string }[];
  /** Market symbol by token address, for the plain-words details. */
  symbols: Record<string, string>;
  /** Raw stored hours of each market from closesFrom on (candle_closes_for). */
  closesFrom: string | null;
  candles: Record<string, RawCandle[]>;
  /** Hourly highs and lows from the replay's first hour, only for a Lab structure agent (candle_ranges_for). */
  ranges: Record<string, RawRange[]> | null;
};

export type VerifyReport = Omit<VerifyResult, "priceCorrections"> & {
  agentId: string;
  firstHour: string | null;
  lastHour: string | null;
  /** As in VerifyResult, with market symbols instead of token addresses. */
  priceCorrections: { hours: number; recent: { at: number; market: string; then: number; now: number }[] };
};

export type Ranges = Record<string, { high: (number | null)[]; low: (number | null)[] }>;

/** True when an agent's settings trade the Lab structure setup, the only reader of hourly highs and lows. */
export function needsRanges(params: Pick<AgentParams, "structure"> | null | undefined): boolean {
  return Boolean(params?.structure);
}

/**
 * What a replay needs from the settings versions: every market any of them traded (current order first) so the
 * closes are loaded once, and the settings with the longest look-back for that load.
 */
export function replayPlan(current: AgentParams, currentMarkets: string[], versions: readonly ParamsVersion[]) {
  const markets = [...currentMarkets];
  for (const version of versions) for (const market of version.markets) if (!markets.includes(market)) markets.push(market);
  const lookbackParams = versions.reduce((longest, version) => (paramsLookback(version.params) > paramsLookback(longest) ? version.params : longest), current);
  return { markets, lookbackParams };
}

/** First hour of the price series: the rules' look-back plus a day before the first hour replayed. */
export function replayStartTs(lookbackParams: AgentParams, first: number): number {
  return first - (paramsLookback(lookbackParams) + 24) * HOUR_SECONDS;
}

/** The first stored hour a replay starting at startTs reads: the outlier filter looks back from startTs. */
export function closesFromTs(startTs: number): number {
  return startTs - OUTLIER_WINDOW * HOUR_SECONDS;
}

/** Cleaned closes, funding and open interest of `tokens` from startTs to last, built from the raw stored hours. */
export function seriesFromCandles(candlesByToken: Map<string, RawCandle[]>, tokens: string[], startTs: number, last: number) {
  const series: Record<string, (number | null)[]> = {};
  const funding: Record<string, (number | null)[]> = {};
  const openInterest: Record<string, (number | null)[]> = {};
  for (const address of tokens) {
    const candles = candlesByToken.get(address) ?? [];
    series[address] = buildCloseSeries(
      candles.map(([time, close]) => ({ time: Number(time), close: Number(close) })),
      startTs,
      last,
    ).closes;
    const rates = new Map(candles.map(([time, , rate]) => [Number(time), rate == null ? null : Number(rate)]));
    funding[address] = series[address].map((_, i) => rates.get(startTs + i * HOUR_SECONDS) ?? null);
    const interest = new Map(candles.map(([time, , , value]) => [Number(time), value == null ? null : Number(value)]));
    openInterest[address] = series[address].map((_, i) => interest.get(startTs + i * HOUR_SECONDS) ?? null);
  }
  return { series, funding, openInterest };
}

/**
 * Hourly high and low of `tokens`, aligned with a close series that starts at `startTs` and has `hours` entries,
 * from raw stored ranges read from `readFrom` on. An hour with no stored range whose close the series filled in
 * (`closes`) becomes a flat bar at that close, as in Research's test; with no close it stays null (a gap).
 */
export function rangesFromRaw(
  raw: Record<string, RawRange[]>,
  tokens: string[],
  startTs: number,
  hours: number,
  readFrom: number,
  closes: Record<string, readonly (number | null)[]> = {},
): Ranges {
  const ranges: Ranges = {};
  for (const token of tokens) {
    const high: (number | null)[] = new Array(hours).fill(null);
    const low: (number | null)[] = new Array(hours).fill(null);
    for (const [ts, h, l] of raw[token] ?? []) {
      const index = Math.round((Number(ts) - startTs) / HOUR_SECONDS);
      if (index < 0 || index >= hours || h == null || l == null) continue;
      high[index] = Number(h);
      low[index] = Number(l);
    }
    const series = closes[token] ?? [];
    for (let index = Math.max(0, Math.round((readFrom - startTs) / HOUR_SECONDS)); index < hours; index++) {
      const close = series[index];
      if (high[index] == null && close != null) high[index] = low[index] = close;
    }
    ranges[token] = { high, low };
  }
  return ranges;
}

/** The hours a bundle must cover: first and last hour run, and where its price series starts. */
export function bundleWindow(bundle: Pick<ReplayBundle, "agent" | "versions" | "runs">) {
  const params = agentParams(bundle.agent);
  const versions = paramsVersions(bundle.versions);
  const { markets, lookbackParams } = replayPlan(params, bundle.agent.token_addresses as string[], versions);
  if (!bundle.runs.length) return { params, versions, markets, lookbackParams, first: null, last: null, startTs: null };
  const first = Date.parse(bundle.runs[0].ts) / 1000;
  const last = Date.parse(bundle.runs[bundle.runs.length - 1].ts) / 1000;
  return { params, versions, markets, lookbackParams, first, last, startTs: replayStartTs(lookbackParams, first) };
}

/**
 * Replays one agent from its bundle with the engine (lib/agents/verify.ts) and compares every trade and its
 * value with the record. Throws on a bundle in an unknown format.
 */
export function replayBundle(bundle: ReplayBundle): VerifyReport {
  if (bundle.format !== BUNDLE_FORMAT) throw new Error(`Unknown bundle format ${String(bundle.format)}; this engine reads ${BUNDLE_FORMAT}.`);
  const { params, versions, markets, first, last, startTs } = bundleWindow(bundle);
  const { runs, trades } = bundle;
  const startCapital = Number(bundle.agent.start_capital);
  const base = { agentId: bundle.agentId, firstHour: runs[0]?.ts ?? null, lastHour: runs[runs.length - 1]?.ts ?? null };
  if (first === null || last === null || startTs === null) {
    const empty = verifyAgent({ params, startCapital, series: {}, funding: {}, startTs: 0, runs: [], trades: [] });
    return { ...base, ...empty, priceCorrections: { hours: 0, recent: [] } };
  }

  const { series, funding, openInterest } = seriesFromCandles(new Map(Object.entries(bundle.candles)), markets, startTs, last);
  const hours = Math.round((last - startTs) / HOUR_SECONDS) + 1;
  const ranges = bundle.ranges ? rangesFromRaw(bundle.ranges, markets, startTs, hours, startTs, series) : undefined;

  // Spot long-only agents are checked hour by hour from the recorded state (see anchorsFromRecord). A preset
  // can short too (spike_fade, bounce_short, dip_fade), so any trade other than a buy or sell rules it out.
  const recordedTrades = trades.map((trade) => ({ ts: Date.parse(trade.ts) / 1000, token: trade.token_address, side: trade.side, quantity: Number(trade.quantity), price: Number(trade.price), costUsd: Number(trade.cost_usd) }));
  const longOnlySpot =
    params.venue !== "perps" && !params.sizing && !params.rules?.shortEntry && recordedTrades.every((trade) => trade.side === "buy" || trade.side === "sell");
  const anchors = longOnlySpot ? anchorsFromRecord(startCapital, runs.map((run) => ({ ts: Date.parse(run.ts) / 1000, cash: Number(run.cash) })), recordedTrades) : undefined;

  const result = verifyAgent({
    params,
    versions,
    startCapital,
    series,
    funding,
    openInterest,
    ...(ranges ? { ranges } : {}),
    startTs,
    runs: runs.map((run) => ({ ts: Date.parse(run.ts) / 1000, equity: Number(run.equity), decisions: run.decisions ?? [] })),
    trades: recordedTrades,
    ...(anchors ? { anchors } : {}),
  });

  // Market symbols instead of token addresses in the plain-words details.
  const tokenSymbols = Object.entries(bundle.symbols).map(([address, symbol]) => ({ address, symbol }));
  const named = (detail: string) => tokenSymbols.reduce((text, token) => text.split(token.address).join(token.symbol), detail);
  const rename = (difference: VerifyResult["firstDifference"]) => (difference ? { ...difference, detail: named(difference.detail) } : null);
  const renameAll = (differences: HourWindow["differences"]) => differences.map((difference) => ({ ...difference, detail: named(difference.detail) }));
  const renameWindow = (window: HourWindow | null) =>
    window ? { ...window, firstDifference: rename(window.firstDifference), lastDifference: rename(window.lastDifference), differences: renameAll(window.differences) } : null;
  return {
    ...base,
    ...result,
    firstDifference: rename(result.firstDifference),
    lastDifference: rename(result.lastDifference),
    differences: renameAll(result.differences),
    unverifiable: renameWindow(result.unverifiable),
    priceCorrections: {
      hours: result.priceCorrections.hours,
      recent: result.priceCorrections.recent.map(({ at, token, then, now }) => ({ at, market: bundle.symbols[token] ?? token, then, now })),
    },
  };
}
