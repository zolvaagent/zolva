import { NextResponse, type NextRequest } from "next/server";

import { env } from "@/lib/env";
import { secretsMatch } from "@/lib/secrets";
import { runActiveAgents } from "@/lib/agents/runner";
import type { AgentHourAlert } from "@/lib/agents/telegram-alerts";
import { sendAgentAlerts } from "@/lib/agents/telegram-send";
import { clearMarketCache, latestCandleTime, loadRunnerMarket, RUNNER_MARKET_HOURS, writeMarketSnapshots, type Market, type RunnerMarket, type RunnerMarketSource } from "@/lib/data/market";
import { anchorMissing } from "@/lib/data/anchor";
import { answerValidations } from "@/lib/data/erc8004-validation";
import { refreshLiveChecks } from "@/lib/data/live-check";
import { refreshVerifyStatuses } from "@/lib/data/verify-status";
import { getCloudflareContext } from "@opennextjs/cloudflare";

import { runGuardians } from "@/lib/guardian/runner";
import { runLighterAgents, type LighterBinding, type PerpsLiveResult } from "@/lib/live/perps-runner";
import { runLiveAgents, type LiveResult } from "@/lib/live/runner";
import { hourlyMembershipUpkeep } from "@/lib/membership";
import { recordOctioPremiums } from "@/lib/octio-record";
import { ingestLatestCandles } from "@/lib/prices/ingest";
import { db } from "@/lib/supabase";

/**
 * The hourly heartbeat. Supabase pg_cron calls this a few minutes past every
 * hour with the shared secret in `x-cron-secret`.
 *
 * 1. Records the hour that just ended from on-chain pool prices (and fills
 *    any hour missed in the last day), then repairs two tokens' candles from
 *    GeckoTerminal when it lets us (never a close an agent already acted on).
 * 2. Runs every active agent on the new hour (atomic, at most once per hour).
 * 3. Re-checks a few public agents with Verify for the README badge (best effort).
 */
