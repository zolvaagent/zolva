import "server-only";

import { copyBlock, copyParamsBlock, dcaPlanError, maxMarketsFor, STUDIO_MAX_MARKETS, STUDIO_STRATEGIES, strategyNeedsPerps } from "@/lib/agents/copy";

export { copyBlock, STUDIO_MAX_MARKETS, STUDIO_STRATEGIES };

import type { SupabaseClient } from "@supabase/supabase-js";
import { cache } from "react";

import { isHouseOwner, isLabOwner, LAB_AGENTS } from "@/lib/agents/house";
import { openPnlAt } from "@/lib/agents/pnl-split";
import { periodsOf, type AgentPeriod, type PeriodRow, type PeriodStats } from "@/lib/agents/periods";
import { SETTINGS_VERSION_COLUMNS, type SettingsVersionRow } from "@/lib/agents/settings-versions";
import { attachDecisions, latestDecisionHours, loadsTradeHours, LOG_TRADE_HOURS, TRADED_RUN_FILTER, type DecisionScope } from "@/lib/agents/run-decisions";
import { isTested, type TestedInput } from "@/lib/agents/tested";
import type { AgentRow } from "@/lib/agents/plan";
import type { Decision, VolTargetSizing } from "@/lib/engine/engine";
import { isPerpSymbol } from "@/lib/format";
import { db as serviceClient } from "@/lib/supabase";

export type TokenRef = { address: string; symbol: string };

export type AgentSummary = {
  id: string;
  owner: string;
  isHouse: boolean;
  name: string;
  strategy: string;
  status: "active" | "paused";
  tokens: TokenRef[];
  startCapital: number;
  equity: number;
  holdEquity: number;
  returnPct: number;
  /** Return minus buy and hold return, in percentage points. */
  edge: number;
  maxDrawdownPct: number;
  trades: number;
  /** Hours the agent has been run. */
  runs: number;
  createdAt: number;
  lastTs: number | null;
  /** On the leaderboard and other public lists. House agents always are. */
  published: boolean;
  /** spot: tokens on the DEX; perps: Lighter perps (paper only). */
  venue: AgentVenue;
  /** Opens short positions (Spike fade). */
  shorts: boolean;
  /** Trades real money from a wallet on Robinhood Chain (mode live). */
  live: boolean;
  /**
   * Leaderboard timeframes (listAgents with periods only): the return, edge over holding and worst drop over the
   * agent's last 24 hours, 7 days and 30 days. null when the agent is younger than the period.
   */
  periods?: Record<AgentPeriod, PeriodStats | null>;
  /** Leaderboard only: the agent exactly matches a rule that passed Research's 6 year test (lib/agents/tested.ts). */
  tested?: boolean;
  /**
   * listAgents with openPnl: unrealised P&L of the open positions at the close of the last run, in
   * dollars (lib/agents/pnl-split.ts); 0 when flat, null when a close is missing, unset before a first run.
   */
  openPnl?: number | null;
};

export { AGENT_PERIODS, type AgentPeriod, type PeriodStats } from "@/lib/agents/periods";

export type AgentVenue = "spot" | "perps";

let symbolCache: Map<string, string> | null = null;

export async function tokenSymbols(db: SupabaseClient): Promise<Map<string, string>> {
  if (symbolCache) return symbolCache;
  const { data, error } = await db.from("tokens").select("address, symbol");
  if (error) throw new Error(`Loading tokens failed: ${error.message}`);
  symbolCache = new Map(data.map((token) => [token.address, token.symbol]));
  return symbolCache;
}

type StatsRow = {
  id: string;
  owner: string;
  name: string;
  strategy: string;
  status: "active" | "paused";
  token_addresses: string[];
  start_capital: number;
  equity: number;
  hold_equity: number;
  runs: number;
  max_drawdown: number;
  trades: number;
  created_at: string;
  last_ts: string | null;
  published_at: string | null;
  mode: "paper" | "live";
};

/**
 * Custom rules that also short exist only for Zolva Lab agents (parseRules never accepts them from
 * users, and the database allows them on perps only), so the names in house.ts are the full list.
 * The stats rows carry no params, hence the lookup by owner and name.
 */
const LAB_SHORT_NAMES = new Set(LAB_AGENTS.filter((agent) => agent.rules?.shortEntry?.conditions.length).map((agent) => agent.name));

