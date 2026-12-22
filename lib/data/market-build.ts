/**
 * Building the market from the candle_closes rows, and the runner's split load (2026-12-06, after the database
 * hit its egress quota): the hourly runners read only the recent hours from the database and take the older
 * hours from Cloudflare's edge cache, then merge them into exactly the rows a full load returns.
 * Pure, so it is unit tested; lib/data/market.ts does the loading.
 */
import { buildCloseSeries, HOUR_SECONDS, OUTLIER_WINDOW, type CloseCandle } from "../engine/series.ts";

export type AssetClass = "stock" | "crypto";
/** uniswap: stock and crypto tokens on the DEX; lighter: perps (paper only, Lab agents). */
export type MarketVenue = "uniswap" | "lighter";

export type MarketToken = {
  address: string;
  symbol: string;
  name: string;
  assetClass: AssetClass;
  /** Index of the first hour with a price, or null if none in the window. */
  firstIndex: number | null;
  /** One cleaned close per hour (forward-filled, outliers removed); null before the first price. */
  closes: (number | null)[];
  venue: MarketVenue;
  /** Perps only: funding per hour as a signed fraction (positive: longs pay); null when unknown. */
  funding?: (number | null)[];
  /** Perps only: open interest (coins) stored each hour from 2026-11-16, for the Lab oiChange gate; null when not stored. */
  openInterest?: (number | null)[];
};

export type Market = {
  /** Start of the first hour, unix seconds. */
  startTs: number;
  hours: number;
  tokens: MarketToken[];
};

/** One token as candle_closes returns it: candles are [time, close, funding?, open interest?], oldest first. */
export type RawToken = { address: string; symbol: string; name: string; assetClass?: AssetClass; venue?: MarketVenue; candles: [number, number, (number | null)?, (number | null)?][] };

/** The hours read from the database on every runner tick; older hours come from the cache. Covers candle repairs (24 h) and catch-up (24 h). */
export const RECENT_HOURS = 72;
const DAY = 86_400;

/**
 * Where the runner's load splits: the start of the UTC day at least RECENT_HOURS before the newest hour. It moves
 * once a day, so the cached older part keeps one key for a day and the database part stays between 72 and 96 hours.
 */
export function splitPoint(latest: number): number {
  const at = latest - RECENT_HOURS * HOUR_SECONDS;
  return at - (((at % DAY) + DAY) % DAY);
}

/** The rows of a full load, cut to candles before `cutoff` (the cached part). */
/**
 * The rows a page's load of `hours` returns (candle_closes from the window's warm-up hour on), cut from rows that
 * start earlier: candle_closes only filters candles by time, so trimming a longer read gives the same rows.
 */
export function windowRows(rows: RawToken[], latest: number, hours: number): RawToken[] {
  const from = latest - (hours - 1) * HOUR_SECONDS - OUTLIER_WINDOW * HOUR_SECONDS;
  return rows.map((row) => ({ ...row, candles: row.candles.filter((candle) => Number(candle[0]) >= from) }));
}

/** True when `rows` reach back to the window's warm-up hour for every token that has candles that early. */
export function coversWindow(rows: RawToken[], latest: number, hours: number): boolean {
  const from = latest - (hours - 1) * HOUR_SECONDS - OUTLIER_WINDOW * HOUR_SECONDS;
  return rows.length > 0 && rows.some((row) => row.candles.length > 0 && Number(row.candles[0][0]) <= from);
}

export function olderPart(rows: RawToken[], cutoff: number): RawToken[] {
  return rows.map((row) => ({ ...row, candles: row.candles.filter((candle) => Number(candle[0]) < cutoff) }));
}

/**
 * The cached older part and the fresh recent part (read from `cutoff` on) joined into the rows a full load from
 * `from` returns. null when they cannot be joined safely: a token missing from either side (a token was enabled or
 * disabled since the cache was filled), or a fresh candle before `cutoff`. The caller then does a full load.
 */
export function joinParts(older: RawToken[], recent: RawToken[], cutoff: number, from: number): RawToken[] | null {
  const olderOf = new Map(older.map((row) => [row.address, row]));
  if (older.length !== recent.length || recent.some((row) => !olderOf.has(row.address))) return null;
  const rows: RawToken[] = [];
  for (const row of recent) {
    if (row.candles.some((candle) => Number(candle[0]) < cutoff)) return null;
    const earlier = olderOf.get(row.address)!.candles.filter((candle) => Number(candle[0]) >= from && Number(candle[0]) < cutoff);
    rows.push({ ...row, candles: [...earlier, ...row.candles] });
  }
  return rows;
}

/** The market from candle_closes rows, for the hours startTs..latest (cleaned exactly as the engine sees them). */
export function marketFromRows(rows: RawToken[], startTs: number, latest: number, hours: number): Market {
  const tokens = rows.map((token) => {
    const candles: CloseCandle[] = token.candles.map(([time, close]) => ({ time: Number(time), close: Number(close) }));
    const series = buildCloseSeries(candles, startTs, latest);
    const firstIndex = series.closes.findIndex((close) => close !== null);
    const venue = token.venue ?? "uniswap";
    return {
      address: token.address,
      symbol: token.symbol,
      name: token.name,
      assetClass: token.assetClass ?? "stock",
      firstIndex: firstIndex === -1 ? null : firstIndex,
      closes: series.closes,
      venue,
      ...(venue === "lighter" ? { funding: hourlySeries(token.candles, 2, startTs, latest), openInterest: hourlySeries(token.candles, 3, startTs, latest) } : {}),
    };
  });
  return { startTs, hours, tokens };
}

/** One stored perps value per hour (2: funding rate, 3: open interest) from startTs to latest (inclusive); missing hours are null. */
function hourlySeries(candles: RawToken["candles"], column: 2 | 3, startTs: number, latest: number): (number | null)[] {
  const byTime = new Map(candles.map((candle) => [Number(candle[0]), candle[column] == null ? null : Number(candle[column])]));
  const out: (number | null)[] = [];
  for (let time = startTs; time <= latest; time += HOUR_SECONDS) out.push(byTime.get(time) ?? null);
  return out;
}
