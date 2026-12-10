/**
 * Adds the ERC-8004 validation rule to the notary wallet's Privy policy (lib/agents/anchor.ts
 * notaryPolicyRules, docs/erc8004-validation.md). Owner's yes needed before --apply: it changes a security
 * control. The new rule allows only value 0 validationResponse calls on the Validation Registry on Robinhood
 * Chain; the anchor rule (value 0 to itself) stays as it is.
 *
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/notary-validator-policy.mts          (prints the rules)
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/notary-validator-policy.mts --apply  (updates the policy)
 *
 * Reads PRIVY_* and NOTARY_WALLET from .dev.vars, or from the file after --vars <path> (the notary was set up
 * in .tmp/deploy-main). Prints rule names only, never a key. Sends no transaction.
 */
import { readFileSync } from "node:fs";

import { PrivyClient } from "@privy-io/node";

import { notaryPolicyRules } from "../lib/agents/anchor.ts";

const varsAt = process.argv.indexOf("--vars");
const varsFile = varsAt > 0 ? process.argv[varsAt + 1] : new URL("../.dev.vars", import.meta.url);
const vars = Object.fromEntries(
  readFileSync(varsFile, "utf8")
    .split(/\r?\n/)
    .filter((line) => /^[A-Z_]+=/.test(line))
    .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1).trim()]),
);

async function main() {
  for (const key of ["PRIVY_APP_ID", "PRIVY_APP_SECRET", "PRIVY_AUTHORIZATION_KEY", "PRIVY_NOTARY_POLICY_ID", "NOTARY_WALLET"]) if (!vars[key]) throw new Error(`${key} must be set in .dev.vars`);
  const rules = notaryPolicyRules(vars.NOTARY_WALLET);
  console.log(`notary ${vars.NOTARY_WALLET}, rules:`);
  for (const rule of rules) console.log(`- ${rule.name}: ${rule.conditions.map((c) => `${c.field} ${c.operator} ${c.value}`).join(", ")}`);
  if (!process.argv.includes("--apply")) {
    console.log("dry run; pass --apply to update the policy");
    return;
  }
  const privy = new PrivyClient({ appId: vars.PRIVY_APP_ID, appSecret: vars.PRIVY_APP_SECRET });
  const before = await privy.policies().get(vars.PRIVY_NOTARY_POLICY_ID);
  console.log(`policy before: ${before.rules.map((rule) => rule.name).join(" | ")}`);
  const after = await privy.policies().update(vars.PRIVY_NOTARY_POLICY_ID, {
    // The SDK types each condition as a union; the rule objects follow it field for field.
    rules: rules as never,
    authorization_context: { authorization_private_keys: [vars.PRIVY_AUTHORIZATION_KEY] },
  });
  console.log(`policy after: ${after.rules.map((rule) => rule.name).join(" | ")}`);
}

main().catch((cause) => {
  console.error(cause instanceof Error ? cause.message.replace(/https?:\/\/\S+/g, "[url]") : cause);
  process.exit(1);
});
