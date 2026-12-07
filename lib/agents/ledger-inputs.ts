/**
 * What the order ledger (lib/agents/ledger.ts) needs from the database, kept small (database egress,
 * measured 2026-12-07): the ledger used to read every hour's cash the agent ever recorded (40 KB a view on
 * average, growing each hour) and, on perps, every candle of its markets since its first trade (up to
 * 574 KB a view). It only uses:
 * - the cash after each hour with a trade, and the cash before it (the hour before; after a pause, the
 *   latest earlier run), so `ledgerRunHours` lists those hours;
 * - on perps, each hour's close and funding since the first trade, which the agent page already holds in
 *   its edge cached market (the same cleaned closes and funding the engine charges); only hours older than
 *   that window are read from the database.
 * Pure, so it is unit tested; lib/data/ledger.ts does the loading.
 */
import type { FundingHour } from "./ledger.ts";

const HOUR = 3600;

/** Trade hours and the hour before each, unique and sorted (unix seconds). */
export function ledgerRunHours(tradeHours: readonly number[]): number[] {
  return [...new Set(tradeHours.flatMap((ts) => [ts, ts - HOUR]))].sort((a, b) => a - b);
}

/**
 * Trade hours whose previous hour has no run among the loaded ones (the agent was paused, or its first
 * hour). Their cash before has to come from the latest run earlier than the trade hour.
 */
export function hoursMissingPrevious(tradeHours: readonly number[], loadedRunHours: readonly number[]): number[] {
  const loaded = new Set(loadedRunHours);
  return [...new Set(tradeHours)].filter((ts) => !loaded.has(ts - HOUR)).sort((a, b) => a - b);
}

type MarketLike = { startTs: number; tokens: { address: string; closes: (number | null)[]; funding?: (number | null)[] }[] };

/**
 * Each token's hourly close and funding from `fromTs` on, taken from the page's market. Hours before the
 * market's window are left out: the caller reads those from the database (`market.startTs` is where they end).
 */
export function fundingFromMarket(market: MarketLike, tokens: readonly string[], fromTs: number): Record<string, FundingHour[]> {
  const result: Record<string, FundingHour[]> = {};
  for (const address of tokens) {
    const hours: FundingHour[] = [];
    const token = market.tokens.find((item) => item.address === address);
    if (token) {
      token.closes.forEach((close, index) => {
        const ts = market.startTs + index * HOUR;
        if (ts < fromTs || close == null) return;
        hours.push({ ts, close, rate: token.funding?.[index] ?? 0 });
      });
    }
    result[address] = hours;
  }
  return result;
}

/** Older hours read from the database go in front of the market's hours, per token, oldest first. */
export function joinFunding(older: Record<string, FundingHour[]>, recent: Record<string, FundingHour[]>): Record<string, FundingHour[]> {
  const result: Record<string, FundingHour[]> = {};
  for (const token of new Set([...Object.keys(older), ...Object.keys(recent)])) {
    const first = recent[token]?.[0]?.ts ?? Infinity;
    result[token] = [...(older[token] ?? []).filter((hour) => hour.ts < first), ...(recent[token] ?? [])];
  }
  return result;
}