async function toSummaries(db: SupabaseClient, rows: StatsRow[]): Promise<AgentSummary[]> {
  const symbols = await tokenSymbols(db);
  return rows.map((row) => {
    const start = Number(row.start_capital);
    const returnPct = (Number(row.equity) / start - 1) * 100;
    const holdPct = (Number(row.hold_equity) / start - 1) * 100;
    const tokens = row.token_addresses.map((address) => ({ address, symbol: symbols.get(address) ?? "?" }));
    return {
      id: row.id,
      owner: row.owner,
      isHouse: isHouseOwner(row.owner),
      name: row.name,
      strategy: row.strategy,
      status: row.status,
      tokens,
      startCapital: start,
      equity: Number(row.equity),
      holdEquity: Number(row.hold_equity),
      returnPct,
      edge: returnPct - holdPct,
      maxDrawdownPct: Number(row.max_drawdown) * 100,
      trades: Number(row.trades),
      runs: Number(row.runs),
      createdAt: Date.parse(row.created_at) / 1000,
      lastTs: row.last_ts ? Date.parse(row.last_ts) / 1000 : null,
      published: row.published_at !== null,
      // An agent trades one venue only (agents_venue_guard), so one perp means a perps agent.
      venue: tokens.some((token) => isPerpSymbol(token.symbol)) ? "perps" : "spot",
      shorts: row.strategy === "spike_fade" || row.strategy === "dip_fade" || row.strategy === "bounce_short" || (isHouseOwner(row.owner) && LAB_SHORT_NAMES.has(row.name)),
      live: row.mode === "live",
    };
  });
}

const STATS_COLUMNS = "id, owner, name, strategy, status, token_addresses, start_capital, equity, hold_equity, runs, max_drawdown, trades, created_at, last_ts, published_at, mode";

