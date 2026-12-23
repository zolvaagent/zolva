/**
 * Real money sign-ups (lib/live/applications.ts), for the owner. Since 2026-12-23 the form switches a
 * wallet on by itself, so this is mostly for blocking a wallet (reject) and undoing that (approve).
 *
 *   npm run live:applications                      list pending rows (read only; normally none)
 *   npm run live:approve -- <wallet> [--note "…"]   unblock one wallet
 *   npm run live:reject -- <wallet> [--note "…"]    block one wallet
 *
 * A blocked wallet gets no signer setup and no new live agents, and the form cannot undo it. Agents it
 * already runs keep running until paused. Every cap in live_settings applies to everyone.
 */
import { readFileSync } from "node:fs";

import { createClient } from "@supabase/supabase-js";

const vars = Object.fromEntries(
  readFileSync(new URL("../.dev.vars", import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter((line) => /^[A-Z_]+=/.test(line))
    .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1).trim()]),
);

const [command, wallet] = process.argv.slice(2);
const noteIndex = process.argv.indexOf("--note");
const note = noteIndex === -1 ? null : (process.argv[noteIndex + 1] ?? null);

async function main() {
  for (const key of ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]) if (!vars[key]) throw new Error(`${key} must be set in .dev.vars`);
  const db = createClient(vars.SUPABASE_URL, vars.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

  if (command === "list") {
    const { data, error } = await db
      .from("live_applications")
      .select("address, residence, ip_country, venue, capital_usd, contact, note, created_at")
      .eq("status", "pending")
      .order("created_at");
    if (error) throw new Error(error.message);
    if (!data.length) return console.log("No pending applications.");
    for (const row of data) {
      const ip = row.ip_country && row.ip_country !== row.residence ? ` (IP ${row.ip_country})` : "";
      console.log(`${row.created_at.slice(0, 16)}  ${row.address}  ${row.residence}${ip}  ${row.venue}  $${row.capital_usd}${row.contact ? `  ${row.contact}` : ""}`);
      if (row.note) console.log(`    note: ${row.note}`);
    }
    return;
  }

  if (command !== "approve" && command !== "reject") throw new Error("Usage: live-applications.mts list | approve <wallet> | reject <wallet> [--note text]");
  const address = String(wallet ?? "").toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(address)) throw new Error("Give the full wallet address.");
  const { data, error } = await db
    .from("live_applications")
    .update({ status: command === "approve" ? "approved" : "rejected", decided_at: new Date().toISOString(), decision_note: note?.slice(0, 300) ?? null })
    .eq("address", address)
    .select("address, status, residence, venue");
  if (error) throw new Error(error.message);
  if (!data.length) throw new Error(`${address} has not applied.`);
  console.log(`${data[0].address}: ${data[0].status} (${data[0].residence}, ${data[0].venue})`);
}

main().catch((cause) => {
  console.error(cause instanceof Error ? cause.message : cause);
  process.exit(1);
});