export async function POST(request: NextRequest) {
  if (!secretsMatch(request.headers.get("x-cron-secret"), env.cronSecret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const client = db();
  const startedAt = Date.now();
  const ingest = await ingestLatestCandles(client);
  clearMarketCache();
  // Octio premium pilot (log only, docs/outreach-octio.md): read in the background after the closes are
  // stored. waitUntil keeps it from delaying the response, and nothing in it can fail the tick.
  try {
    getCloudflareContext().ctx.waitUntil(
      recordOctioPremiums(client, ingest.snapshotHour).then(
        (result) => console.log("octio pilot", JSON.stringify(result)),
        (cause: unknown) => console.error("octio pilot failed", cause instanceof Error ? cause.message : "unknown error"),
      ),
    );
  } catch {
    // No Cloudflare context (a local run): the pilot is a Worker-only job.
  }
  // The backup caller (pg_cron, two minutes after Cloudflare's cron) finds the hour already run: then it skips the
  // runners, Verify and the live check, which are what read the most from the database (egress, 2026-12-06).
  const latestHour = await latestCandleTime(client).catch(() => null);
  const hourDone = latestHour !== null && (await agentsBehind(client, latestHour)) === 0;
  // One price load for all three runners, read on first use (loadRunnerMarket: recent hours fresh, older cached).
  let marketSource: RunnerMarketSource | null = null;
  let shared: Promise<Market> | null = null;
  // The raw rows behind it, kept for the page snapshots below (an object, so the closure's write is visible).
  const loaded: { value: RunnerMarket | null } = { value: null };
  const runnerMarket = () =>
    (shared ??= loadRunnerMarket(client, RUNNER_MARKET_HOURS).then((result) => {
      marketSource = result.source;
      loaded.value = result;
      return result.market;
    }));
  const spotMarket = async () => {
    const market = await runnerMarket();
    return { ...market, tokens: market.tokens.filter((token) => token.venue !== "lighter") };
  };
  const skipped = { skipped: "hour already run" };
  // Agents still run if the prices failed: they simply see no new hour.
  // Each runner reports the hour it just wrote, for Telegram alerts (sent after the agents, below).
  const hourAlerts: AgentHourAlert[] = [];
  const onAlert = (alert: AgentHourAlert) => void hourAlerts.push(alert);
  const agents = hourDone ? { agents: 0, hoursWritten: 0, hoursSkipped: 0, failed: [], copilot: [] } : await runActiveAgents(client, runnerMarket, onAlert);
  // Real money agents, after the paper ones. Off unless live_settings.enabled; a failure here
  // never stops the paper agents or the prices.
  let live: LiveResult | { error: string } | typeof skipped = skipped;
  try {
    if (!hourDone) live = await runLiveAgents(client, spotMarket, onAlert);
  } catch (cause) {
    live = { error: cause instanceof Error ? cause.message : String(cause) };
  }
  // Real money perps on Lighter (owner only). Off unless live trading is on and the LIGHTER service
  // binding (the zolva-lighter Worker) and its token are set. Never stops anything above.
  let perps: PerpsLiveResult | { error: string } | typeof skipped = skipped;
  try {
    const binding = (getCloudflareContext().env as unknown as { LIGHTER?: LighterBinding }).LIGHTER ?? null;
    if (!hourDone) perps = await runLighterAgents(client, binding, env.lighterInternalToken, { market: runnerMarket, onAlert });
  } catch (cause) {
    perps = { error: cause instanceof Error ? cause.message : String(cause) };
  }
  // Telegram alerts for the agents' trades and vetoes this hour. Only the run that wrote an hour reports it,
  // so the backup tick never sends the same alert twice. Best effort, never throws.
  const agentAlerts = await sendAgentAlerts(client, hourAlerts);
  // Page price snapshots in KV, cut from the rows the runners just read: no extra database read. Best effort.
  const snapshots = loaded.value
    ? await writeMarketSnapshots(loaded.value.rows, loaded.value.latest).catch((cause: unknown) => ({ error: cause instanceof Error ? cause.message.slice(0, 200) : String(cause) }))
    : skipped;
  // GeckoTerminal problems are warnings only; on-chain prices are what agents need.
  // ZOLVA holder tiers: the hourly price for the 7 day average, and stale balance reads. Best effort.
  const membership = await hourlyMembershipUpkeep(client, Math.floor(Date.now() / 3_600_000) * 3600).catch((cause: unknown) => ({
    price: null,
    refreshed: 0,
    note: cause instanceof Error ? cause.message : String(cause),
  }));
  // Wallet Guardian: stop loss and take profit alerts on users' own holdings. Read only, best effort,
  // after the agents so it never delays them.
  const guardian = await runGuardians(client).catch((cause: unknown) => ({ error: cause instanceof Error ? cause.message.slice(0, 200) : String(cause) }));
  // README badge: re-check a few public agents with Verify, oldest result first. Best effort, last, so it
  // never delays prices or agents.
  const verify = hourDone ? skipped : await refreshVerifyStatuses(client).catch((cause: unknown) => ({ error: cause instanceof Error ? cause.message : String(cause) }));
  // Real money replay check for the agent and proof pages (agent_live_checks). Best effort, after everything else.
  const liveChecks = hourDone ? skipped : await refreshLiveChecks(client).catch((cause: unknown) => ({ error: cause instanceof Error ? cause.message : String(cause) }));
  // Rules fingerprints whose on-chain anchor failed when the agent was made (lib/data/anchor.ts). Best effort, last.
  const anchors = hourDone ? skipped : await anchorMissing(client).catch((cause: unknown) => ({ error: cause instanceof Error ? cause.message.replace(/https?:\/\/\S+/g, "[url]").slice(0, 200) : String(cause) }));
  // ERC-8004 validation requests to the notary wallet (lib/data/erc8004-validation.ts). Best effort, after the anchors.
  const validations = hourDone ? skipped : await answerValidations(client).catch((cause: unknown) => ({ error: cause instanceof Error ? cause.message.replace(/https?:\/\/\S+/g, "[url]").slice(0, 200) : String(cause) }));
  const liveOk = "skipped" in live || (!("error" in live) && live.failed.length === 0);
  const perpsOk = "skipped" in perps || (!("error" in perps) && perps.failed.length === 0);
  const ok = ingest.failed.length === 0 && agents.failed.length === 0 && liveOk && perpsOk;
  return NextResponse.json({ ok, durationMs: Date.now() - startedAt, ingest, hourDone, marketSource, snapshots, agents, live, perps, agentAlerts, membership, guardian, verify, liveChecks, anchors, validations }, { status: ok ? 200 : 502 });
}


/** Active paper and live agents that have not run the newest stored hour yet (the backup tick's check). */
async function agentsBehind(client: ReturnType<typeof db>, latestHour: number): Promise<number> {
  const { count, error } = await client
    .from("agents")
    .select("id", { count: "exact", head: true })
    .eq("status", "active")
    .in("mode", ["paper", "live"])
    .or(`last_run_ts.is.null,last_run_ts.lt.${new Date(latestHour * 1000).toISOString()}`);
  // Unknown counts as behind: the runners then do their own atomic checks, as before.
  return error ? 1 : (count ?? 1);
}
