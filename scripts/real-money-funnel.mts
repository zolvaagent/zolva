/**
 * The real money funnel, for the owner (read only). Counts the steps lib/funnel.ts records, newest
 * window first, so it shows where people stop between the sign-up form and a running agent.
 *
 *   npm run funnel:real-money            the last 14 days
 *   npm run funnel:real-money -- 30      the last 30 days
 *
 * Each step counts distinct people: the wallet when the step has one, else the browser's visitor id.
 * One read of funnel_events for the window (a few KB at today's traffic).
 */
import { readFileSync } from "node:fs";

import { createClient } from "@supabase/supabase-js";

const vars = Object.fromEntries(
  readFileSync(new URL("../.dev.vars", import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter((line) => /^[A-Z_]+=/.test(line))
    .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1).trim()]),
);

/** The steps in order: event, detail prefix, label. */
const STEPS: [string, string, string][] = [
  ["real_money_view", "login_prompt", "Asked to log in (logged out)"],
  ["real_money_view", "wallet_block", "Asked to log in with email or Google (browser wallet, before trading wallets)"],
  ["real_money_view", "form", "Saw the sign-up form"],
  ["real_money_step", "apply", "Sent the sign-up form"],
  ["real_money_view", "wallet_link", "Offered a trading wallet (browser wallet)"],
  ["real_money_step", "link", "Created the trading wallet (browser wallet)"],
  ["real_money_step", "prepare", "Started the signer setup"],
  ["real_money_step", "confirm", "Finished the signer setup"],
  ["launch_ok", "live", "Launched a real money agent"],
];

async function main() {
  for (const key of ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]) if (!vars[key]) throw new Error(`${key} must be set in .dev.vars`);
  const days = Number(process.argv[2] ?? 14);
  if (!Number.isFinite(days) || days <= 0) throw new Error("Days must be a positive number.");
  const db = createClient(vars.SUPABASE_URL, vars.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const { data, error } = await db
    .from("funnel_events")
    .select("event, detail, owner, visitor")
    .in("event", ["real_money_view", "real_money_step", "launch_ok"])
    .gte("created_at", since)
    .limit(10_000);
  if (error) throw new Error(error.message);

  console.log(`Real money funnel, last ${days} days (distinct wallets or visitors):\n`);
  for (const [event, prefix, label] of STEPS) {
    const people = new Set(data.filter((row) => row.event === event && (row.detail ?? "").startsWith(prefix)).map((row) => row.owner ?? `visitor ${row.visitor}`));
    console.log(`${String(people.size).padStart(5)}  ${label}`);
  }
}

main().catch((cause) => {
  console.error(cause instanceof Error ? cause.message : cause);
  process.exit(1);
});
