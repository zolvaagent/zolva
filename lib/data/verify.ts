import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  BUNDLE_FORMAT,
  bundleWindow,
  closesFromTs,
  needsRanges,
  rangesFromRaw,
  replayBundle,
  replayStartTs,
  seriesFromCandles,
  type RawCandle,
  type RawRange,
  type ReplayBundle,
  type VerifyReport,
} from "@/lib/agents/replay-bundle";
import { SETTINGS_VERSION_COLUMNS, type SettingsVersionRow } from "@/lib/agents/settings-versions";
import { type AgentParams, type Decision } from "@/lib/engine/engine";
import { HOUR_SECONDS } from "@/lib/engine/series";

import { allRows } from "./paged";

export type { VerifyReport };

/** Git commit of this build (next.config.ts), for the bundle's engineCommit. */
const ENGINE_COMMIT = process.env.ZOLVA_COMMIT || null;

/**
 * Loads one published paper agent's replay bundle (lib/agents/replay-bundle.ts): every hour it ran, its trades,
 * its settings versions and the raw candles of its markets from before its first hour (the rules' look-back).
 * null when the agent is unknown, private or live. About 0.75 MB on average for the public agents, up to about
 * 2.4 MB (measured 2026-12-09): callers cache it (lib/public-api/data.ts).
 */
export async function loadReplayBundle(db: SupabaseClient, id: string): Promise<ReplayBundle | null> {
  const { data: agent, error } = await db
    .from("agents")
    .select("id, strategy, params, token_addresses, start_capital, cash, last_run_ts, mode, published_at, ai_model")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Loading the agent failed: ${error.message}`);
  if (!agent || agent.mode !== "paper" || agent.published_at === null) return null;

  // Decisions carry the co-pilot's vetoes and, from 2026-11-14, the close the agent saw each hour.
  const runs = await allRows<{ ts: string; equity: number; cash: number; decisions: Decision[] | null }>((from, to) =>
    db.from("agent_runs").select("ts, equity, cash, decisions").eq("agent_id", id).order("ts").range(from, to),
  );
  const trades = await allRows<ReplayBundle["trades"][number]>((from, to) =>
    db.from("trades").select("ts, token_address, side, quantity, price, cost_usd").eq("agent_id", id).order("ts").range(from, to),
  );
  // Settings in force each hour (agent_settings_versions); nearly every agent has none.
  const { data: versionRows, error: versionsError } = await db.from("agent_settings_versions").select(SETTINGS_VERSION_COLUMNS).eq("agent_id", id).order("version");
  if (versionsError) throw new Error(`Loading settings versions failed: ${versionsError.message}`);
  const { data: symbolRows } = await db.from("tokens").select("address, symbol").in("address", agent.token_addresses as string[]);

  const bundle: ReplayBundle = {
    format: BUNDLE_FORMAT,
    agentId: id,
    engineCommit: ENGINE_COMMIT,
    builtAt: new Date().toISOString(),
    agent: agent as unknown as ReplayBundle["agent"],
    versions: (versionRows ?? []) as SettingsVersionRow[],
    runs,
    trades,
    symbols: Object.fromEntries(((symbolRows ?? []) as { address: string; symbol: string }[]).map((token) => [token.address, token.symbol])),
    closesFrom: null,
    candles: {},
    ranges: null,
  };
  const { markets, lookbackParams, startTs, last } = bundleWindow(bundle);
  if (startTs === null || last === null) return bundle;

  const closesFrom = new Date(closesFromTs(startTs) * 1000).toISOString();
  bundle.closesFrom = closesFrom;
  bundle.candles = await loadRawCandles(db, markets, closesFrom);
  // Hourly highs and lows only for a Lab structure agent (the setup's only reader), from the replay's first hour.
  if (needsRanges(lookbackParams)) bundle.ranges = await loadRawRanges(db, markets, startTs);
  return bundle;
}

/** The agent's replay: its bundle replayed by the engine. */
export async function loadAndVerifyAgent(db: SupabaseClient, id: string): Promise<VerifyReport | null> {
  const bundle = await loadReplayBundle(db, id);
  return bundle ? replayBundle(bundle) : null;
}

/** Raw stored hours of `tokens` from `from` on (candle_closes_for): only these markets, never every token. */
async function loadRawCandles(db: SupabaseClient, tokens: string[], from: string): Promise<Record<string, RawCandle[]>> {
  const { data, error } = await db.rpc("candle_closes_for", { p_from: from, p_tokens: tokens });
  if (error) throw new Error(`Loading prices failed: ${error.message}`);
  return Object.fromEntries((data as { address: string; candles: RawCandle[] }[]).map((token) => [token.address, token.candles]));
}

async function loadRawRanges(db: SupabaseClient, tokens: string[], from: number): Promise<Record<string, RawRange[]>> {
  if (!tokens.length) return {};
  const { data, error } = await db.rpc("candle_ranges_for", { p_from: new Date(from * 1000).toISOString(), p_tokens: tokens });
  if (error) throw new Error(`Loading highs and lows failed: ${error.message}`);
  return (data ?? {}) as Record<string, RawRange[]>;
}

/**
 * The cleaned closes, funding and open interest of an agent's markets for a replay of the hours first..last
 * (unix seconds), starting early enough that the rules' look-back is full on the first hour. Used by the live
 * replay check (lib/data/live-check.ts); the paper Verify builds the same series from its bundle.
 */
export async function loadReplaySeries(db: SupabaseClient, tokenAddresses: string[], params: AgentParams, first: number, last: number) {
  const startTs = replayStartTs(params, first);
  const candles = await loadRawCandles(db, tokenAddresses, new Date(closesFromTs(startTs) * 1000).toISOString());
  const { series, funding, openInterest } = seriesFromCandles(new Map(Object.entries(candles)), tokenAddresses, startTs, last);
  const hours = Math.round((last - startTs) / HOUR_SECONDS) + 1;
  const ranges = needsRanges(params) ? rangesFromRaw(await loadRawRanges(db, tokenAddresses, startTs), tokenAddresses, startTs, hours, startTs, series) : undefined;
  return { startTs, series, funding, openInterest, ranges };
}

