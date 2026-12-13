import "server-only";

import { agentParams, stateFromRows, type AgentRow, type PositionRow } from "@/lib/agents/plan";
import { getMarket, RUNNER_MARKET_HOURS } from "@/lib/data/market";
import { db } from "@/lib/supabase";

import { DISCLAIMER } from "./format";
import { cachedBody } from "./http";
import { TTL } from "./limits";
import { SIGNAL_SOURCE_AGENT_ID, volTrendDetail, volTrendPortfolio, volTrendSignals, type VolTrendDetail } from "./signals";

const SITE = "https://zolvaagent.app";
/** The real money twin of the signal source (Vol Trend Portfolio 2x on Lighter). */
export const SIGNAL_LIVE_TWIN_ID = "5367c640-2be9-43a4-8323-c5c6ddeb33da";

const RULE = "Vol Trend, long and short with a funding filter, 1,200 hour average, 3% band. Same rule as the real money agent Vol Trend Portfolio 2x on Lighter.";

/**
 * Everything the signal reads, one load: the paper twin's settings, cash and positions (one agent row and up to
 * 6 position rows, about 3 KB) and the hourly closes the runner uses. The closes come from getMarket's caches
 * (isolate, then the edge cache until the next hour's candles), shared with the pages; the database sends the
 * 1,800 hour window only when that cache misses.
 */
async function loadSource() {
  const client = db();
  const [agent, positions, market] = await Promise.all([
    client.from("agents").select("id, strategy, params, token_addresses, status, cash").eq("id", SIGNAL_SOURCE_AGENT_ID).maybeSingle(),
    client.from("positions").select("token_address, quantity, avg_entry_price, opened_at, side, margin, stop_price").eq("agent_id", SIGNAL_SOURCE_AGENT_ID),
    getMarket(client, { perps: true, hours: RUNNER_MARKET_HOURS }),
  ]);
  if (agent.error) throw new Error(`Loading the signal source failed: ${agent.error.message}`);
  if (positions.error) throw new Error(`Loading the signal source's positions failed: ${positions.error.message}`);
  if (!agent.data) return null;

  const row = agent.data as unknown as AgentRow & { cash: number | string };
  const byAddress = new Map(market.tokens.map((token) => [token.address, token]));
  const markets = row.token_addresses.flatMap((address) => {
    const token = byAddress.get(address);
    return token ? [{ address, symbol: token.symbol, closes: token.closes, funding: token.funding }] : [];
  });
  return { params: agentParams(row), markets, hours: market.hours, startTs: market.startTs, cash: row.cash, positions: (positions.data ?? []) as PositionRow[] };
}

/** Where to check the signal's record: the paper twin's proof page and its real money twin's. */
const source = () => ({
  agentId: SIGNAL_SOURCE_AGENT_ID,
  proof: `${SITE}/agents/${SIGNAL_SOURCE_AGENT_ID}/proof`,
  liveTwinProof: `${SITE}/agents/${SIGNAL_LIVE_TWIN_ID}/proof`,
  rule: RULE,
});

/**
 * The body of GET /api/public/v1/signals/vol-trend (free): the rule, markets and positions come from the paper
 * twin of Vol Trend Portfolio 2x; prices from the same market data the hourly runner uses. null = the source
 * agent is missing (the route then answers not found).
 */
export async function volTrendBody() {
  const loaded = await loadSource();
  if (!loaded) return null;
  const held = Object.fromEntries(loaded.positions.map((position) => [position.token_address, position.side === "short" ? ("short" as const) : ("long" as const)]));

  return {
    signal: "vol-trend",
    ...volTrendSignals({ params: loaded.params, markets: loaded.markets, hours: loaded.hours, startTs: loaded.startTs, held }),
    source: { agentId: SIGNAL_SOURCE_AGENT_ID, proof: source().proof, rule: RULE },
    note: "entry is what an agent with no position would do this hour; held is what the paper twin holds. Between the long and short levels the rule keeps whatever it already holds, so entry none is not the same as being out. Beta: free for now, the shape may change.",
    disclaimer: DISCLAIMER,
  };
}

export type VolTrendDetailBody = VolTrendDetail & { signal: "vol-trend-detail"; source: ReturnType<typeof source>; note: string; disclaimer: string };

/**
 * The body of the paid GET /api/x402/v1/signals/vol-trend: the same for every caller within an hour, so it is kept
 * in the edge cache for TTL.signals (5 minutes) like the free endpoint. A paid call that hits the cache reads
 * nothing from the database except the payment rows. null = the source agent is missing.
 */
export async function volTrendDetailBody(): Promise<VolTrendDetailBody | null> {
  return cachedBody("x402/signals/vol-trend", TTL.signals, async () => {
    const loaded = await loadSource();
    if (!loaded) return null;
    const detail = volTrendDetail({ params: loaded.params, markets: loaded.markets, hours: loaded.hours, startTs: loaded.startTs, state: stateFromRows(loaded.cash, loaded.positions) });
    return {
      signal: "vol-trend-detail" as const,
      ...detail,
      source: source(),
      note: "entry is what an agent with no position would do this hour; position is what the paper twin holds, with its size as a percent of its equity. entrySize is what the rule opens from an empty account this hour (runHour's own sizing). The real money twin trades the same rule at a larger size (an experiment since 2026-12-08). Results are hypothetical.",
      disclaimer: DISCLAIMER,
    };
  });
}

/** The paid portfolio view: the twin's open positions scaled to the caller's capital (REST and MCP share it). */
export function volTrendPortfolioBody(body: VolTrendDetailBody, capital: number) {
  return {
    signal: "vol-trend-portfolio" as const,
    ...volTrendPortfolio(body, capital),
    source: body.source,
    note: "The paper twin's open positions at its own weights, scaled to your capital. exposurePct is notional as a percent of equity (the twin uses 2x portfolio leverage); valueUsd is what each position is worth at that size. Results are hypothetical.",
    disclaimer: DISCLAIMER,
  };
}
