import "server-only";

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { PrivyClient } from "@privy-io/node";
import type { SupabaseClient } from "@supabase/supabase-js";

import { anchorAgent, type NotaryContext } from "@/lib/agents/anchor-send";
import { env } from "@/lib/env";
import { createChainClient } from "@/lib/prices/onchain";

/** Agents the hourly tick anchors at most per run (each waits for its block, about a second). */
export const ANCHOR_RETRIES_PER_TICK = 3;
/** Left to the anchor sent right after the agent was made (anchorSoon) before the tick retries it. */
const RETRY_AFTER_MINUTES = 10;

/** The notary wallet's signing context from the server env, or null when the notary or the signer key is not set. */
function notaryContext(): NotaryContext | null {
  const notary = env.notary;
  const privyConfig = env.privy;
  const authorizationKey = env.privyAuthorizationKey;
  if (!notary || !privyConfig || !authorizationKey) return null;
  return {
    chain: createChainClient(env.robinhoodRpcUrl),
    privy: new PrivyClient({ appId: privyConfig.appId, appSecret: privyConfig.appSecret }),
    authorizationKey,
    walletId: notary.walletId,
    wallet: notary.address,
  };
}

/**
 * Writes a new agent's rules fingerprint on chain right after it is made (lib/agents/anchor-send.ts), in the
 * background so the Studio's response does not wait for the block. Off without the notary wallet or the
 * signer key. A failure only logs: the hourly tick retries it (anchorMissing).
 */
export function anchorSoon(db: SupabaseClient, agentId: string): void {
  const ctx = notaryContext();
  if (!ctx) return;
  const job = anchorAgent(db, ctx, agentId).then((result) => {
    if (result.status === "failed") console.error("anchor failed", agentId, result.detail ?? "");
  });
  try {
    getCloudflareContext().ctx.waitUntil(job);
  } catch {
    // No Cloudflare context (a local run): the promise still runs while the dev server lives.
  }
}

/**
 * Hourly tick step: anchors agents that have a fingerprint but no transaction yet, made more than
 * RETRY_AFTER_MINUTES ago (so the anchor sent at creation is not doubled), oldest first. Normally finds none;
 * the read uses the agents_unanchored partial index. One at a time (one nonce); stops at the first failure,
 * since an empty wallet or a stuck nonce would fail the next ones too.
 */
export async function anchorMissing(db: SupabaseClient, limit = ANCHOR_RETRIES_PER_TICK): Promise<{ anchored: number; failed: string[] } | { skipped: string }> {
  const ctx = notaryContext();
  if (!ctx) return { skipped: "notary not configured" };
  const before = new Date(Date.now() - RETRY_AFTER_MINUTES * 60_000).toISOString();
  const { data, error } = await db
    .from("agents")
    .select("id")
    .not("rules_hash", "is", null)
    .is("rules_anchor_tx", null)
    .lt("created_at", before)
    .order("created_at")
    .limit(limit);
  if (error) throw new Error(`Loading agents without an anchor failed: ${error.message}`);
  const result = { anchored: 0, failed: [] as string[] };
  for (const { id } of data as { id: string }[]) {
    const sent = await anchorAgent(db, ctx, id);
    if (sent.status === "anchored") result.anchored += 1;
    if (sent.status === "failed") {
      result.failed.push(`${id}: ${sent.detail ?? "failed"}`);
      break;
    }
  }
  return result;
}
