import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { env } from "@/lib/env";
import { completeHoursOnly, fetchHourlyCandles, repairBatch, REQUEST_SPACING_MS, sleep, toCandleRow } from "@/lib/prices/geckoterminal";
import { fetchLighterHours, fetchLighterOpenInterest } from "@/lib/prices/lighter";
import { blockBefore, checkAgainstFeeds, createChainClient, readFeedPrices, readPrices, type PricePool } from "@/lib/prices/onchain";

const HOUR_MS = 3_600_000;
/**
 * How far back missing hours are filled from chain. Covers a day of missed
 * ticks; each missing hour costs about 15 RPC calls, so a full day stays well
 * inside one tick.
 */
const CATCH_UP_HOURS = 24;
/** Tokens whose GeckoTerminal candles are re-fetched per tick; all 22 every 11 hours. */
const REPAIR_TOKENS_PER_TICK = 2;
/** Hours re-read for a repaired token; longer than the rotation so no hour is skipped. */
const REPAIR_LOOKBACK_HOURS = 24;

export type IngestResult = {
  tokens: number;
  /** Start of the hour that just ended, the newest hour this tick closes. */
  snapshotHour: string;
  /** Hours read from chain this tick (oldest first); usually just the one that ended. */
  hoursFilled: string[];
  /** Candles written from chain. */
  snapshots: number;
  repaired: string[];
  repairedCandles: number;
  /** Steps that broke the tick: agents may miss an hour. */
  failed: { step: string; error: string }[];
  /** Best-effort steps that did not work (GeckoTerminal, a stale Chainlink feed); the tick is still fine. */
  warnings: { step: string; error: string }[];
  /** Pool closes not stored because they disagreed with Chainlink; that hour is retried next tick. */
  rejected: { symbol: string; hour: string; pool: number; feed: number }[];
  /** Lighter perps candles written (last day, rewritten every tick). */
  perpsCandles: number;
};

/**
 * Hourly price ingest.
 *
 * 1. On chain (the source of truth): for every complete hour of the last day
 *    that some token is missing, read each token's USDG pool at the last
 *    block of that hour and store it as the hour's close. Normally that is
 *    only the hour that just ended; after missed ticks it fills the gap.
 *    An existing candle is never overwritten. Tokens with a Chainlink feed
 *    (crypto) only get the close when the pool agrees with the feed at that
 *    same block; otherwise the hour stays missing and agents skip it.
 * 2. GeckoTerminal repair (best effort): two tokens, in rotation, get real
 *    open/high/low/close candles for the last day. A close an agent already
 *    acted on is never rewritten, so for a watched token this only fills
 *    hours that are still missing. GeckoTerminal often
 *    answers 429 to Cloudflare's shared IPs; then this is skipped, not retried.
 * 3. Lighter perps (paper only, venue 'lighter'): the last day of candles and
 *    hourly funding from Lighter's public API (lib/prices/lighter.ts).
 *
 * Safe to run twice in the same hour.
 */
