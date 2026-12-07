/**
 * Creates Zolva's notary wallet for rules fingerprints on chain (lib/agents/anchor.ts). Owner's yes 2026-12-07.
 *
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/notary-setup.mts
 *
 * 1. A Privy server wallet owned by Zolva's existing signer (PRIVY_SIGNER_ID), so the same authorization key
 *    signs for it. No new private key is made or stored.
 * 2. A policy for it: only value 0 transactions to itself on chain 4663 (notaryPolicyRules), attached to the
 *    wallet. The signer cannot send its ETH anywhere.
 * Saves PRIVY_NOTARY_WALLET_ID, NOTARY_WALLET and PRIVY_NOTARY_POLICY_ID in .dev.vars and prints the address
 * (public) for the owner to fund with a little ETH for gas. Does nothing if NOTARY_WALLET is already set.
 * Costs nothing; sends no transaction.
 */
import { readFileSync, writeFileSync } from "node:fs";

import { PrivyClient } from "@privy-io/node";

import { notaryPolicyRules } from "../lib/agents/anchor.ts";

const DEV_VARS = new URL("../.dev.vars", import.meta.url);
const vars = Object.fromEntries(
  readFileSync(DEV_VARS, "utf8")
    .split(/\r?\n/)
    .filter((line) => /^[A-Z_]+=/.test(line))
    .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1).trim()]),
);

/** Sets KEY=value in .dev.vars, replacing an existing line. */
function saveVar(key: string, value: string) {
  const current = readFileSync(DEV_VARS, "utf8");
  const line = `${key}=${value}`;
  const next = new RegExp(`^${key}=.*$`, "m").test(current) ? current.replace(new RegExp(`^${key}=.*$`, "m"), line) : `${current.trimEnd()}\n${line}\n`;
  writeFileSync(DEV_VARS, next);
}

async function main() {
  if (vars.NOTARY_WALLET && vars.PRIVY_NOTARY_POLICY_ID) {
    console.log(`notary wallet exists: ${vars.NOTARY_WALLET}`);
    return;
  }
  for (const key of ["PRIVY_APP_ID", "PRIVY_APP_SECRET", "PRIVY_SIGNER_ID", "PRIVY_AUTHORIZATION_KEY"]) if (!vars[key]) throw new Error(`${key} must be set in .dev.vars`);
  const privy = new PrivyClient({ appId: vars.PRIVY_APP_ID, appSecret: vars.PRIVY_APP_SECRET });

  // A wallet made by an earlier run that stopped before its policy is reused.
  const wallet = vars.PRIVY_NOTARY_WALLET_ID ? await privy.wallets().get(vars.PRIVY_NOTARY_WALLET_ID) : await privy.wallets().create({ chain_type: "ethereum", owner_id: vars.PRIVY_SIGNER_ID });
  const address = wallet.address.toLowerCase();
  saveVar("PRIVY_NOTARY_WALLET_ID", wallet.id);
  saveVar("NOTARY_WALLET", address);
  console.log(`wallet: ${address} (Privy ${wallet.id}), owned by the Zolva signer: ${wallet.owner_id === vars.PRIVY_SIGNER_ID}`);

  const policy = await privy.policies().create({
    version: "1.0",
    chain_type: "ethereum",
    name: "Zolva notary",
    // The SDK types each condition as a union; the rule objects follow it field for field.
    rules: notaryPolicyRules(address) as never,
  });
  saveVar("PRIVY_NOTARY_POLICY_ID", policy.id);
  await privy.wallets().update(wallet.id, { policy_ids: [policy.id], authorization_context: { authorization_private_keys: [vars.PRIVY_AUTHORIZATION_KEY] } });
  const check = await privy.wallets().get(wallet.id);
  console.log(`policy ${policy.id} attached: ${(check.policy_ids ?? []).includes(policy.id)}`);
}

main().catch((cause) => {
  console.error(cause instanceof Error ? cause.message.replace(/https?:\/\/\S+/g, "[url]") : cause);
  process.exit(1);
});
