import "server-only";

import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { SupabaseClient } from "@supabase/supabase-js";

import { HOUR_SECONDS, OUTLIER_WINDOW } from "@/lib/engine/series";

import { coversWindow, joinParts, marketFromRows, olderPart, splitPoint, windowRows, type Market, type RawToken } from "./market-build";

/** Hours of closes sent to pages: 30 day backtests + a week of look-back + spare. */
export const MARKET_HOURS = 900;
/**
 * Hours the hourly runner loads: enough for the longest look-back an agent reads and a week of catch-up. Pages keep
 * MARKET_HOURS. The longest is a Lab structure agent (2026-12-08): it replays the last 400 hours, each with the
 * 1,200 hour average, so 1,601 hours, plus 168 of catch-up. Only the newest hours come from the database each tick
 * (loadRunnerMarket); the rest is the daily edge cached part, so the longer window costs one bigger read a day.
 */
export const RUNNER_MARKET_HOURS = 1800;

export type { AssetClass, Market, MarketToken, MarketVenue } from "./market-build";

// Prices change once an hour; keep a built snapshot for a few minutes per Worker isolate.
const CACHE_MS = 5 * 60 * 1000;
const cached = new Map<number, { at: number; market: Market }>();

/**
 * The last MARKET_HOURS hourly closes of every enabled token, aligned to the
 * same hours and cleaned exactly like the live engine sees them.
 *
 * Perps (venue lighter) are left out unless `perps` is set: they are paper only and so
 * far run only for Lab agents, so market lists, the Studio, Swap and the APIs never
 * show them. The agent runner and agent pages ask for them.
 */
export async function getMarket(db: SupabaseClient, options: { perps?: boolean; hours?: number; fresh?: boolean } = {}): Promise<Market> {
  const market = await loadMarket(db, options.hours ?? MARKET_HOURS, options.fresh ?? false);
  return options.perps ? market : { ...market, tokens: market.tokens.filter((token) => token.venue !== "lighter") };
}

/**
 * @param fresh  The hourly agent runners: skip both caches and read the candles directly, so a decision
 *               never rests on a stored result (pages use the cached database function).
 */
async function loadMarket(db: SupabaseClient, hours: number, fresh: boolean): Promise<Market> {
  const hit = fresh ? undefined : cached.get(hours);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.market;

  const latest = await latestCandleTime(db);
  if (latest === null) return { startTs: 0, hours: 0, tokens: [] };
  const startTs = latest - (hours - 1) * HOUR_SECONDS;
  // Load a day earlier than the window so the outlier filter starts warm.
  const from = startTs - OUTLIER_WINDOW * HOUR_SECONDS;

  const pFrom = new Date(from * 1000).toISOString();
  // Pages: candle_closes_cached (supabase/migrations/20261125000400) keeps the result while no candle
  // changed. If that function is missing (not migrated yet) or fails, fall back to the direct one.
  let data: unknown = fresh ? undefined : await fromEdgeCache(hours, pFrom, latest);
  // Next, the tick's snapshot in KV (shared by every colo); then the database.
  if (data === undefined && !fresh) {
    data = await fromSnapshot(hours, latest);
    if (data !== undefined) await toEdgeCache(hours, pFrom, latest, data);
  }
  if (data === undefined) {
    let error: { message: string } | null;
    ({ data, error } = fresh ? await db.rpc("candle_closes", { p_from: pFrom }) : await db.rpc("candle_closes_cached", { p_from: pFrom }));
    if (error && !fresh) ({ data, error } = await db.rpc("candle_closes", { p_from: pFrom }));
    if (error) throw new Error(`Loading prices failed: ${error.message}`);
    if (!fresh) await toEdgeCache(hours, pFrom, latest, data);
  }

  const market = marketFromRows(data as RawToken[], startTs, latest, hours);
  if (!fresh) cached.set(hours, { at: Date.now(), market });
  return market;
}

