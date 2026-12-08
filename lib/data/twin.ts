import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { describeChange, type SettingsVersionRow } from "@/lib/agents/settings-versions";
import { compareTwins, type TwinComparison } from "@/lib/agents/twin";
import { storedLiveCheck } from "@/lib/data/live-check";
import { loadSettingsVersions } from "@/lib/data/settings-versions";

export type TwinView = {
  paper: { id: string; name: string };
  live: { id: string; name: string };
  comparison: TwinComparison | null;
  /** Changes to the live twin's settings after it started (version 2 on), so a gap from different sizing is explained. */
  liveChanges: { version: number; validFrom: string; changes: string[] }[];
};

type AgentLink = { id: string; name: string; mode: string; params: Record<string, unknown> };

/**
 * The paper and live twin comparison for the proof page, or null when the agent has no published twin. A live
 * agent names its paper twin in params.twin_of; a paper agent's live twin is found by that link (a scan of the
 * small agents table returning at most one row). The runs are both twins' hourly values since the live twin went
 * live (about 9 KB a month: ts and equity only), plus the live twin's settings versions (a primary key read).
 */
export async function loadTwin(
  db: SupabaseClient,
  agent: AgentLink,
  options: { liveSince?: number | null; liveVersions?: SettingsVersionRow[]; symbolOf?: (address: string) => string } = {},
): Promise<TwinView | null> {
  const live = agent.mode === "live";
  const twinOf = typeof agent.params.twin_of === "string" ? agent.params.twin_of : null;
  if (live && !twinOf) return null;

  const query = db.from("agents").select("id, name, mode").not("published_at", "is", null).limit(1);
  const { data: other, error } = await (live ? query.eq("id", twinOf as string).eq("mode", "paper") : query.eq("params->>twin_of", agent.id).eq("mode", "live")).maybeSingle();
  if (error) throw new Error(`Loading the twin failed: ${error.message}`);
  if (!other) return null;

  const paper = live ? { id: other.id as string, name: other.name as string } : { id: agent.id, name: agent.name };
  const liveAgent = live ? { id: agent.id, name: agent.name } : { id: other.id as string, name: other.name as string };

  const [liveSince, liveVersions] = await Promise.all([
    options.liveSince !== undefined ? Promise.resolve(options.liveSince) : storedLiveCheck(db, liveAgent.id).then((report) => report?.liveSince ?? null),
    options.liveVersions ?? loadSettingsVersions(db, liveAgent.id),
  ]);

  const symbolOf = options.symbolOf ?? ((address: string) => address);
  const liveChanges = liveVersions.slice(1).map((row, i) => ({ version: row.version, validFrom: row.valid_from, changes: describeChange(liveVersions[i], row, symbolOf) }));

  if (liveSince === null) return { paper, live: liveAgent, comparison: null, liveChanges };

  const sinceIso = new Date(liveSince * 1000).toISOString();
  const runsOf = async (agentId: string) => {
    const { data, error: runsError } = await db.from("agent_runs").select("ts, equity").eq("agent_id", agentId).gte("ts", sinceIso).order("ts").limit(5000);
    if (runsError) throw new Error(`Loading the twin's runs failed: ${runsError.message}`);
    return (data ?? []).map((run) => ({ ts: Date.parse(run.ts) / 1000, equity: Number(run.equity) }));
  };
  const [paperRuns, liveRuns] = await Promise.all([runsOf(paper.id), runsOf(liveAgent.id)]);
  return { paper, live: liveAgent, comparison: compareTwins(paperRuns, liveRuns, liveSince), liveChanges };
}
