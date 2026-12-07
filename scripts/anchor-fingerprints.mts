/**
 * Writes agents' rules fingerprints on Robinhood Chain from the notary wallet (lib/agents/anchor-send.ts).
 * Owner's yes 2026-12-07: one test transaction first, then the backfill of every agent with a hash.
 *
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/anchor-fingerprints.mts --agent <id>
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/anchor-fingerprints.mts --all [--limit 20] [--write]
 *
 * --agent sends for one agent. --all lists every agent with a hash and no anchor, oldest first, and sends only
 * with --write. One transaction at a time (one nonce), each about $0.0007 of gas. Agents already anchored
 * are skipped, so it can be run again after a failure.
 */
import { readFileSync } from "node:fs";

import { PrivyClient } from "@privy-io/node";
import { createClient } from "@supabase/supabase-js";
import { formatEther, type Hex } from "viem";

import { anchorAgent, type NotaryContext } from "../lib/agents/anchor-send.ts";
import { EXPLORER_URL } from "../lib/chain.ts";
import { createChainClient } from "../lib/prices/onchain.ts";

const vars = Object.fromEntries(
  readFileSync(new URL("../.dev.vars", import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter((line) => /^[A-Z_]+=/.test(line))
    .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1).trim()]),
);

function arg(name: string): string | null {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? null : (process.argv[index + 1] ?? null);
}

async function main() {
  for (const key of ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "ROBINHOOD_RPC_URL", "PRIVY_APP_ID", "PRIVY_APP_SECRET", "PRIVY_AUTHORIZATION_KEY", "PRIVY_NOTARY_WALLET_ID", "NOTARY_WALLET"]) {
    if (!vars[key]) throw new Error(`${key} must be set in .dev.vars`);
  }
  const db = createClient(vars.SUPABASE_URL, vars.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const ctx: NotaryContext = {
    chain: createChainClient(vars.ROBINHOOD_RPC_URL),
    privy: new PrivyClient({ appId: vars.PRIVY_APP_ID, appSecret: vars.PRIVY_APP_SECRET }),
    authorizationKey: vars.PRIVY_AUTHORIZATION_KEY,
    walletId: vars.PRIVY_NOTARY_WALLET_ID,
    wallet: vars.NOTARY_WALLET as Hex,
  };
  const balance = await ctx.chain.getBalance({ address: ctx.wallet });
  console.log(`notary ${ctx.wallet}: ${formatEther(balance)} ETH`);

  const one = arg("agent");
  let ids: string[];
  if (one) ids = [one];
  else if (process.argv.includes("--all")) {
    const limit = Number(arg("limit") ?? 200);
    const { data, error } = await db.from("agents").select("id").not("rules_hash", "is", null).is("rules_anchor_tx", null).order("created_at").limit(limit);
    if (error) throw new Error(error.message);
    ids = data.map((row) => row.id);
    console.log(`${ids.length} agents without an anchor`);
    if (!process.argv.includes("--write")) return;
  } else throw new Error("Pass --agent <id> or --all [--limit N] [--write]");

  let anchored = 0;
  for (const id of ids) {
    const result = await anchorAgent(db, ctx, id);
    if (result.status === "anchored") anchored++;
    console.log(`${id} ${result.status}${result.tx ? ` ${EXPLORER_URL}/tx/${result.tx}` : ""}${result.detail ? ` (${result.detail})` : ""}`);
    // Stop on a failure: a stuck nonce or an empty wallet would fail every next one too.
    if (result.status === "failed") break;
  }
  console.log(`anchored ${anchored} of ${ids.length}; notary now ${formatEther(await ctx.chain.getBalance({ address: ctx.wallet }))} ETH`);
}

main().catch((cause) => {
  console.error(cause instanceof Error ? cause.message.replace(/https?:\/\/\S+/g, "[url]") : cause);
  process.exit(1);
});