export async function ingestLatestCandles(db: SupabaseClient, nowMs: number = Date.now()): Promise<IngestResult> {
  const { data: allTokens, error } = await db
    .from("tokens")
    .select("address, symbol, price_pool, pool_kind, stock_is_token0, token_decimals, history_start, chainlink_feed, venue, lighter_market_id")
    .eq("enabled", true)
    .order("symbol");
  if (error) throw new Error(`Loading tokens failed: ${error.message}`);
  // Perps come from Lighter's API (step 3); the chain and GeckoTerminal steps are for DEX tokens.
  const tokens = allTokens.filter((token) => token.venue !== "lighter");
  const perps = allTokens.filter((token) => token.venue === "lighter");

  const currentHourStart = Math.floor(nowMs / HOUR_MS) * HOUR_MS;
  const result: IngestResult = {
    tokens: allTokens.length,
    snapshotHour: new Date(currentHourStart - HOUR_MS).toISOString(),
    hoursFilled: [],
    snapshots: 0,
    repaired: [],
    repairedCandles: 0,
    failed: [],
    warnings: [],
    rejected: [],
    perpsCandles: 0,
  };
  const symbolOf = new Map(tokens.map((token) => [token.address, token.symbol]));
  const feedOf = new Map(tokens.filter((token) => token.chainlink_feed).map((token) => [token.address, token.chainlink_feed as string]));

  try {
    const missing = await missingHours(db, 
      tokens.map((token) => ({ address: token.address, historyStart: token.history_start ? Date.parse(token.history_start) : null })),
      currentHourStart,
    );
    const pools: PricePool[] = tokens.map((token) => ({
      address: token.address,
      pool: token.price_pool,
      kind: token.pool_kind,
      stockIsToken0: token.stock_is_token0,
      tokenDecimals: token.token_decimals,
    }));
    const chain = createChainClient(env.robinhoodRpcUrl);

    for (const [hourStartMs, addresses] of missing) {
      // The close of an hour is the market at the last block before it ends.
      const block = await blockBefore(chain, (hourStartMs + HOUR_MS) / 1000);
      const poolPrices = await readPrices(
        chain,
        pools.filter((pool) => addresses.has(pool.address)),
        block,
      );
      const feeds = new Map([...feedOf].filter(([address]) => addresses.has(address)));
      const check = checkAgainstFeeds(poolPrices, new Set(feeds.keys()), await readFeedPrices(chain, feeds, block), (hourStartMs + HOUR_MS) / 1000);
      const hourLabel = new Date(hourStartMs).toISOString();
      for (const miss of check.rejected) result.rejected.push({ symbol: symbolOf.get(miss.address) ?? miss.address, hour: hourLabel, pool: miss.pool, feed: miss.feed });
      for (const address of check.unchecked) result.warnings.push({ step: `chainlink ${symbolOf.get(address) ?? address}`, error: `feed missing or stale at ${hourLabel}; pool price kept` });
      const prices = check.accepted;
      const rows = [...prices].map(([address, price]) =>
        toCandleRow(address, { time: hourStartMs / 1000, open: price, high: price, low: price, close: price, volumeUsd: 0 }, "onchain"),
      );
      if (!rows.length) continue;
      // ignoreDuplicates: never overwrite a candle that is already stored.
      const { error: insertError } = await db.from("candles").upsert(rows, { onConflict: "token_address,ts", ignoreDuplicates: true });
      if (insertError) throw new Error(insertError.message);
      // The block these closes were read at, for the independent price check (candle_blocks, verify:local --prices).
      // Best effort: a failure here never stops the prices.
      const { error: blockError } = await db
        .from("candle_blocks")
        .upsert({ ts: hourLabel, block_number: Number(block) }, { onConflict: "ts", ignoreDuplicates: true });
      if (blockError) result.warnings.push({ step: "candle_blocks", error: blockError.message });
      result.hoursFilled.push(new Date(hourStartMs).toISOString());
      result.snapshots += rows.length;
    }
  } catch (cause) {
    result.failed.push({ step: "onchain", error: cause instanceof Error ? cause.message : String(cause) });
  }

  for (const token of repairBatch(tokens, currentHourStart / HOUR_MS, REPAIR_TOKENS_PER_TICK)) {
    await sleep(REQUEST_SPACING_MS);
    try {
      const candles = completeHoursOnly(
        await fetchHourlyCandles({ pool: token.price_pool, token: token.address, limit: REPAIR_LOOKBACK_HOURS + 1, maxRetries: 0 }),
        nowMs,
      );
      if (!candles.length) continue;
      // Never rewrite a close an agent already acted on (owner decision 2026-11-17): a later correction made
      // Verify replays differ from the record. Agents run right after each ingest and read every recent close
      // in their look-back, so once any agent watching this token ran since the oldest repaired hour, the
      // repair only fills hours that are still missing.
      const acted = await agentRanOn(db, token.address, Math.min(...candles.map((candle) => candle.time)));
      const { error: repairError } = await db
        .from("candles")
        .upsert(candles.map((candle) => toCandleRow(token.address, candle)), { onConflict: "token_address,ts", ignoreDuplicates: acted });
      if (repairError) throw new Error(repairError.message);
      result.repaired.push(token.symbol);
      result.repairedCandles += candles.length;
    } catch (cause) {
      result.warnings.push({ step: `repair ${token.symbol}`, error: cause instanceof Error ? cause.message : String(cause) });
    }
  }

  // 3. Lighter perps (paper only): the last day of complete hours with funding, every tick.
  // Lighter's closed hours are final, so rewriting them is harmless and fills any gap.
  for (const token of perps) {
    try {
      const rows = await fetchLighterHours(token.address, Number(token.lighter_market_id), currentHourStart - CATCH_UP_HOURS * HOUR_MS, currentHourStart);
      if (!rows.length) throw new Error("no complete hours returned");
      const { error: perpsError } = await db.from("candles").upsert(rows, { onConflict: "token_address,ts" });
      if (perpsError) throw new Error(perpsError.message);
      result.perpsCandles += rows.length;
    } catch (cause) {
      // Only perps agents depend on this; DEX agents and prices are unaffected.
      result.failed.push({ step: `lighter ${token.symbol}`, error: cause instanceof Error ? cause.message : String(cause) });
    }
  }

  // 4. Lighter open interest (Lab oiChange gate): Lighter has no history of it, so each tick stores the
  // current value on the newest complete hour. A missed tick leaves that hour empty, which only keeps
  // the gate closed; the second tick of the hour (pg_cron backup) rewrites the same hour.
  if (perps.length) {
    try {
      const openInterest = await fetchLighterOpenInterest();
      const newestHour = new Date(currentHourStart - HOUR_MS).toISOString();
      for (const token of perps) {
        const value = openInterest.get(Number(token.lighter_market_id));
        if (value === undefined) {
          result.warnings.push({ step: `open interest ${token.symbol}`, error: "not in Lighter's order book list" });
          continue;
        }
        const { error: oiError } = await db.from("candles").update({ open_interest: value }).eq("token_address", token.address).eq("ts", newestHour);
        if (oiError) result.warnings.push({ step: `open interest ${token.symbol}`, error: oiError.message });
      }
    } catch (cause) {
      result.warnings.push({ step: "open interest", error: cause instanceof Error ? cause.message : String(cause) });
    }
  }

  return result;
}

