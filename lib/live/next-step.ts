import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { nextStepPath, type ApplicationVenue } from "./applications.ts";
import { getTrenchSettings, mayCreateTrenchAgent } from "../trench/data.ts";
import { TRENCHES_OPEN } from "../trench/open.ts";

/**
 * Where a wallet finishes its real money setup, or null when there is nothing to finish: it never
 * turned real money on (or is blocked), that kind of trading is closed right now, or a trench agent already exists. The
 * caller has already ruled out a live agent from the agents it loaded.
 *
 * Most accounts never turned it on, so they cost one single-row read with an empty answer.
 */
export async function realMoneyNextStep(db: SupabaseClient, owner: string): Promise<string | null> {
  const { data, error } = await db.from("live_applications").select("venue").eq("address", owner.toLowerCase()).eq("status", "approved").maybeSingle();
  if (error) throw new Error(`Loading the real money sign-up failed: ${error.message}`);
  if (!data) return null;
  const venue = data.venue as ApplicationVenue;

  if (venue === "trench") {
    if (!TRENCHES_OPEN) return null;
    const [settings, mine] = await Promise.all([
      getTrenchSettings(db),
      db.from("trench_agents").select("id").eq("owner", owner).is("archived_at", null).limit(1),
    ]);
    if (mine.error) throw new Error(`Loading trench agents failed: ${mine.error.message}`);
    return mayCreateTrenchAgent(settings, owner) && !mine.data.length ? nextStepPath(venue) : null;
  }

  const { data: settings } = await db.from("live_settings").select("enabled").eq("id", 1).maybeSingle();
  return settings?.enabled ? nextStepPath(venue) : null;
}
