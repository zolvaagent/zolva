import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { ChainSources } from "@/lib/agents/price-check";
import type { ReplayBundle } from "@/lib/agents/replay-bundle";

import { allRows } from "./paged";

const HOUR = 3600;

/**
 * Where each close of a replay bundle came from, for the independent price check (lib/agents/price-check.ts):
 * the block every pool was read at per hour (candle_blocks), each market's pool, and the hours filled from
 * GeckoTerminal instead of the chain. Only the agent's own hours and markets. About 1,300 block rows for a
 * 55-day agent (~50 KB); callers cache it for hours (lib/public-api/data.ts).
 */
export async function loadChainSources(db: SupabaseClient, bundle: ReplayBundle): Promise<ChainSources> {
  const runTimes = bundle.runs.map((run) => Date.parse(run.ts) / 1000);
  const from = runTimes.length ? Math.min(...runTimes) : null;
  const to = runTimes.length ? Math.max(...runTimes) : null;
  const tokens = (bundle.agent.token_addresses as string[]) ?? [];
  const empty: ChainSources = { agentId: bundle.agentId, from, to, blocks: [], pools: {}, offChain: {} };
  if (from === null || to === null || !tokens.length) return empty;
  const fromIso = new Date(from * 1000).toISOString();
  const toIso = new Date(to * 1000).toISOString();

  const { data: tokenRows, error } = await db
    .from("tokens")
    .select("address, symbol, price_pool, pool_kind, stock_is_token0, token_decimals, venue")
    .in("address", tokens);
  if (error) throw new Error(`Loading pools failed: ${error.message}`);
  const pools: ChainSources["pools"] = {};
  for (const row of (tokenRows ?? []) as { address: string; symbol: string; price_pool: string; pool_kind: string; stock_is_token0: boolean; token_decimals: number; venue: string }[]) {
    if (row.venue !== "uniswap" || (row.pool_kind !== "v3" && row.pool_kind !== "v4")) continue;
    pools[row.address] = { symbol: row.symbol, pool: row.price_pool, kind: row.pool_kind, stockIsToken0: row.stock_is_token0, decimals: row.token_decimals };
  }

  const blockRows = await allRows<{ ts: string; block_number: number | string }>((start, end) =>
    db.from("candle_blocks").select("ts, block_number").gte("ts", fromIso).lte("ts", toIso).order("ts").range(start, end),
  );
  const offRows = Object.keys(pools).length
    ? await allRows<{ token_address: string; ts: string }>((start, end) =>
        db.from("candles").select("token_address, ts").in("token_address", Object.keys(pools)).neq("source", "onchain").gte("ts", fromIso).lte("ts", toIso).order("ts").range(start, end),
      )
    : [];
  const offChain: ChainSources["offChain"] = {};
  for (const row of offRows) (offChain[row.token_address] ??= []).push(Date.parse(row.ts) / 1000);

  return {
    ...empty,
    blocks: blockRows.map((row) => [Math.round(Date.parse(row.ts) / 1000 / HOUR) * HOUR, Number(row.block_number)]),
    pools,
    offChain,
  };
}