/** Every published paper agent (active and paused), newest first. Private agents only show to their owner. */
export async function listAgents(db: SupabaseClient, options: { periods?: boolean; openPnl?: boolean } = {}): Promise<AgentSummary[]> {
  const { data, error } = await db
    .from("agent_stats")
    .select(STATS_COLUMNS)
    .eq("mode", "paper")
    .not("published_at", "is", null)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Loading agents failed: ${error.message}`);
  const rows = data as StatsRow[];
  const [listed, periods, params] = await Promise.all([
    toSummaries(db, rows),
    options.periods ? periodStats(db) : null,
    options.periods ? db.from("agents").select("id, params").in("id", rows.map((row) => row.id)) : null,
  ]);
  const summaries = options.openPnl ? await withOpenPnl(db, listed) : listed;
  if (!periods) return summaries;
  const paramsOf = new Map(((params?.data ?? []) as { id: string; params: TestedInput["params"] }[]).map((row) => [row.id, row.params]));
  return summaries.map((summary) => ({
    ...summary,
    periods: periodsOf(summary, periods.get(summary.id)),
    tested: isTested({ strategy: summary.strategy, venue: summary.venue, symbols: summary.tokens.map((token) => token.symbol), params: paramsOf.get(summary.id) ?? {} }),
  }));
}


/**
 * Open P&L of every agent that has run, in dollars: its positions valued at the close of its own last
 * run (lib/agents/pnl-split.ts), so Total - open = Realised lines up with the value on the same hour.
 * 0 for a flat agent, null when a close is missing. Extra: the leaderboard works without it.
 */
async function withOpenPnl(db: SupabaseClient, agents: AgentSummary[]): Promise<AgentSummary[]> {
  const ran = agents.filter((agent) => agent.lastTs !== null);
  if (!ran.length) return agents;
  const positions = await db.from("positions").select("agent_id, token_address, quantity, avg_entry_price, side, margin").in("agent_id", ran.map((agent) => agent.id));
  if (positions.error) {
    console.error(`Loading open P&L failed: ${positions.error.message}`);
    return agents;
  }
  type Row = { agent_id: string; token_address: string; quantity: number; avg_entry_price: number; side: string; margin: number | null };
  const rows = positions.data as Row[];
  const lastTs = new Map(ran.map((agent) => [agent.id, agent.lastTs!]));
  const closes = new Map<string, number>();
  if (rows.length) {
    const hours = [...new Set(rows.map((row) => lastTs.get(row.agent_id)).filter((ts): ts is number => ts !== undefined))];
    const tokens = [...new Set(rows.map((row) => row.token_address))];
    // At most tokens x distinct last-run hours rows: a handful of hours, since agents run together.
    const candles = await db.from("candles").select("token_address, ts, close").in("token_address", tokens).in("ts", hours.map((ts) => new Date(ts * 1000).toISOString())).limit(5000);
    if (candles.error) {
      console.error(`Loading closes for open P&L failed: ${candles.error.message}`);
      return agents;
    }
    for (const candle of candles.data as { token_address: string; ts: string; close: number }[]) closes.set(`${candle.token_address}@${Date.parse(candle.ts) / 1000}`, Number(candle.close));
  }
  const held = new Map<string, Parameters<typeof openPnlAt>[0]>();
  for (const row of rows) {
    const ts = lastTs.get(row.agent_id);
    if (ts === undefined) continue;
    const list = held.get(row.agent_id) ?? [];
    list.push({
      side: row.side === "short" ? "short" : "long",
      quantity: Number(row.quantity),
      entryPrice: Number(row.avg_entry_price),
      margin: row.margin === null ? null : Number(row.margin),
      price: closes.get(`${row.token_address}@${ts}`) ?? null,
    });
    held.set(row.agent_id, list);
  }
  return agents.map((agent) => (lastTs.has(agent.id) ? { ...agent, openPnl: openPnlAt(held.get(agent.id) ?? []) } : agent));
}

/** Every published paper agent's starting values per timeframe (agent_period_stats), by agent id. */
async function periodStats(db: SupabaseClient): Promise<Map<string, PeriodRow[]>> {
  const { data, error } = await db.rpc("agent_period_stats");
  // Timeframes are extra: the leaderboard still works on since-launch numbers without them.
  if (error) {
    console.error(`Loading timeframes failed: ${error.message}`);
    return new Map();
  }
  const out = new Map<string, PeriodRow[]>();
  for (const row of (data ?? []) as PeriodRow[]) out.set(row.agent_id, [...(out.get(row.agent_id) ?? []), row]);
  return out;
}


export async function listAgentsByOwner(db: SupabaseClient, owner: string): Promise<AgentSummary[]> {
  const { data, error } = await db.from("agent_stats").select(STATS_COLUMNS).eq("owner", owner).order("created_at", { ascending: false });
  if (error) throw new Error(`Loading your agents failed: ${error.message}`);
  return toSummaries(db, data as StatsRow[]);
}

/** `decisions` is empty for hours outside the detail's decision scope (lib/agents/run-decisions.ts). */
export type RunPoint = { ts: number; equity: number; holdEquity: number; cash: number; decisions: Decision[] };

/** Equity curves (last `hours` runs) for several agents, oldest first. */
export async function equityCurves(db: SupabaseClient, agentIds: string[], hours = 168): Promise<Map<string, number[]>> {
  const curves = new Map<string, number[]>();
  if (!agentIds.length) return curves;
  const since = new Date(Date.now() - hours * 3600 * 1000).toISOString();
  // Supabase returns at most 1,000 rows per call, so ask for a few agents at a time (one row per hour
  // each) and run those calls side by side; one call for every agent cut most curves short.
  const perCall = Math.max(1, Math.floor(1000 / (hours + 1)));
  const chunks: string[][] = [];
  for (let i = 0; i < agentIds.length; i += perCall) chunks.push(agentIds.slice(i, i + perCall));
  const results = await Promise.all(chunks.map((ids) => db.from("agent_runs").select("agent_id, ts, equity").in("agent_id", ids).gte("ts", since).order("ts").limit(1000)));
  const failed = results.find((result) => result.error);
  if (failed?.error) throw new Error(`Loading equity failed: ${failed.error.message}`);
  for (const row of results.flatMap((result) => result.data ?? [])) {
    const list = curves.get(row.agent_id) ?? [];
    list.push(Number(row.equity));
    curves.set(row.agent_id, list);
  }
  return curves;
}

export type DecisionEvent = Decision & { ts: number; agentId: string; agentName: string; symbol: string };

/** The latest buys and sells across published paper agents, newest first. */
export async function recentTrades(db: SupabaseClient, limit = 14): Promise<DecisionEvent[]> {
  const [{ data, error }, symbols] = await Promise.all([
    db
      .from("trades")
      .select("agent_id, ts, token_address, side, reason, price, agents!inner(name, published_at, mode)")
      .not("agents.published_at", "is", null)
      // A published live agent has its own page, but real trades stay out of the paper feed.
      .eq("agents.mode", "paper")
      .order("ts", { ascending: false })
      .limit(limit),
    tokenSymbols(db),
  ]);
  if (error) throw new Error(`Loading trades failed: ${error.message}`);
  const runs = await db
    .from("agent_runs")
    .select("agent_id, ts, decisions")
    .in(
      "agent_id",
      [...new Set(data.map((row) => row.agent_id))],
    )
    .in(
      "ts",
      [...new Set(data.map((row) => row.ts))],
    );
  const reasoning = new Map<string, string>();
  for (const run of runs.data ?? []) {
    for (const decision of run.decisions as Decision[]) reasoning.set(`${run.agent_id}|${run.ts}|${decision.token}`, decision.reasoning);
  }
  return data.map((row) => ({
    token: row.token_address,
    symbol: symbols.get(row.token_address) ?? "?",
    action: row.side as "buy" | "sell" | "short" | "cover",
    reasoning: reasoning.get(`${row.agent_id}|${row.ts}|${row.token_address}`) ?? ({ buy: "Bought.", sell: "Sold.", short: "Shorted.", cover: "Covered." } as Record<string, string>)[row.side] ?? "Traded.",
    ts: Date.parse(row.ts) / 1000,
    agentId: row.agent_id,
    agentName: (row.agents as unknown as { name: string } | null)?.name ?? "Agent",
  }));
}

export type AgentDetail = {
  agent: AgentRow & {
    owner: string;
    name: string;
    status: "active" | "paused";
    created_at: string;
    ai_model: string | null;
    published_at: string | null;
    /** First time the agent was published; never cleared, so its page stays public after an unpublish. */
    first_published_at: string | null;
    ai_limit_micro: number | null;
    ai_limit_expires_at: string | null;
    /** paper = virtual money; live = real swaps from trading_wallet. */
    mode: "paper" | "live";
    trading_wallet: string | null;
    /** Prompt mode only: the creator's own words the rules were written from (and the co-pilot reads). */
    strategy_prompt: string | null;
    /** Palisec smart account the owner named (checksummed), or null. lib/agents/palisec.ts */
    palisec_account: string | null;
    /** Rules fingerprint recorded for this agent, and when (lib/agents/fingerprint.ts). */
    rules_hash?: string | null;
    rules_hash_at?: string | null;
    /** The Robinhood Chain transaction that recorded rules_hash, and its block time (lib/agents/anchor.ts). */
    rules_anchor_tx?: string | null;
    rules_anchor_at?: string | null;
  };
  /** What the AI co-pilot has spent on this agent so far, USD. */
  aiSpentUsd: number;
  /** The AI limit end date has passed (computed on the server, at request time). */
  aiLimitExpired: boolean;
  summary: AgentSummary;
  /** Changes to its trading settings, oldest first (lib/agents/settings-versions.ts); empty when it never changed. */
  settingsVersions: SettingsVersionRow[];
  runs: RunPoint[];
  /** Live trades carry the swap's transaction hash. */
  /** short opens a short and cover closes it (spike fade, paper only). */
  trades: { ts: number; token: string; symbol: string; side: "buy" | "sell" | "short" | "cover"; quantity: number; price: number; costUsd: number; reason: string; txHash: string | null }[];
  /** Live agents only: the latest on-chain orders, including ones that did not fill. */
  orders: { decidedTs: number; symbol: string; side: "buy" | "sell"; status: string; txHash: string | null; error: string | null }[];
  /** margin is set only for a leveraged short: the cash it locked after the opening cost. */
  positions: { token: string; symbol: string; quantity: number; entryPrice: number; openedAt: number | null; side: "long" | "short"; margin: number | null }[];
};

/**
 * getAgentDetail once per request: a page's generateMetadata and the page itself share one load
 * (React cache, keyed by id and scope; db() makes a new client per call, so it cannot be the key).
 */
export const loadAgentDetail = cache((id: string, decisionScope: "log" | "none") => getAgentDetail(serviceClient(), id, decisionScope));

/**
 * Everything the agent page needs; null if the agent does not exist. Runs carry their equity for the last
 * 720 hours, but decisions only for the hours `decisionScope` names (lib/agents/run-decisions.ts); every
 * other run has an empty decisions list. Measure the bytes before widening it (database egress).
 */
export async function getAgentDetail(db: SupabaseClient, id: string, decisionScope: DecisionScope = "log"): Promise<AgentDetail | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const { data: agent, error } = await db
    .from("agents")
    .select("id, owner, name, strategy, params, token_addresses, start_capital, cash, last_run_ts, status, created_at, ai_model, published_at, first_published_at, ai_limit_micro, ai_limit_expires_at, mode, trading_wallet, strategy_prompt, palisec_account, rules_hash, rules_hash_at, rules_anchor_tx, rules_anchor_at")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Loading the agent failed: ${error.message}`);
  if (!agent) return null;

  const latestHours = latestDecisionHours(decisionScope);
  const noRows = Promise.resolve({ data: [] as { ts: string; decisions: Decision[] | null }[], error: null });
  const [stats, runs, latestDecisions, tradeDecisions, trades, positions, symbols, usage, orders, versions] = await Promise.all([
    db.from("agent_stats").select(STATS_COLUMNS).eq("id", id).single(),
    db.from("agent_runs").select("ts, equity, hold_equity, cash").eq("agent_id", id).order("ts", { ascending: false }).limit(720),
    latestHours > 0 ? db.from("agent_runs").select("ts, decisions").eq("agent_id", id).order("ts", { ascending: false }).limit(latestHours) : noRows,
    // The decision log lists the newest hours with a trade by default, which can be weeks old.
    loadsTradeHours(decisionScope) ? db.from("agent_runs").select("ts, decisions").eq("agent_id", id).or(TRADED_RUN_FILTER).order("ts", { ascending: false }).limit(LOG_TRADE_HOURS) : noRows,
    db.from("trades").select("ts, token_address, side, quantity, price, cost_usd, reason, executions(tx_hash)").eq("agent_id", id).order("ts", { ascending: false }).limit(50),
    db.from("positions").select("token_address, quantity, avg_entry_price, opened_at, side, margin").eq("agent_id", id),
    tokenSymbols(db),
    db.from("ai_usage").select("cost_micro").eq("agent_id", id),
    db.from("executions").select("decided_ts, token_address, side, status, tx_hash, error").eq("agent_id", id).order("created_at", { ascending: false }).limit(20),
    // Primary key lookup; no rows for an agent whose settings never changed.
    db.from("agent_settings_versions").select(SETTINGS_VERSION_COLUMNS).eq("agent_id", id).order("version"),
  ]);
  for (const result of [stats, runs, latestDecisions, tradeDecisions, trades, positions, usage, orders, versions]) if (result.error) throw new Error(result.error.message);

  const decisionRows = [...(latestDecisions.data ?? []), ...(tradeDecisions.data ?? [])].map((row) => ({ ts: Date.parse(row.ts) / 1000, decisions: row.decisions as Decision[] | null }));
  const [listed] = await toSummaries(db, [stats.data as StatsRow]);
  // Tested or Experiment, as on the Leaderboard, for the badges on the agent and proof pages.
  const summary = { ...listed, tested: isTested({ strategy: listed.strategy, venue: listed.venue, symbols: listed.tokens.map((token) => token.symbol), params: agent.params as TestedInput["params"] }) };
  return {
    agent: agent as AgentDetail["agent"],
    summary,
    settingsVersions: (versions.data ?? []) as SettingsVersionRow[],
    aiSpentUsd: (usage.data ?? []).reduce((sum, row) => sum + Number(row.cost_micro), 0) / 1_000_000,
    aiLimitExpired: agent.ai_limit_expires_at !== null && Date.parse(agent.ai_limit_expires_at) <= Date.now(),
    runs: attachDecisions(
      (runs.data ?? []).map((run) => ({ ts: Date.parse(run.ts) / 1000, equity: Number(run.equity), holdEquity: Number(run.hold_equity ?? run.equity), cash: Number(run.cash) })).reverse(),
      decisionRows,
    ),
    trades: (trades.data ?? []).map((trade) => ({
      ts: Date.parse(trade.ts) / 1000,
      token: trade.token_address,
      symbol: symbols.get(trade.token_address) ?? "?",
      side: trade.side as "buy" | "sell" | "short" | "cover",
      quantity: Number(trade.quantity),
      price: Number(trade.price),
      costUsd: Number(trade.cost_usd),
      reason: trade.reason,
      txHash: (trade.executions as unknown as { tx_hash: string | null } | null)?.tx_hash ?? null,
    })),
    orders: (orders.data ?? []).map((order) => ({
      decidedTs: Date.parse(order.decided_ts) / 1000,
      symbol: symbols.get(order.token_address) ?? "?",
      side: order.side as "buy" | "sell",
      status: order.status,
      txHash: order.tx_hash,
      error: order.error,
    })),
    positions: (positions.data ?? []).map((position) => ({
      token: position.token_address,
      symbol: symbols.get(position.token_address) ?? "?",
      quantity: Number(position.quantity),
      entryPrice: Number(position.avg_entry_price),
      openedAt: position.opened_at ? Date.parse(position.opened_at) / 1000 : null,
      side: position.side === "short" ? ("short" as const) : ("long" as const),
      margin: position.margin == null ? null : Number(position.margin),
    })),
  };
}


