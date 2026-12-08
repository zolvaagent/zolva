import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { paramsVersions, SETTINGS_VERSION_COLUMNS, type ParamsVersion, type SettingsVersionRow } from "@/lib/agents/settings-versions";
import { paramsLookback, type AgentParams } from "@/lib/engine/engine";

/**
 * An agent's settings versions, oldest first (agent_settings_versions). Empty for an agent whose settings never
 * changed, which is nearly every agent; the read is a primary key lookup of a few hundred bytes.
 */
export async function loadSettingsVersions(db: SupabaseClient, agentId: string): Promise<SettingsVersionRow[]> {
  const { data, error } = await db.from("agent_settings_versions").select(SETTINGS_VERSION_COLUMNS).eq("agent_id", agentId).order("version");
  if (error) throw new Error(`Loading settings versions failed: ${error.message}`);
  return (data ?? []) as SettingsVersionRow[];
}

/**
 * What a replay needs from the versions: the versions themselves, every market any of them traded (current
 * order first) so the closes can be loaded once, and the settings with the longest look-back for that load.
 */
export async function loadReplayVersions(db: SupabaseClient, agentId: string, current: AgentParams, currentMarkets: string[]) {
  const versions: ParamsVersion[] = paramsVersions(await loadSettingsVersions(db, agentId));
  const markets = [...currentMarkets];
  for (const version of versions) for (const market of version.markets) if (!markets.includes(market)) markets.push(market);
  const lookbackParams = versions.reduce((longest, version) => (paramsLookback(version.params) > paramsLookback(longest) ? version.params : longest), current);
  return { versions, markets, lookbackParams };
}
