import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { AgentParams } from "@/lib/engine/engine";
import { STRUCTURE_REPLAY_HOURS } from "@/lib/engine/structure";

const HOUR_SECONDS = 3600;

export type Ranges = Record<string, { high: (number | null)[]; low: (number | null)[] }>;

/** True when an agent's settings trade the Lab structure setup, the only reader of hourly highs and lows. */
export function needsRanges(params: Pick<AgentParams, "structure"> | null | undefined): boolean {
  return Boolean(params?.structure);
}

/**
 * Hours of highs and lows a structure agent reads back from the hour it decides: its replay window
 * (STRUCTURE_REPLAY_HOURS), the longest holding time a setup allows (168) and a day of slack for catching up.
 */
export const RANGE_HOURS = STRUCTURE_REPLAY_HOURS + 168 + 24;

/**
 * Hourly high and low of `tokens`, aligned with a close series that starts at `startTs` and has `hours`
 * entries. Only hours from `from` on are read (candle_ranges_for), so the runner pays for the replay window, not
 * the whole series. An hour with no stored candle whose close the series filled in (`closes`) becomes a flat bar
 * at that close, as in Research's test; with no close it stays null and the structure replay treats it as a gap.
 * About 110 KB for 6 markets over 600 hours (measured 2026-12-08).
 */
export async function loadRanges(
  db: SupabaseClient,
  tokens: string[],
  startTs: number,
  hours: number,
  from = startTs,
  closes: Record<string, readonly (number | null)[]> = {},
): Promise<Ranges> {
  if (!tokens.length || hours <= 0) return {};
  const readFrom = Math.max(startTs, from);
  const { data, error } = await db.rpc("candle_ranges_for", { p_from: new Date(readFrom * 1000).toISOString(), p_tokens: tokens });
  if (error) throw new Error(`Loading highs and lows failed: ${error.message}`);
  const raw = (data ?? {}) as Record<string, [number, number | string | null, number | string | null][]>;
  const ranges: Ranges = {};
  for (const token of tokens) {
    const high: (number | null)[] = new Array(hours).fill(null);
    const low: (number | null)[] = new Array(hours).fill(null);
    for (const [ts, h, l] of raw[token] ?? []) {
      const index = Math.round((Number(ts) - startTs) / HOUR_SECONDS);
      if (index < 0 || index >= hours || h == null || l == null) continue;
      high[index] = Number(h);
      low[index] = Number(l);
    }
    const series = closes[token] ?? [];
    for (let index = Math.max(0, Math.round((readFrom - startTs) / HOUR_SECONDS)); index < hours; index++) {
      const close = series[index];
      if (high[index] == null && close != null) high[index] = low[index] = close;
    }
    ranges[token] = { high, low };
  }
  return ranges;
}