export type AgentCard = {
  summary: AgentSummary;
  /** What the agent holds right now. */
  holdings: { symbol: string; side: "long" | "short" }[];
  /** One decision from the latest hour: a trade when there was one, otherwise a hold. */
  latest: { ts: number; symbol: string; action: Decision["action"]; reasoning: string } | null;
  lastTrade: { ts: number; symbol: string; side: "buy" | "sell" | "short" | "cover" } | null;
  /** Equity over the last 7 days, oldest first. */
  curve: number[];
  /** The Studio can rebuild this agent from its settings ("Copy to Studio"). */
  copyable: boolean;
  /**
   * Section on /agents: "tested" matches a rule that passed Research's 6 year test (wins over the rest),
   * "lab" is a Zolva Lab research agent (owner in LAB_WALLETS), "community" is everyone else, Zolva's
   * house agents included.
   */
  group: AgentGroup;
};

export type AgentGroup = "tested" | "community" | "lab";

export function agentGroup(agent: Pick<AgentSummary, "tested" | "owner">): AgentGroup {
  if (agent.tested) return "tested";
  return isLabOwner(agent.owner) ? "lab" : "community";
}


/** Every active published paper agent with what it holds and its latest reasoning, for /agents. */
export async function listAgentCards(db: SupabaseClient): Promise<AgentCard[]> {
  // With timeframes, the Tested match and open P&L, like the Leaderboard.
  const agents = (await listAgents(db, { periods: true, openPnl: true })).filter((agent) => agent.status === "active");
  if (!agents.length) return [];
  const ids = agents.map((agent) => agent.id);
  const lastHours = [...new Set(agents.flatMap((agent) => (agent.lastTs === null ? [] : [new Date(agent.lastTs * 1000).toISOString()])))];
  const tradesSince = new Date(Date.now() - 30 * 86400 * 1000).toISOString();

  const [runs, positions, trades, tokens, curves, params] = await Promise.all([
    lastHours.length ? db.from("agent_runs").select("agent_id, ts, decisions").in("agent_id", ids).in("ts", lastHours) : Promise.resolve({ data: [], error: null }),
    db.from("positions").select("agent_id, token_address, side").in("agent_id", ids),
    db.from("trades").select("agent_id, ts, token_address, side").in("agent_id", ids).gte("ts", tradesSince).order("ts", { ascending: false }).limit(1000),
    db.from("tokens").select("address, symbol"),
    equityCurves(db, ids),
    // For "Copy to Studio": settings the Studio can't set (volatility sizing, Lab data) block the copy.
    db.from("agents").select("id, params").in("id", ids),
  ]);
  for (const result of [runs, positions, trades, tokens, params]) if (result.error) throw new Error(`Loading agent cards failed: ${result.error.message}`);
  const paramsOf = new Map((params.data ?? []).map((row) => [row.id as string, (row.params ?? {}) as { sizing?: unknown; leverage?: unknown; rules?: unknown; venue?: unknown }]));

  const symbolOf = new Map((tokens.data ?? []).map((token) => [token.address as string, token.symbol as string]));

  const latestRun = new Map<string, { ts: number; decisions: Decision[] }>();
  for (const run of runs.data ?? []) {
    const ts = Date.parse(run.ts) / 1000;
    const agent = agents.find((item) => item.id === run.agent_id);
    // Several agents share the same last hour, so keep only each agent's own.
    if (agent?.lastTs === ts) latestRun.set(run.agent_id, { ts, decisions: run.decisions as Decision[] });
  }

  const holdingsOf = new Map<string, AgentCard["holdings"]>();
  for (const position of positions.data ?? []) {
    const list = holdingsOf.get(position.agent_id) ?? [];
    list.push({ symbol: symbolOf.get(position.token_address) ?? "?", side: position.side === "short" ? "short" : "long" });
    holdingsOf.set(position.agent_id, list);
  }

  const lastTradeOf = new Map<string, NonNullable<AgentCard["lastTrade"]>>();
  for (const trade of trades.data ?? []) {
    if (lastTradeOf.has(trade.agent_id)) continue;
    lastTradeOf.set(trade.agent_id, { ts: Date.parse(trade.ts) / 1000, symbol: symbolOf.get(trade.token_address) ?? "?", side: trade.side });
  }

  return agents.map((summary) => {
    const run = latestRun.get(summary.id);
    const decision = run && (run.decisions.find((item) => item.action !== "hold") ?? run.decisions[0]);
    return {
      summary,
      holdings: holdingsOf.get(summary.id) ?? [],
      latest: run && decision ? { ts: run.ts, symbol: symbolOf.get(decision.token) ?? "?", action: decision.action, reasoning: decision.reasoning } : null,
      lastTrade: lastTradeOf.get(summary.id) ?? null,
      curve: curves.get(summary.id) ?? [],
      copyable: copyBlock(summary, paramsOf.get(summary.id) ?? {}) === null,
      group: agentGroup(summary),
    };
  });
}

