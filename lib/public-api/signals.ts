/**
 * GET /api/public/v1/signals/vol-trend: the state of the Vol Trend rule on the 6 Lighter perps of the
 * Vol Trend Portfolio 2x agent. Free and read-only (beta). Not a recommendation: it reports what that
 * rule says, and what the paper twin holds.
 *
 * The rule is never rewritten here: every answer comes from runHour with the agent's own parameters
 * (lib/engine/engine.ts), so the signal and the agent can never disagree about the rule.
 *
 * The rule has hysteresis (long above the average plus 3%, out only below the average), so one label per
 * market would be wrong in the band between the two. Two facts are reported instead:
 *   entry: what an agent with no position would do this hour (runHour on an empty state);
 *   held:  what the paper twin actually holds.
 *
 * Pure, so it is unit tested. Relative imports with .ts so scripts can import it too.
 */
import { equityAt, longValue, runHour, shortValue, type AgentParams, type AgentState, type Decision, type HourResult } from "../engine/engine.ts";
import type { RuleGroup } from "../engine/rules.ts";
import type { RuleCheck } from "../engine/strategies.ts";

/** The paper twin of Vol Trend Portfolio 2x: the one place the signal's rules and markets come from. */
export const SIGNAL_SOURCE_AGENT_ID = "5ae87c74-4d8e-4f6d-86ab-25bdde995dea";

export type SignalMarketInput = {
  address: string;
  symbol: string;
  closes: (number | null)[];
  funding?: (number | null)[];
};

export type SignalInput = {
  params: AgentParams;
  /** The agent's markets, in the agent's order. */
  markets: SignalMarketInput[];
  /** Hours of data; the signal is for the newest hour, index hours - 1. */
  hours: number;
  /** Start of the first hour, unix seconds. */
  startTs: number;
  /** What the paper twin holds, by market address. */
  held: Record<string, "long" | "short">;
};

export type MarketSignal = {
  market: string;
  /** What an agent with no position would do this hour. none = nothing, including inside the band. */
  entry: "long" | "short" | "none";
  /** What the paper twin holds now. */
  held: "long" | "short" | "cash";
  /** The newest hourly close; null when the market has no price yet. */
  price: number | null;
  /** Conditions of the long entry, left = value now, right = what it must pass. Empty when not checked. */
  longChecks: RuleCheck[];
  /** Conditions of the short entry (price below the average minus 3%, funding filter). */
  shortChecks: RuleCheck[];
  /** The rule's own words for this hour. */
  reasoning: string;
};

export type VolTrendSignals = {
  /** Start of the hour the signal is for, ISO. */
  asOf: string;
  markets: MarketSignal[];
};

/** Empty state big enough that cash never blocks a signal: only the rule decides. */
const FLAT: AgentState = { cash: 1_000_000, positions: {} };

const entryOf = (action: Decision["action"]): MarketSignal["entry"] => (action === "buy" ? "long" : action === "short" ? "short" : "none");

export function volTrendSignals(input: SignalInput): VolTrendSignals {
  return evaluate(input).signals;
}

/** runHour on an empty state for the newest hour, and the signal rows built from its decisions. */
function evaluate(input: SignalInput): { signals: VolTrendSignals; hour: HourResult } {
  const index = input.hours - 1;
  const series: Record<string, (number | null)[]> = {};
  const funding: Record<string, (number | null)[]> = {};
  for (const market of input.markets) {
    series[market.address] = market.closes;
    funding[market.address] = market.funding ?? [];
  }
  const hourTime = input.startTs + index * 3600;
  const hour = runHour(FLAT, input.params, series, index, hourTime, { funding });
  const decisions = new Map(hour.decisions.map((decision) => [decision.token, decision]));

  const signals: VolTrendSignals = {
    asOf: new Date(hourTime * 1000).toISOString(),
    markets: input.markets.map((market) => {
      const decision = decisions.get(market.address);
      return {
        market: market.symbol,
        entry: decision ? entryOf(decision.action) : "none",
        held: input.held[market.address] ?? "cash",
        price: market.closes[index] ?? null,
        longChecks: decision?.checks ?? [],
        shortChecks: decision?.shortChecks ?? [],
        reasoning: decision?.reasoning ?? "No price for this market yet.",
      };
    }),
  };
  return { signals, hour };
}

// ---------------------------------------------------------------------------
// Paid detail (GET /api/x402/v1/signals/vol-trend) and portfolio (.../portfolio)
// ---------------------------------------------------------------------------

export type SignalPosition = {
  side: "long" | "short";
  /** When the paper twin opened it, ISO; null when not stored. */
  since: string | null;
  entryPrice: number;
  /** Price move since entry in the position's favour, percent, before costs and funding. */
  movePct: number;
  /** Notional (quantity x price) as a percent of the twin's equity. With leverage the total can pass 100. */
  exposurePct: number;
  /** What the position is worth (a margined one: its margin plus gain) as a percent of the twin's equity. */
  valuePct: number;
};

export type MarketDetail = MarketSignal & {
  address: string;
  /** The rule's price levels this hour, read from its own checks: long above, short below. */
  levels: { longAbove: number | null; shortBelow: number | null };
  /** The paper twin's open position in this market, or null in cash. */
  position: SignalPosition | null;
  /** What the rule would open this hour from an empty account (runHour's own fill; margin after the opening cost), or null when it opens nothing. */
  entrySize: { exposurePct: number; marginPct: number } | null;
  /** The short entry's 7 day funding filter: the rate (percent a year) and whether it lets a short open. */
  funding: { annualPct: number; shortsAllowed: boolean } | null;
};

