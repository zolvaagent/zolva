/**
 * Works out what an agent does in the hours since it last ran. Pure (no
 * database), so the hourly runner and the tests share it. The runner then
 * writes each planned hour atomically with the `apply_agent_hour` function.
 */
import { costRateFor, runHour, type AgentParams, type AgentState, type Decision, type Fill, type RunHourOptions, type DcaPlan, type PortfolioSettings, type Venue, type VolTargetSizing } from "../engine/engine.ts";
import type { StructureSetup } from "../engine/structure.ts";
import type { Rules } from "../engine/rules.ts";
import type { StrategyKey } from "../engine/strategies.ts";

const HOUR = 3600;
/** An agent that missed more hours than this only replays the most recent week. */
export const MAX_CATCH_UP_HOURS = 168;

export type AgentRow = {
  id: string;
  strategy: StrategyKey | "custom";
  params: {
    max_position_pct: number;
    stop_loss_pct: number;
    rules?: Rules;
    /** Close of each token at launch, for the buy and hold comparison. */
    start_prices: Record<string, number>;
    /** Missing on agents made before perps: the DEX. */
    venue?: Venue;
    /** Leveraged short size (bounce_short on perps only); missing means 1x. */
    leverage?: number;
    /** Volatility sizing (custom rules on perps only); missing means the fixed max position share. */
    sizing?: VolTargetSizing;
    /** DCA only: the buying schedule (see engine DcaPlan). */
    dca?: DcaPlan;
    /** Lab portfolio: equal sleeves at this account leverage (see engine AgentParams.portfolio). */
    portfolio?: PortfolioSettings;
    /** Lab structure setup (paper custom rules on perps): see engine AgentParams.structure. */
    structure?: StructureSetup;
  };
  token_addresses: string[];
  start_capital: number;
  cash: number;
  last_run_ts: string | null;
};

/** side is missing on rows read without it, which means long. */
export type PositionRow = {
  token_address: string;
  quantity: number;
  avg_entry_price: number;
  opened_at: string | null;
  side?: "long" | "short";
  /** Only a leveraged short has one (see engine Position.margin). */
  margin?: number | null;
  /** Only a Lab rules short has one: its stop's reference price (see engine Position.stopPrice). */
  stop_price?: number | null;
};

export type MarketSeries = {
  /** Start of the hour at index 0, unix seconds. */
  startTs: number;
  closes: Record<string, (number | null)[]>;
  /** Perps funding per token and hour (signed fraction, positive: longs pay), aligned with closes. */
  funding?: Record<string, (number | null)[]>;
  /** Perps open interest per token and hour (coins), aligned with closes, for the Lab oiChange gate. */
  openInterest?: Record<string, (number | null)[]>;
  /** Hourly highs and lows per token, aligned with closes, for structure agents (null before the loaded hours). */
  ranges?: Record<string, { high: (number | null)[]; low: (number | null)[] }>;
};

export type HourWrite = {
  ts: string;
  cash: number;
  equity: number;
  holdEquity: number;
  decisions: Decision[];
  positions: { token_address: string; quantity: number; avg_entry_price: number; opened_at: string | null; side: "long" | "short"; margin: number | null; stop_price: number | null }[];
  trades: { token_address: string; side: Fill["side"]; quantity: number; price: number; cost_usd: number; reason: Fill["reason"] }[];
};

export function agentParams(agent: AgentRow): AgentParams {
  return {
    strategy: agent.strategy,
    rules: agent.params.rules,
    maxPositionPct: Number(agent.params.max_position_pct),
    stopLossPct: Number(agent.params.stop_loss_pct),
    venue: agent.params.venue,
    ...(agent.params.leverage ? { leverage: Number(agent.params.leverage) } : {}),
    ...(agent.params.sizing
      ? { sizing: { kind: "volTarget" as const, targetPct: Number(agent.params.sizing.targetPct), hours: Number(agent.params.sizing.hours) } }
      : {}),
    ...(agent.params.portfolio
      ? {
          portfolio: {
            leverage: Number(agent.params.portfolio.leverage),
            ...(agent.params.portfolio.backtestDropPct !== undefined ? { backtestDropPct: Number(agent.params.portfolio.backtestDropPct) } : {}),
          },
        }
      : {}),
    ...(agent.params.structure
      ? {
          structure: {
            kind: "sweepChoch" as const,
            swingBars: Number(agent.params.structure.swingBars),
            setupHours: Number(agent.params.structure.setupHours),
            takeProfitR: Number(agent.params.structure.takeProfitR),
          },
        }
      : {}),
    ...(agent.params.dca
      ? { dca: { buys: Number(agent.params.dca.buys), everyHours: Number(agent.params.dca.everyHours), startTs: Number(agent.params.dca.startTs) } }
      : {}),
  };
}

