import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { checkLive, describeLiveCheck, mergeLiveChecks, verifiedLive, type LiveCheck, type LiveCheckSummary, type LiveRun, type VerifiedLive } from "@/lib/agents/live-check";
import { agentParams, type AgentRow, type PositionRow } from "@/lib/agents/plan";
import type { Decision } from "@/lib/engine/engine";

import { allRows } from "./paged";
import { loadReplayVersions } from "./settings-versions";
import { loadReplaySeries } from "./verify";

export type LiveCheckReport = LiveCheckSummary & { liveSince: number; verified: VerifiedLive };

/** A running check kept next to the report, so the hourly job replays only the hours since `through`. */
export type StoredLiveState = { v: 1; liveSince: number; through: number; fullAt: number; check: LiveCheck };

/** How often the running check is thrown away and every live hour replayed again. */
export const FULL_CHECK_EVERY_SECONDS = 7 * 24 * 3600;

export type LiveCheckResult = { report: LiveCheckReport; state: StoredLiveState | null };

/**
 * Loads a real money agent's hours since it went live and runs the replay check (lib/agents/live-check.ts).
 * "Live since" is the hour of its first order that was not cancelled: before that, the dry run recorded
 * every order as cancelled and nothing reached the exchange. null when the agent is not live or has not
 * placed a real order yet.
 *
 * With `previous` (the stored running check, younger than FULL_CHECK_EVERY_SECONDS and for the same live
 * start), only the hours after previous.through are read and replayed, and added to it. Without it, every
 * live hour is (the page's first check, and once a week). That keeps the job's reads flat per agent
 * instead of growing with every hour the agent has been live (docs/real-money-users-plan.md 6a).
 */
export async function loadLiveCheck(db: SupabaseClient, agentId: string, previous: StoredLiveState | null = null, now = Date.now()): Promise<LiveCheckResult | null> {
  const { data: agent, error } = await db.from("agents").select("id, strategy, params, token_addresses, mode").eq("id", agentId).maybeSingle();
  if (error) throw new Error(`Loading the agent failed: ${error.message}`);
  if (!agent || agent.mode !== "live") return null;

  const { data: firstReal, error: firstError } = await db
    .from("executions")
    .select("decided_ts")
    .eq("agent_id", agentId)
    .neq("status", "cancelled")
    .order("decided_ts")
    .limit(1)
    .maybeSingle();
  if (firstError) throw new Error(`Loading the first live order failed: ${firstError.message}`);
  if (!firstReal) return null;
  const liveSinceIso = firstReal.decided_ts as string;
  const liveSince = Date.parse(liveSinceIso) / 1000;

  const nowSeconds = Math.floor(now / 1000);
  const running = previous && previous.v === 1 && previous.liveSince === liveSince && nowSeconds - previous.fullAt < FULL_CHECK_EVERY_SECONDS ? previous : null;
  const fromIso = running ? new Date(running.through * 1000).toISOString() : liveSinceIso;

  const runs = await allRows<{ ts: string; decisions: Decision[] | null; start_state: { cash: number; positions: PositionRow[] } | null }>((from, to) => {
    const query = db.from("agent_runs").select("ts, decisions, start_state").eq("agent_id", agentId);
    return (running ? query.gt("ts", fromIso) : query.gte("ts", fromIso)).order("ts").range(from, to);
  });
  const trades = await allRows<{ ts: string; token_address: string; side: string }>((from, to) => {
    const query = db.from("trades").select("ts, token_address, side").eq("agent_id", agentId);
    return (running ? query.gt("ts", fromIso) : query.gte("ts", fromIso)).order("ts").range(from, to);
  });

  const params = agentParams(agent as unknown as AgentRow);
  const { data: symbols } = await db.from("tokens").select("address, symbol").in("address", agent.token_addresses as string[]);
  const symbolOf = new Map(((symbols ?? []) as { address: string; symbol: string }[]).map((token) => [token.address, token.symbol]));
  const report = (check: LiveCheck): LiveCheckReport => ({ liveSince, verified: verifiedLive(check), ...describeLiveCheck(check, liveSince, (token) => symbolOf.get(token) ?? token) });

  if (!runs.length) {
    if (running) return { report: report(running.check), state: running };
    const empty = checkLive({ params, series: {}, funding: {}, startTs: 0, runs: [], trades: [] });
    return { report: report(empty), state: null };
  }

  const first = Date.parse(runs[0].ts) / 1000;
  const last = Date.parse(runs[runs.length - 1].ts) / 1000;
  // Settings in force each hour (agent_settings_versions): a change of sizing must not turn earlier hours into differences.
  const { versions, markets, lookbackParams } = await loadReplayVersions(db, agentId, params, agent.token_addresses as string[]);
  const { startTs, series, funding, openInterest } = await loadReplaySeries(db, markets, lookbackParams, first, last);
  const liveRuns: LiveRun[] = runs.map((run) => ({ ts: Date.parse(run.ts) / 1000, decisions: run.decisions ?? [], startState: run.start_state ?? null }));
  const added = checkLive({
    params,
    versions,
    series,
    funding,
    openInterest,
    startTs,
    runs: liveRuns,
    trades: trades.map((trade) => ({ ts: Date.parse(trade.ts) / 1000, token: trade.token_address, side: trade.side })),
  });
  const check = running ? mergeLiveChecks(running.check, added) : added;
  return { report: report(check), state: { v: 1, liveSince, through: last, fullAt: running ? running.fullAt : nowSeconds, check } };
}

/**
 * The tick's job, once an hour: run the live check for every real money agent and store the report
 * (agent_live_checks), so agent and proof pages read one small row instead of the agent's whole history.
 * Each agent's running check is stored next to it, so only the new hour is read (see loadLiveCheck).
 * Best effort: a failure is returned, never thrown.
 */
export async function refreshLiveChecks(db: SupabaseClient): Promise<{ checked: number; failed: string[] }> {
  const { data: agents, error } = await db.from("agents").select("id").eq("mode", "live");
  if (error) return { checked: 0, failed: [`listing live agents: ${error.message}`] };
  const ids = ((agents ?? []) as { id: string }[]).map((agent) => agent.id);
  if (!ids.length) return { checked: 0, failed: [] };
  const { data: stored } = await db.from("agent_live_checks").select("agent_id, state").in("agent_id", ids);
  const stateOf = new Map(((stored ?? []) as { agent_id: string; state: StoredLiveState | null }[]).map((row) => [row.agent_id, row.state]));
  const failed: string[] = [];
  let checked = 0;
  for (const id of ids) {
    try {
      const previous = stateOf.get(id) ?? null;
      const result = await loadLiveCheck(db, id, previous);
      if (!result) continue;
      // Nothing new since the stored check: leave the row as it is.
      if (previous && result.state === previous) continue;
      const { error: saveError } = await db.from("agent_live_checks").upsert({ agent_id: id, report: result.report, state: result.state, checked_at: new Date().toISOString() });
      if (saveError) throw new Error(saveError.message);
      checked += 1;
    } catch (cause) {
      failed.push(`${id}: ${cause instanceof Error ? cause.message.slice(0, 160) : "unknown error"}`);
    }
  }
  return { checked, failed };
}

/** The stored live check for an agent page (refreshed hourly by the tick); null before the first one. */
export async function storedLiveCheck(db: SupabaseClient, agentId: string): Promise<LiveCheckReport | null> {
  const { data, error } = await db.from("agent_live_checks").select("report").eq("agent_id", agentId).maybeSingle();
  if (error) throw new Error(`Loading the live check failed: ${error.message}`);
  return data ? (data.report as LiveCheckReport) : null;
}
