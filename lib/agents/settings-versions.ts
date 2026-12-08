/**
 * Settings versions (agent_settings_versions): every change to an agent's trading settings, numbered, with the
 * time it took effect. An agent that never changed has no rows; its settings are the agents row.
 *
 * Pure: shared by the replays (lib/agents/verify.ts, live-check.ts through their data loaders), the proof page
 * and the public API. Scripts import it too, so imports stay relative.
 */
import { agentParams, type AgentRow } from "./plan.ts";
import type { AgentParams } from "../engine/engine.ts";

export type SettingsVersionRow = {
  version: number;
  valid_from: string;
  strategy: string;
  params: Record<string, unknown>;
  token_addresses: string[];
  rules_hash: string | null;
  time_source: "database" | "zolva";
  anchor_tx: string | null;
  anchor_at: string | null;
};

/** The settings an hour's decision uses, from `from` (unix seconds) on, and its markets in the engine's order. */
export type ParamsVersion = { from: number; params: AgentParams; markets: string[] };

export const SETTINGS_VERSION_COLUMNS = "version, valid_from, strategy, params, token_addresses, rules_hash, time_source, anchor_tx, anchor_at";

/** Versions as the replays read them, oldest first. Empty when the agent never changed. */
export function paramsVersions(rows: readonly SettingsVersionRow[]): ParamsVersion[] {
  return [...rows]
    .sort((a, b) => a.version - b.version)
    .map((row) => ({
      from: Date.parse(row.valid_from) / 1000,
      params: agentParams({ strategy: row.strategy, params: row.params, token_addresses: row.token_addresses } as unknown as AgentRow),
      markets: row.token_addresses,
    }));
}

/**
 * The version in force when the hour starting at `ts` was decided, or null without versions (the agent's
 * current settings apply). An agent decides an hour once it has closed (ts + 1 hour), so a change made at 04:10
 * applies from the hour that closes at 05:00. Hours before the first version use version 1.
 */
export function versionAt(versions: readonly ParamsVersion[], ts: number): ParamsVersion | null {
  let found: ParamsVersion | null = versions[0] ?? null;
  for (const version of versions) if (version.from <= ts + 3600) found = version;
  return found;
}

/**
 * The series of one version's markets, in its order: the engine trades the markets it is given (runHour reads
 * the keys of series), so an hour replayed under an older version must see that version's markets only.
 * Returns `series` itself when the markets are the same, in the same order.
 */
export function seriesFor<T>(series: Record<string, T>, markets: readonly string[]): Record<string, T> {
  const keys = Object.keys(series);
  if (keys.length === markets.length && keys.every((key, i) => key === markets[i])) return series;
  return Object.fromEntries(markets.filter((market) => market in series).map((market) => [market, series[market]]));
}

/** Keys of params that are bookkeeping, not settings: launch prices and the twin link. */
const NOT_SETTINGS = new Set(["start_prices", "twin_of"]);

function flatten(value: unknown, path: string, into: Map<string, string>) {
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (!path && NOT_SETTINGS.has(key)) continue;
      flatten(child, path ? `${path}.${key}` : key, into);
    }
    return;
  }
  into.set(path, JSON.stringify(value));
}

/**
 * What changed between two versions, in short plain lines ("sizing.targetPct: 20 → 40"). Covers every setting,
 * also those the fingerprint leaves out (such as portfolio.backtestDropPct), so the history hides nothing.
 */
export function describeChange(
  before: Pick<SettingsVersionRow, "strategy" | "params" | "token_addresses">,
  after: Pick<SettingsVersionRow, "strategy" | "params" | "token_addresses">,
  symbolOf: (address: string) => string = (address) => address,
): string[] {
  const lines: string[] = [];
  if (before.strategy !== after.strategy) lines.push(`strategy: ${before.strategy} → ${after.strategy}`);
  const old = new Map<string, string>();
  const now = new Map<string, string>();
  flatten(before.params, "", old);
  flatten(after.params, "", now);
  for (const key of [...new Set([...old.keys(), ...now.keys()])].sort()) {
    const was = old.get(key);
    const is = now.get(key);
    if (was === is) continue;
    // A rule tree is long; name the part that changed rather than printing it.
    if (key.startsWith("rules.")) {
      if (!lines.includes("rules changed")) lines.push("rules changed");
      continue;
    }
    lines.push(`${key}: ${was ?? "not set"} → ${is ?? "removed"}`);
  }
  const added = after.token_addresses.filter((address) => !before.token_addresses.includes(address));
  const removed = before.token_addresses.filter((address) => !after.token_addresses.includes(address));
  if (added.length) lines.push(`markets added: ${added.map(symbolOf).join(", ")}`);
  if (removed.length) lines.push(`markets removed: ${removed.map(symbolOf).join(", ")}`);
  if (!added.length && !removed.length && before.token_addresses.join() !== after.token_addresses.join()) lines.push("market order changed");
  return lines;
}

/** Market symbol lookup from an agent's summary tokens, for describeChange; unknown addresses stay as they are. */
export function symbolFor(detail: { summary: { tokens: { address: string; symbol: string }[] } }): (address: string) => string {
  const symbols = new Map(detail.summary.tokens.map((token) => [token.address, token.symbol]));
  return (address) => symbols.get(address) ?? address;
}
