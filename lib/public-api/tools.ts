/**
 * Filters for the MCP tools (lib/public-api/mcp.ts), applied to the cached public API
 * bodies. Pure, so the same body serves every filter and the logic is tested.
 */
import { z } from "zod";

import { DECISION_HOURS, type PublicAgent } from "./format";

export const AGENT_SORTS = ["return", "vs_holding", "drawdown"] as const;

/**
 * The keyless MCP tools: name, title, description and inputs. lib/public-api/mcp.ts
 * registers them with their handlers, and /docs/mcp renders its tool table from here.
 */
export const READ_TOOLS = {
  list_agents: {
    title: "List agents",
    description: "Published Zolva agents with their return, return vs simply holding the same markets, worst drop and trade count. Paper trading only.",
    inputSchema: {
      strategy: z.enum(["momentum", "mean_reversion", "dip_hunter", "spike_fade", "dip_fade", "bounce_short", "dca", "custom"]).optional().describe("Only agents using this strategy"),
      market: z.string().max(17).optional().describe("Only agents watching this market symbol, such as NVDA, ETH or BTC-PERP"),
      venue: z.enum(["spot", "perps"]).optional().describe("Only spot agents (tokens, long only) or only perps agents (Lighter, long or short)"),
      sortBy: z.enum(AGENT_SORTS).optional().describe("return (default, highest first), vs_holding (most ahead of holding first) or drawdown (smallest worst drop first)"),
      limit: z.number().int().min(1).max(50).optional().describe("How many agents to return, default 20"),
    },
  },
  verify_agent: {
    title: "Verify agent",
    description:
      "Replays one published agent with Zolva's open source engine over every hour it ran, on the closes it saw and the same funding, and compares every trade and its value with the record. Returns match or the first hour that differs; hours whose look-back predates stored prices (2026-11-14) are reported apart as unverifiable. Results are cached for 6 hours: lastHour is the newest hour replayed.",
    inputSchema: { id: z.string().uuid().describe("The agent id from list_agents") },
  },
  get_agent: {
    title: "Get agent",
    description: `One published agent: settings, hourly value vs holding for 7 days, open positions, latest trades, and every decision of the last ${DECISION_HOURS} hours with its reason.`,
    inputSchema: {
      id: z.string().uuid().describe("The agent id from list_agents"),
      compact: z.boolean().optional().describe("true for a short answer under about 8,000 characters: the agent, its settings and fingerprint hash, positions, the newest 5 trades and 5 decisions with their reasons, and equity once a day. Use it when you can read only the start of an answer"),
    },
  },
  list_markets: {
    title: "List markets",
    description: "Every market Zolva prices on Robinhood Chain: latest hourly price, 1 hour to 30 day changes, a 7 day sparkline and how many agents trade it. Perps (venue perps, symbols like BTC-PERP) also carry their funding rate. Spot tokens that Longbow (Morpho Blue lending) accepts as collateral for USDG carry longbow: { lltvPct, borrowAprPct, availableUsdg, feedFrozen, url }, otherwise null (borrowAprPct is null while the price feed is paused; rates change, not investment advice).",
    inputSchema: {
      assetClass: z.enum(["stock", "crypto"]).optional().describe("Only stocks or only crypto"),
      venue: z.enum(["spot", "perps"]).optional().describe("Only spot tokens or only Lighter perps"),
    },
  },
  get_market: {
    title: "Get market",
    description: "One market: up to 30 days of hourly closes, the published agents trading it, and its Longbow lending market if any (longbow: { lltvPct, borrowAprPct, availableUsdg, feedFrozen, url } or null; rates change, not investment advice).",
    inputSchema: { symbol: z.string().min(1).max(17).describe("Market symbol, such as NVDA, SPY, ETH or BTC-PERP") },
  },
  recent_activity: {
    title: "Recent trades",
    description: "Trades by published agents over the last 48 hours, newest first, each with the agent's own reason.",
    inputSchema: {
      market: z.string().max(17).optional().describe("Only trades in this market, such as NVDA or BTC-PERP"),
      agentId: z.string().uuid().optional().describe("Only trades by this agent"),
      limit: z.number().int().min(1).max(200).optional().describe("How many trades to return, default 50"),
    },
  },
  get_consensus: {
    title: "Agent positions by market",
    description:
      "Statistics, per market: how many Tested published paper agents (rules that passed Zolva's 6 year backtest) are long, short or in cash, and what they did in the newest hour. Returns the agent count each market is based on and says when it is too few. Paper trading, not investment advice.",
    inputSchema: {
      market: z.string().max(17).optional().describe("Only this market, such as BTC or SOL-PERP"),
      venue: z.enum(["spot", "perps"]).optional().describe("Only spot or only perps markets"),
    },
  },
  get_signal: {
    title: "Vol Trend signal",
    description:
      "What Zolva's Vol Trend rule says now on the 6 Lighter perps of the Vol Trend Portfolio 2x agent (beta). Per market: entry (long, short or none: what an agent with no position would do this hour), held (what the paper twin holds), the newest price and the rule's own conditions. It comes from the same engine function and parameters as that agent. The state of a rule, not investment advice; between the long and short levels the rule keeps what it holds, so entry none is not the same as being out.",
    inputSchema: {
      market: z.string().max(17).optional().describe("Only this market, such as BTC-PERP or SOL-PERP"),
    },
  },
};