/**
 * Complete hours of the last day that lack a candle for some token, oldest
 * first, each with the tokens it lacks. A token is expected from its
 * history_start on; a token without history yet only gets the newest hour.
 */
/**
 * True when an agent (paper or live, any status) watching this token ran at or after `sinceSeconds`, so it
 * has already read the closes from then on. A failed read throws: the repair is then skipped, not forced.
 */
async function agentRanOn(db: SupabaseClient, tokenAddress: string, sinceSeconds: number): Promise<boolean> {
  const { data, error } = await db
    .from("agents")
    .select("id")
    .contains("token_addresses", [tokenAddress])
    .gte("last_run_ts", new Date(sinceSeconds * 1000).toISOString())
    .limit(1);
  if (error) throw new Error(`Checking agents for ${tokenAddress} failed: ${error.message}`);
  return data.length > 0;
}

async function missingHours(db: SupabaseClient, tokens: { address: string; historyStart: number | null }[], currentHourStart: number): Promise<Map<number, Set<string>>> {
  const from = currentHourStart - CATCH_UP_HOURS * HOUR_MS;
  // 22 tokens x 24 hours stays below the 1,000 row default limit.
  const { data, error } = await db
    .from("candles")
    .select("token_address, ts")
    .in(
      "token_address",
      tokens.map((token) => token.address),
    )
    .gte("ts", new Date(from).toISOString());
  if (error) throw new Error(`Loading recent candles failed: ${error.message}`);
  const stored = new Set(data.map((row) => `${row.token_address}@${Date.parse(row.ts)}`));

  const missing = new Map<number, Set<string>>();
  for (let hour = from; hour < currentHourStart; hour += HOUR_MS) {
    const isNewest = hour === currentHourStart - HOUR_MS;
    for (const token of tokens) {
      const expected = token.historyStart === null ? isNewest : token.historyStart <= hour;
      if (!expected || stored.has(`${token.address}@${hour}`)) continue;
      const set = missing.get(hour) ?? new Set<string>();
      set.add(token.address);
      missing.set(hour, set);
    }
  }
  return missing;
}
