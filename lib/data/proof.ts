import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { replayCheck, type ReplayCheck, type StoredVerify } from "@/lib/agents/proof";

/**
 * The proof page's replay sentence: the latest stored "Verify this agent" result (agent_verify_status,
 * refreshed in rotation by the hourly tick), judged against the current time. Paper agents only.
 */
export async function loadReplayCheck(db: SupabaseClient, agentId: string, live: boolean, published: boolean): Promise<ReplayCheck> {
  // Private paper agents are not in the rotation: say so without reading anything.
  if (!live && !published) return replayCheck(null, { live, published, nowSeconds: Date.now() / 1000 });
  const { data, error } = await db
    .from("agent_verify_status")
    .select("status, hours, hours_differing, unverifiable_differing, differences, checked_at")
    .eq("agent_id", agentId)
    .maybeSingle();
  if (error) throw new Error(`Loading the replay result failed: ${error.message}`);
  const verify: StoredVerify | null = data
    ? { status: data.status, hours: data.hours, hoursDiffering: data.hours_differing, unverifiableDiffering: data.unverifiable_differing, differences: data.differences ?? [], checkedAt: data.checked_at }
    : null;
  return replayCheck(verify, { live, published, nowSeconds: Date.now() / 1000 });
}