/** A published agent's settings for the Studio's "Copy to Studio"; null if it cannot be copied. */
export async function getAgentTemplate(
  db: SupabaseClient,
  id: string,
): Promise<{
  name: string;
  strategy: (typeof STUDIO_STRATEGIES)[number];
  venue: AgentVenue;
  rules: unknown;
  symbols: string[];
  maxPositionPct: number;
  stopLossPct: number;
  dca: { buys: number; everyHours: number } | null;
  sizing: VolTargetSizing | null;
  leverage: number | null;
} | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const { data: agent, error } = await db.from("agents").select("name, strategy, params, token_addresses, published_at, mode").eq("id", id).maybeSingle();
  if (error) throw new Error(`Loading the agent failed: ${error.message}`);
  // Private and live agents are never copied.
  if (!agent || agent.published_at === null || agent.mode !== "paper") return null;
  const venue: AgentVenue = agent.params?.venue === "perps" ? "perps" : "spot";
  if (!(STUDIO_STRATEGIES as readonly string[]).includes(agent.strategy) || agent.token_addresses.length > maxMarketsFor(agent.strategy)) return null;
  if (strategyNeedsPerps(agent.strategy) && venue !== "perps") return null;
  // Sizing or leverage outside the Studio's choices, and Lab data, have no Studio control: a copy would trade differently.
  if (copyParamsBlock({ ...(agent.params ?? {}), venue })) return null;
  // DCA: the same plan (buys and gap); the new agent's first buy is its own first hour.
  const plan = agent.params?.dca as { buys?: unknown; everyHours?: unknown } | undefined;
  const dca = plan && dcaPlanError(Number(plan.buys), Number(plan.everyHours)) === null ? { buys: Number(plan.buys), everyHours: Number(plan.everyHours) } : null;
  if (agent.strategy === "dca" && !dca) return null;
  const symbols = await tokenSymbols(db);
  return {
    name: agent.name,
    strategy: agent.strategy,
    venue,
    rules: agent.params.rules ?? null,
    symbols: (agent.token_addresses as string[]).map((address) => symbols.get(address)).filter((symbol): symbol is string => Boolean(symbol)),
    maxPositionPct: Number(agent.params.max_position_pct),
    stopLossPct: Number(agent.params.stop_loss_pct),
    dca,
    sizing: agent.strategy === "custom" && agent.params.sizing ? (agent.params.sizing as VolTargetSizing) : null,
    leverage: agent.strategy === "custom" && agent.params.leverage ? Number(agent.params.leverage) : null,
  };
}