/**
 * Pages' price data, kept in Cloudflare's edge cache until the next hour's candles (2026-12-06, after the database hit
 * its egress quota). The key holds the newest candle's time, so a new hour is a new key and nothing stale is served;
 * the in-memory cache above only lives as long as one Worker isolate, so without this nearly every page view
 * fetched the whole window from the database again. The runners (fresh) never use it.
 */
function priceCache(): Cache | undefined {
  return (globalThis as { caches?: { default?: Cache } }).caches?.default;
}
const priceCacheKey = (hours: number, pFrom: string, latest: number) => new Request(`https://cache.zolvaagent.app/market/${hours}/${latest}/${encodeURIComponent(pFrom)}`);

async function fromEdgeCache(hours: number, pFrom: string, latest: number): Promise<unknown> {
  try {
    const hit = await priceCache()?.match(priceCacheKey(hours, pFrom, latest));
    return hit ? await hit.json() : undefined;
  } catch {
    return undefined;
  }
}

async function toEdgeCache(hours: number, pFrom: string, latest: number, data: unknown): Promise<void> {
  try {
    await priceCache()?.put(priceCacheKey(hours, pFrom, latest), Response.json(data, { headers: { "Cache-Control": "public, max-age=3900" } }));
  } catch {
    // Not cached: the next view loads it again.
  }
}

/**
 * Hourly price snapshots in Workers KV (binding MARKET_SNAPSHOTS, 2026-12-22). The edge cache above is per colo, so
 * each colo that served a page in an hour read the whole window from Supabase again; that egress grew with traffic.
 * The tick writes the page windows here once an hour from rows the runners already read, and every colo reads them.
 * The key holds the newest candle's time, so a snapshot is only used for exactly the hour the database has.
 */
export const SNAPSHOT_HOURS = [MARKET_HOURS, RUNNER_MARKET_HOURS] as const;
type SnapshotStore = {
  get(key: string, type: "json"): Promise<unknown>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
};
const snapshotKey = (hours: number, latest: number) => `market/${hours}/${latest}`;

function snapshotStore(): SnapshotStore | undefined {
  try {
    return (getCloudflareContext().env as unknown as { MARKET_SNAPSHOTS?: SnapshotStore }).MARKET_SNAPSHOTS;
  } catch {
    return undefined; // No Cloudflare context (scripts, tests): straight to the database.
  }
}

