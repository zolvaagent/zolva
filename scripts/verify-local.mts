/**
 * Replays one published Zolva paper agent on your own computer, with this checkout's engine:
 *
 *   npm run verify:local -- <agent-id>
 *   npm run verify:local -- <agent-id> --file record.json   (a record you saved earlier)
 *   npm run verify:local -- <agent-id> --json               (the full report as JSON)
 *
 * It downloads the agent's record (GET /api/public/v1/agents/{id}/record: settings, every hour it ran with its
 * decisions, its trades and the raw candles of its markets), replays it with lib/agents/replay-bundle.ts, the same
 * function Zolva's /verify runs, and compares the result with Zolva's own /verify answer. For the exact engine
 * Zolva ran, check out the commit the record names first (the script tells you when yours differs).
 *
 * What this proves: Zolva's engine, run by you on the recorded closes, makes the recorded trades. It does not
 * prove the closes themselves; those come from the token/USDG pools on Robinhood Chain and Lighter's candles.
 *
 * Exit code 0: the replay matches. 1: it differs. 2: the agent or the record could not be read.
 */
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { replayBundle, type ReplayBundle, type VerifyReport } from "../lib/agents/replay-bundle.ts";

const args = process.argv.slice(2);
const id = args.find((arg) => /^[0-9a-f-]{36}$/i.test(arg))?.toLowerCase();
const option = (name: string) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
};
const base = (option("--base") ?? "https://zolvaagent.app").replace(/\/$/, "");
const file = option("--file");
const asJson = args.includes("--json");

if (!id) {
  console.error("Usage: npm run verify:local -- <agent-id> [--file record.json] [--json] [--base https://zolvaagent.app]");
  process.exit(2);
}

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${base}${path}`, { headers: { accept: "application/json" } });
  if (response.status === 404) throw new Error(`No published paper agent ${id} (${path} returned 404). Private and real money agents have no public record.`);
  if (!response.ok) throw new Error(`${path} returned ${response.status}`);
  return (await response.json()) as T;
}

function localCommit(): string | null {
  try {
    return execSync("git rev-parse HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return null;
  }
}

const iso = (ts: number) => `${new Date(ts * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC`;

async function main() {
  const bundle = file ? (JSON.parse(readFileSync(file, "utf8")) as ReplayBundle) : await getJson<ReplayBundle>(`/api/public/v1/agents/${id}/record`);
  if (bundle.agentId !== id) throw new Error(`The record is for agent ${bundle.agentId}, not ${id}.`);

  const started = Date.now();
  const report: VerifyReport = replayBundle(bundle);
  const seconds = ((Date.now() - started) / 1000).toFixed(1);

  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
    process.exit(report.status === "differs" ? 1 : 0);
  }

  console.log(`Agent ${id}`);
  console.log(`Record built ${bundle.builtAt}: ${bundle.runs.length} hours, ${bundle.trades.length} trades, markets ${Object.values(bundle.symbols).join(", ")}`);
  console.log(`Replayed here in ${seconds} s (${report.method === "hour_by_hour" ? "hour by hour from the recorded state" : "from the first hour on"})`);
  console.log("");
  console.log(`Result: ${report.status === "match" ? "MATCH" : report.status === "differs" ? "DIFFERS" : "NO HISTORY"}`);
  console.log(`  Hours replayed: ${report.hours}, differing: ${report.hoursDiffering}`);
  console.log(`  Trades: ${report.trades.matched} of ${report.trades.recorded} recorded trades made again (${report.trades.replay} in the replay)`);
  console.log(`  Value: replay $${report.value.replay.toFixed(2)}, recorded $${report.value.recorded.toFixed(2)} (gap ${report.value.gapPct.toFixed(4)}%)`);
  if (report.firstDifference) console.log(`  First difference: ${iso(report.firstDifference.at)}: ${report.firstDifference.detail}`);
  if (report.unverifiable) {
    console.log(`  Unverifiable hours (closes not stored with the decision): ${report.unverifiable.hours}, differing ${report.unverifiable.hoursDiffering}. They do not decide the result.`);
  }
  if (report.priceCorrections.hours) console.log(`  Hours whose candle was corrected after the agent acted: ${report.priceCorrections.hours} (replayed on the close it saw)`);

  // The engine version: a record names the commit that built it.
  const mine = localCommit();
  const theirs = bundle.engineCommit?.replace(/-dirty$/, "") ?? null;
  console.log("");
  if (!theirs) console.log("Engine: the record does not name the commit that built it.");
  else if (bundle.engineCommit?.endsWith("-dirty")) console.log(`Engine: Zolva built this record from ${theirs.slice(0, 12)} with uncommitted changes, so no public commit is exactly that engine.`);
  else if (mine === theirs) console.log(`Engine: this checkout is the commit Zolva ran (${theirs.slice(0, 12)}).`);
  else console.log(`Engine: Zolva ran ${theirs.slice(0, 12)}, this checkout is ${mine?.slice(0, 12) ?? "not a git checkout"}. For the exact engine: git checkout ${theirs}`);

  // Zolva's own answer for the same agent, for comparison (skipped for a saved record).
  if (!file) {
    try {
      const server = await getJson<{ status: string; hoursDiffering: number; trades: VerifyReport["trades"] }>(`/api/public/v1/agents/${id}/verify`);
      const same =
        server.status === report.status && server.hoursDiffering === report.hoursDiffering && server.trades.matched === report.trades.matched && server.trades.recorded === report.trades.recorded;
      console.log(`Zolva's /verify: ${server.status}, ${server.hoursDiffering} differing hours, ${server.trades.matched}/${server.trades.recorded} trades: ${same ? "the same as here" : "NOT the same as here"}.`);
      if (!same) console.log("(Both are cached up to 6 hours: a record and a /verify answer built in different hours can differ by the newest hours.)");
    } catch (cause) {
      console.log(`Zolva's /verify could not be read: ${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }
  process.exit(report.status === "differs" ? 1 : 0);
}

main().catch((cause: unknown) => {
  console.error(cause instanceof Error ? cause.message : String(cause));
  process.exit(2);
});