/** The engine state from stored cash and position rows (the runner, and the live replay check of a stored start state). */
export function stateFromRows(cash: number | string, positions: PositionRow[]): AgentState {
  return {
    cash: Number(cash),
    positions: Object.fromEntries(
      positions.map((position) => [
        position.token_address,
        {
          quantity: Number(position.quantity),
          entryPrice: Number(position.avg_entry_price),
          openedAt: position.opened_at ? Date.parse(position.opened_at) / 1000 : undefined,
          ...(position.side === "short" ? { side: "short" as const } : {}),
          ...(position.margin != null ? { margin: Number(position.margin) } : {}),
          ...(position.stop_price != null ? { stopPrice: Number(position.stop_price) } : {}),
        },
      ]),
    ),
  };
}

/**
 * @param latestTs  start of the newest hour with prices (unix seconds)
 */
export function planAgentHours(
  agent: AgentRow,
  positions: PositionRow[],
  market: MarketSeries,
  latestTs: number,
  /** The AI co-pilot's vetoes for one hour (unix seconds), from the runner. */
  copilot?: { ts: number } & RunHourOptions,
): HourWrite[] {
  const lastRun = agent.last_run_ts ? Date.parse(agent.last_run_ts) / 1000 : null;
  let firstTs = lastRun === null ? latestTs : lastRun + HOUR;
  firstTs = Math.max(firstTs, latestTs - (MAX_CATCH_UP_HOURS - 1) * HOUR);
  if (firstTs > latestTs) return [];

  const series: Record<string, (number | null)[]> = {};
  const funding: Record<string, (number | null)[]> = {};
  const openInterest: Record<string, (number | null)[]> = {};
  for (const address of agent.token_addresses) {
    series[address] = market.closes[address] ?? [];
    funding[address] = market.funding?.[address] ?? [];
    openInterest[address] = market.openInterest?.[address] ?? [];
  }

  let state: AgentState = stateFromRows(agent.cash, positions);

  const params = agentParams(agent);
  const writes: HourWrite[] = [];
  for (let ts = firstTs; ts <= latestTs; ts += HOUR) {
    const index = (ts - market.startTs) / HOUR;
    if (index < 0) continue;
    const hour = runHour(state, params, series, index, ts, {
      funding,
      openInterest,
      ...(market.ranges ? { ranges: market.ranges } : {}),
      ...(copilot && copilot.ts === ts ? { veto: copilot.veto } : {}),
    });
    state = hour.state;
    writes.push({
      ts: new Date(ts * 1000).toISOString(),
      cash: state.cash,
      equity: hour.equity,
      holdEquity: holdEquity(agent, series, index),
      decisions: hour.decisions,
      positions: Object.entries(state.positions).map(([address, position]) => ({
        token_address: address,
        quantity: position.quantity,
        avg_entry_price: position.entryPrice,
        opened_at: position.openedAt === undefined ? null : new Date(position.openedAt * 1000).toISOString(),
        side: position.side ?? "long",
        margin: position.margin ?? null,
        stop_price: position.stopPrice ?? null,
      })),
      trades: hour.fills.map((fill) => ({
        token_address: fill.token,
        side: fill.side,
        quantity: fill.quantity,
        price: fill.price,
        cost_usd: fill.costUsd,
        reason: fill.reason,
      })),
    });
  }
  return writes;
}

/**
 * A live agent's value at an hour from what it really holds: cash plus each position at
 * that hour's close (its entry price when the close is missing). Planned trades do not
 * count until they fill, so a failed order never moves the recorded value. Live agents
 * never short (agents_live_no_shorts), so every position here is long.
 */
export function liveEquity(cash: number, positions: PositionRow[], series: Record<string, (number | null)[]>, index: number): number {
  let equity = Number(cash);
  for (const position of positions) {
    const close = series[position.token_address]?.[index];
    equity += Number(position.quantity) * (close ?? Number(position.avg_entry_price));
  }
  return equity;
}

/** Equal-weight buy and hold of the agent's tokens since launch, paying the cost once. */
export function holdEquity(agent: AgentRow, series: Record<string, (number | null)[]>, index: number): number {
  const share = Number(agent.start_capital) / agent.token_addresses.length;
  const cost = costRateFor(agent.params.venue);
  let equity = 0;
  for (const address of agent.token_addresses) {
    const start = agent.params.start_prices?.[address];
    const now = series[address]?.[index];
    equity += start && now ? share * (1 - cost) * (now / start) : share;
  }
  return equity;
}