async function fromSnapshot(hours: number, latest: number): Promise<unknown> {
  if (!(SNAPSHOT_HOURS as readonly number[]).includes(hours)) return undefined;
  try {
    const value = await snapshotStore()?.get(snapshotKey(hours, latest), "json");
    return Array.isArray(value) && value.length > 0 ? value : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Called by the tick after the runners: stores the page windows cut from the runners' rows. Best effort; without a
 * snapshot pages read the database as before. Returns the windows written.
 */
export async function writeMarketSnapshots(rows: RawToken[], latest: number | null): Promise<number[]> {
  const store = snapshotStore();
  if (!store || latest === null) return [];
  const written: number[] = [];
  for (const hours of SNAPSHOT_HOURS) {
    if (!coversWindow(rows, latest, hours)) continue;
    // Two days, so a missed tick leaves nothing stale behind for long (the key changes every hour anyway).
    await store.put(snapshotKey(hours, latest), JSON.stringify(windowRows(rows, latest, hours)), { expirationTtl: 2 * 86_400 });
    written.push(hours);
  }
  return written;
}

/** Start of the newest stored hour (unix seconds), or null with no data. */
export async function latestCandleTime(db: SupabaseClient): Promise<number | null> {
  const { data, error } = await db.from("candles").select("ts").order("ts", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error(`Loading the latest price failed: ${error.message}`);
  return data ? Date.parse(data.ts) / 1000 : null;
}

export type RunnerMarketSource = "split" | "full" | "check";

/** The runners' market, plus the raw rows behind it (from the window's warm-up hour on) for the page snapshots. */
export type RunnerMarket = { market: Market; source: RunnerMarketSource; rows: RawToken[]; latest: number | null };

/**
 * The hourly runners' market (paper, live spot and Lighter share one load per tick): the same rows a full fresh
 * load returns, but only the recent hours (from splitPoint, 72 to 96 hours) are read from the database every tick.
 * The older hours come from Cloudflare's edge cache, filled by a full load once a day (the key changes with the
 * split point). Before 2026-12-06 each tick read 1,400 hours of every token three times over (about 1.6 MB each),
 * which used up the database's egress quota.
 *
 * Safety: a decision must never rest on a stale price. Candle repairs and catch-up only touch the last 48 hours,
 * inside the fresh part. Any doubt (no cache, a token added or removed, a fresh candle older than the split) means a
 * full load. Once a day (the 03:00 UTC hour) the split result is also compared with a full load; on any difference
 * the full load is used and the difference is logged.
 */
export async function loadRunnerMarket(db: SupabaseClient, hours: number): Promise<RunnerMarket> {
  const latest = await latestCandleTime(db);
  if (latest === null) return { market: { startTs: 0, hours: 0, tokens: [] }, source: "full", rows: [], latest: null };
  const startTs = latest - (hours - 1) * HOUR_SECONDS;
  const from = startTs - OUTLIER_WINDOW * HOUR_SECONDS;
  const cutoff = splitPoint(latest);
  // The cached part starts a day before from, so it still covers from for the whole day the key lives.
  const olderFrom = from - 86_400;
  const key = new Request(`https://cache.zolvaagent.app/runner-history/${olderFrom - (olderFrom % 86_400)}/${cutoff}`);

  const full = async (): Promise<RawToken[]> => {
    const { data, error } = await db.rpc("candle_closes", { p_from: new Date(Math.min(from, olderFrom - (olderFrom % 86_400)) * 1000).toISOString() });
    if (error) throw new Error(`Loading prices failed: ${error.message}`);
    return data as RawToken[];
  };
  const trim = (rows: RawToken[]) => rows.map((row) => ({ ...row, candles: row.candles.filter((candle) => Number(candle[0]) >= from) }));

  let older: RawToken[] | undefined;
  try {
    const hit = await priceCache()?.match(key);
    older = hit ? ((await hit.json()) as RawToken[]) : undefined;
  } catch {
    older = undefined;
  }

  if (older) {
    const { data, error } = await db.rpc("candle_closes", { p_from: new Date(cutoff * 1000).toISOString() });
    if (error) throw new Error(`Loading prices failed: ${error.message}`);
    const joined = joinParts(older, data as RawToken[], cutoff, from);
    if (joined) {
      const split = marketFromRows(joined, startTs, latest, hours);
      // Daily check against a full load.
      if (Math.floor(latest / 3600) % 24 === 3) {
        const checkedRows = trim(await full());
        const checked = marketFromRows(checkedRows, startTs, latest, hours);
        if (JSON.stringify(checked) !== JSON.stringify(split)) {
          console.error("runner market: the split load differs from a full load; using the full load");
          return { market: checked, source: "check", rows: checkedRows, latest };
        }
      }
      return { market: split, source: "split", rows: joined, latest };
    }
  }

  // No cache, or it could not be joined: a full load, and the older part goes to the cache for the next ticks.
  const rows = await full();
  try {
    await priceCache()?.put(key, Response.json(olderPart(rows, cutoff), { headers: { "Cache-Control": "public, max-age=93600" } }));
  } catch {
    // Not cached: the next tick does a full load again.
  }
  const trimmed = trim(rows);
  return { market: marketFromRows(trimmed, startTs, latest, hours), source: "full", rows: trimmed, latest };
}

/** Forget the cached snapshot (after the hourly tick wrote new prices). */
export function clearMarketCache() {
  cached.clear();
}
