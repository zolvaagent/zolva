import "server-only";

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { PrivyClient } from "@privy-io/node";
import type { SupabaseClient } from "@supabase/supabase-js";

import { anchorAgent } from "@/lib/agents/anchor-send";
import { env } from "@/lib/env";
import { createChainClient } from "@/lib/prices/onchain";

/**
 * Writes a new agent's rules fingerprint on chain right after it is made (lib/agents/anchor-send.ts), in the
 * background so the Studio's response does not wait for the block. Off without the notary wallet or the
 * signer key. A failure only logs: scripts/anchor-fingerprints.mts sends what is missing.
 */
export function anchorSoon(db: SupabaseClient, agentId: string): void {
  const notary = env.notary;
  const privyConfig = env.privy;
  const authorizationKey = env.privyAuthorizationKey;
  if (!notary || !privyConfig || !authorizationKey) return;
  const job = anchorAgent(
    db,
    {
      chain: createChainClient(env.robinhoodRpcUrl),
      privy: new PrivyClient({ appId: privyConfig.appId, appSecret: privyConfig.appSecret }),
      authorizationKey,
      walletId: notary.walletId,
      wallet: notary.address,
    },
    agentId,
  ).then((result) => {
    if (result.status === "failed") console.error("anchor failed", agentId, result.detail ?? "");
  });
  try {
    getCloudflareContext().ctx.waitUntil(job);
  } catch {
    // No Cloudflare context (a local run): the promise still runs while the dev server lives.
  }
}