/**
 * Paid MCP tools, listed only for an API key with the premium scope. Each call is paid from the
 * account's paid credits at the prepaid price in lib/x402/catalog.ts.
 */
export const PAID_TOOLS = {
  get_signal_detail: {
    title: "Vol Trend signal, detail (paid)",
    description:
      "Paid, from your paid credits. The Vol Trend signal with everything the free get_signal leaves out: per market the rule's price levels (long above, short below), the paper twin's position (side, since, entry, move, size as a percent of equity), the size the rule opens from an empty account this hour and the 7 day funding filter; plus gross exposure, cash and proof page links for the paper and real money twins. The state of a rule, not investment advice.",
    inputSchema: {
      market: z.string().max(17).optional().describe("Only this market, such as BTC-PERP or SOL-PERP"),
    },
  },
  get_signal_portfolio: {
    title: "Vol Trend portfolio at your size (paid)",
    description:
      "Paid, from your paid credits. The Vol Trend paper twin's open positions scaled to a capital you give: side, notional, value, entry and move since entry per market, and the cash left. Hypothetical, not investment advice.",
    inputSchema: {
      capital: z.number().min(100).max(1_000_000).optional().describe("Capital in USD, 100 to 1,000,000 (default 10,000)"),
    },
  },
};

export type AgentSort = (typeof AGENT_SORTS)[number];

export function filterAgents(
  agents: PublicAgent[],
  options: { strategy?: string; market?: string; venue?: "spot" | "perps"; sortBy?: AgentSort; limit?: number },
): PublicAgent[] {
  const market = options.market?.toUpperCase();
  const sortBy = options.sortBy ?? "return";
  return agents
    .filter((agent) => !options.strategy || agent.strategy === options.strategy)
    .filter((agent) => !market || agent.markets.includes(market))
    .filter((agent) => !options.venue || agent.venue === options.venue)
    .sort((a, b) =>
      sortBy === "vs_holding" ? b.vsHoldingPts - a.vsHoldingPts : sortBy === "drawdown" ? a.maxDrawdownPct - b.maxDrawdownPct : b.returnPct - a.returnPct,
    )
    .slice(0, options.limit ?? 20);
}

export function filterByAssetClass<T extends { assetClass: string; venue?: string }>(markets: T[], assetClass?: string, venue?: string): T[] {
  return markets.filter((market) => (!assetClass || market.assetClass === assetClass) && (!venue || market.venue === venue));
}

/** The signal body with only the wanted market, matched like the other tools (not case sensitive); everything else stays. */
export function filterSignalMarkets<T extends { markets: { market: string }[] }>(body: T, market?: string): T {
  const wanted = market?.toUpperCase();
  return wanted ? { ...body, markets: body.markets.filter((row) => row.market === wanted) } : body;
}

export function filterTrades<T extends { market: string; agentId: string }>(trades: T[], options: { market?: string; agentId?: string; limit?: number }): T[] {
  const market = options.market?.toUpperCase();
  return trades
    .filter((trade) => !market || trade.market === market)
    .filter((trade) => !options.agentId || trade.agentId === options.agentId.toLowerCase())
    .slice(0, options.limit ?? 50);
}