export type VolTrendDetail = {
  asOf: string;
  /** The twin's leverage: exposure per unit of equity at full size. */
  leverage: number;
  /** Sum of the open positions' exposure, percent of equity. */
  grossExposurePct: number;
  /** Equity not held in positions, percent. */
  cashPct: number;
  markets: MarketDetail[];
};

const round = (value: number, digits: number) => Number(value.toFixed(digits));

/**
 * The check of the first condition in `group` whose left side is `kind`: conditions and checks share their order,
 * so a level is read from the rule's own check, never recomputed here.
 */
function checkOf(group: RuleGroup | undefined, checks: RuleCheck[], kind: string): RuleCheck | undefined {
  const at = group?.conditions.findIndex((condition) => condition.left.kind === kind) ?? -1;
  return at >= 0 ? checks[at] : undefined;
}

/**
 * The signal plus what a caller needs to act on it: the rule's levels, the paper twin's position (from its stored
 * state), the size runHour opens from an empty account, and the funding filter. No size is computed here:
 * entrySize is runHour's own fill, position sizes are the twin's recorded quantities.
 */
export function volTrendDetail(input: Omit<SignalInput, "held"> & { state: AgentState }): VolTrendDetail {
  const held = Object.fromEntries(Object.entries(input.state.positions).map(([address, position]) => [address, position.side === "short" ? ("short" as const) : ("long" as const)]));
  const { signals, hour } = evaluate({ ...input, held });
  const index = input.hours - 1;
  const prices = Object.fromEntries(input.markets.map((market) => [market.address, market.closes[index] ?? null]));
  const equity = equityAt(input.state, prices);
  const fills = new Map(hour.fills.map((fill) => [fill.token, fill]));
  const rules = input.params.rules;

  const markets = input.markets.map((market, i): MarketDetail => {
    const row = signals.markets[i];
    const price = row.price;
    const stored = input.state.positions[market.address];
    let position: SignalPosition | null = null;
    if (stored && price !== null && equity > 0) {
      const short = stored.side === "short";
      position = {
        side: short ? "short" : "long",
        since: stored.openedAt ? new Date(stored.openedAt * 1000).toISOString() : null,
        entryPrice: stored.entryPrice,
        movePct: round(((short ? stored.entryPrice - price : price - stored.entryPrice) / stored.entryPrice) * 100, 2),
        exposurePct: round(((stored.quantity * price) / equity) * 100, 3),
        valuePct: round(((short ? shortValue(stored, price) : longValue(stored, price)) / equity) * 100, 3),
      };
    }
    const fill = fills.get(market.address);
    const opened = hour.state.positions[market.address];
    const entrySize =
      fill && opened && (fill.side === "buy" || fill.side === "short")
        ? { exposurePct: round(((fill.quantity * fill.price) / FLAT.cash) * 100, 3), marginPct: round(((opened.margin ?? fill.quantity * fill.price) / FLAT.cash) * 100, 3) }
        : null;
    const fundingCheck = checkOf(rules?.shortEntry, row.shortChecks, "funding7d");
    return {
      ...row,
      address: market.address,
      levels: { longAbove: checkOf(rules?.entry, row.longChecks, "price")?.right ?? null, shortBelow: checkOf(rules?.shortEntry, row.shortChecks, "price")?.right ?? null },
      position,
      entrySize,
      funding: fundingCheck && Number.isFinite(fundingCheck.left) ? { annualPct: round(fundingCheck.left, 2), shortsAllowed: fundingCheck.met } : null,
    };
  });

  const inPositions = markets.reduce((sum, market) => sum + (market.position?.valuePct ?? 0), 0);
  return {
    asOf: signals.asOf,
    leverage: input.params.portfolio?.leverage ?? input.params.leverage ?? 1,
    grossExposurePct: round(markets.reduce((sum, market) => sum + (market.position?.exposurePct ?? 0), 0), 2),
    cashPct: round(100 - inPositions, 3),
    markets,
  };
}

/** Capital the portfolio endpoint scales to, in USD. */
export const PORTFOLIO_CAPITAL = { min: 100, max: 1_000_000, fallback: 10_000 } as const;

/** The capital query parameter: a number in PORTFOLIO_CAPITAL's range, the fallback when absent, else null. */
export function parseCapital(raw: string | null): number | null {
  if (raw === null || raw === "") return PORTFOLIO_CAPITAL.fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value >= PORTFOLIO_CAPITAL.min && value <= PORTFOLIO_CAPITAL.max ? value : null;
}

/**
 * The paper twin's book scaled to `capital`: each open position's notional and value at the twin's weights. Plain
 * arithmetic on the twin's recorded positions; no sizing rule is applied here.
 */
export function volTrendPortfolio(detail: VolTrendDetail, capital: number) {
  const usd = (pct: number) => round((capital * pct) / 100, 2);
  return {
    asOf: detail.asOf,
    capital,
    leverage: detail.leverage,
    grossExposurePct: detail.grossExposurePct,
    cashPct: detail.cashPct,
    cashUsd: usd(detail.cashPct),
    positions: detail.markets.flatMap((market) =>
      market.position
        ? [
            {
              market: market.market,
              address: market.address,
              side: market.position.side,
              since: market.position.since,
              entryPrice: market.position.entryPrice,
              price: market.price,
              movePct: market.position.movePct,
              exposurePct: market.position.exposurePct,
              notionalUsd: usd(market.position.exposurePct),
              valueUsd: usd(market.position.valuePct),
            },
          ]
        : [],
    ),
    /** Markets the twin holds nothing in, with what the rule says there now. */
    flat: detail.markets.filter((market) => !market.position).map((market) => ({ market: market.market, entry: market.entry })),
  };
}
