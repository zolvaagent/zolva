/**
 * Replays one published Zolva paper agent on your own computer, with this checkout's engine:
 *
 *   npm run verify:local -- <agent-id>
 *   npm run verify:local -- <agent-id> --file record.json   (a record you saved earlier)
 *   npm run verify:local -- <agent-id> --json               (the full report as JSON)
 *   npm run verify:local -- <agent-id> --prices             (also rebuild the newest 48 hours of closes from the chain)
 *   npm run verify:local -- <agent-id> --prices --hours 500 --rpc <your RPC URL>   (--hours all: every hour; slow)
 *
 * It downloads the agent's record (GET /api/public/v1/agents/{id}/record: settings, every hour it ran with its
 * decisions, its trades and the raw candles of its markets), replays it with lib/agents/replay-bundle.ts, the same
 * function Zolva's /verify runs, and compares the result with Zolva's own /verify answer. For the exact engine
 * Zolva ran, check out the commit the record names first (the script tells you when yours differs).
 *
 * What this proves: Zolva's engine, run by you on the recorded closes, makes the recorded trades. With --prices it
 * also rebuilds each recorded close from the pool's Swap logs on Robinhood Chain (lib/agents/price-check.ts): the
 * block Zolva says it read is checked to be the last block before the hour ended, and the pool price at that block
 * must equal the close. Lighter perps candles are not on Robinhood Chain and are not checked.
 *
 * Exit code 0: the replay matches. 1: it differs. 2: the agent or the record could not be read.
 */
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

import {
  boundaryHolds,
  closesAtBoundaries,
  samePrice,
  summarize,
  swapFilter,
  type ChainSources,
  type HourCheck,
  type SwapLog,
} from "../lib/agents/price-check.ts";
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
const checkPrices = args.includes("--prices");
const rpcUrl = option("--rpc") ?? "https://rpc.mainnet.chain.robinhood.com";
// Busy pools have hundreds of thousands of swaps a day, so --prices checks the newest 48 hours unless told otherwise.
const DEFAULT_PRICE_HOURS = 48;
const hoursOption = option("--hours");
const lastHours = hoursOption === "all" ? null : hoursOption ? Number(hoursOption) : DEFAULT_PRICE_HOURS;

if (!id) {
  console.error("Usage: npm run verify:local -- <agent-id> [--file record.json] [--json] [--prices [--hours N|all] [--rpc URL]] [--base https://zolvaagent.app]");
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
  let pricesDiffer = false;
  if (checkPrices) pricesDiffer = await priceCheck(bundle);
  process.exit(report.status === "differs" || pricesDiffer ? 1 : 0);
}

// ---- --prices: rebuild the closes from Robinhood Chain ----

let rpcCalls = 0;
type RpcRequest = { method: string; params: unknown[] };

/** An error the RPC answered with (bad request, too many results): retrying the same request will not help. */
class RpcError extends Error {}

/**
 * JSON-RPC; network failures are retried, RPC errors are not. A list is sent as one batch request (one by one if the
 * RPC refuses batches).
 */
async function rpc<T>(requests: RpcRequest[]): Promise<T[]> {
  type Reply = { id: number; result?: T; error?: { message: string } };
  let json: Reply | Reply[] | null = null;
  for (let attempt = 0; json === null; attempt++) {
    try {
      rpcCalls += 1;
      const body = requests.map((request, index) => ({ jsonrpc: "2.0", id: index, ...request }));
      const response = await fetch(rpcUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(requests.length === 1 ? body[0] : body), signal: AbortSignal.timeout(30_000) });
      if (response.status === 429 || response.status >= 500) throw new Error(`HTTP ${response.status}`);
      json = (await response.json()) as Reply | Reply[];
    } catch (cause) {
      if (attempt >= 5) throw cause;
      await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
    }
  }
  if (requests.length > 1 && !Array.isArray(json)) {
    const one: T[] = [];
    for (const request of requests) one.push((await rpc<T>([request]))[0]);
    return one;
  }
  const list = Array.isArray(json) ? json : [json];
  const failed = list.find((item) => item.error);
  if (failed) throw new RpcError(failed.error!.message);
  return list.sort((a, b) => a.id - b.id).map((item) => item.result as T);
}

const hex = (value: number) => `0x${value.toString(16)}`;

/** Every Swap log of one pool in [from, to], in chunks small enough for the RPC's result cap. */
async function swapLogs(filter: { address: string; topics: string[] }, from: number, to: number): Promise<SwapLog[]> {
  const logs: SwapLog[] = [];
  let chunk = 200_000;
  for (let start = from; start <= to; ) {
    const end = Math.min(to, start + chunk - 1);
    try {
      const [page] = await rpc<{ blockNumber: string; logIndex: string; data: string }[]>([{ method: "eth_getLogs", params: [{ ...filter, fromBlock: hex(start), toBlock: hex(end) }] }]);
      for (const log of page) logs.push({ blockNumber: Number(log.blockNumber), logIndex: Number(log.logIndex), data: log.data });
      start = end + 1;
      process.stderr.write(`\r  ${logs.length} swaps read...`);
    } catch (cause) {
      // Too many results for the range: ask for a smaller one.
      if (!(cause instanceof RpcError) || chunk <= 500) throw cause;
      chunk = Math.max(500, Math.floor(chunk / 4));
    }
  }
  process.stderr.write("\r");
  return logs;
}

async function priceCheck(bundle: ReplayBundle): Promise<boolean> {
  console.log("");
  console.log(`Prices: rebuilding the recorded closes from Robinhood Chain (${rpcUrl === "https://rpc.mainnet.chain.robinhood.com" ? "public RPC" : "your RPC"})`);
  const sources = await getJson<ChainSources>(`/api/public/v1/agents/${id}/chain`);
  if (sources.from === null || sources.to === null) {
    console.log("  No hours to check.");
    return false;
  }
  const blockOf = new Map(sources.blocks);
  const firstHour = lastHours ? Math.max(sources.from, sources.to - (lastHours - 1) * 3600) : sources.from;

  // 1. Every stored block must be the last block before its hour ended (its time and the next block's).
  const hours = sources.blocks.map(([hour]) => hour).filter((hour) => hour >= firstHour && hour <= sources.to!);
  const goodBlock = new Map<number, boolean>();
  for (let index = 0; index < hours.length; index += 50) {
    const slice = hours.slice(index, index + 50);
    const requests = slice.flatMap((hour) => [blockOf.get(hour)!, blockOf.get(hour)! + 1].map((block) => ({ method: "eth_getBlockByNumber", params: [hex(block), false] })));
    const blocks = await rpc<{ timestamp: string } | null>(requests);
    slice.forEach((hour, i) => {
      const [at, next] = [blocks[2 * i], blocks[2 * i + 1]];
      goodBlock.set(hour, Boolean(at && next && boundaryHolds(hour, Number(at.timestamp), Number(next.timestamp))));
    });
    process.stderr.write(`\r  ${Math.min(index + 50, hours.length)} of ${hours.length} hour blocks checked...`);
  }
  process.stderr.write("\r");

  // 2. Each market's close at those blocks, from its Swap logs.
  const checks: HourCheck[] = [];
  const blockNumbers = hours.map((hour) => blockOf.get(hour)!);
  const span = hours.length > 1 ? (blockNumbers[blockNumbers.length - 1] - blockNumbers[0]) / (hours[hours.length - 1] - hours[0]) : 4;
  for (const [address, pool] of Object.entries(sources.pools)) {
    const candles = (bundle.candles[address] ?? []).filter(([hour]) => hour >= firstHour && hour <= sources.to!);
    if (!candles.length) continue;
    // From a day before the first hour; a quiet pool with no trade by then is scanned further back, up to 7 days.
    const firstBlock = Math.min(...blockNumbers);
    const day = Math.ceil(span * 86_400);
    let from = Math.max(1, firstBlock - day);
    const logs = await swapLogs(swapFilter(pool), from, Math.max(...blockNumbers));
    while (from > 1 && from > firstBlock - 7 * day && !logs.some((log) => log.blockNumber <= firstBlock)) {
      const earlier = Math.max(1, from - day);
      logs.push(...(await swapLogs(swapFilter(pool), earlier, from - 1)));
      from = earlier;
    }
    const offChain = new Set(sources.offChain[address] ?? []);
    const wanted = candles.filter(([hour]) => blockOf.has(hour) && goodBlock.get(hour) && !offChain.has(hour));
    const chainCloses = closesAtBoundaries(logs, wanted.map(([hour]) => blockOf.get(hour)!), pool);
    const chainAt = new Map(wanted.map(([hour], index) => [hour, chainCloses[index]]));
    for (const [hour, rawClose] of candles) {
      const stored = Number(rawClose);
      const base = { market: pool.symbol, hour, stored };
      if (offChain.has(hour)) checks.push({ ...base, chain: null, status: "off_chain" });
      else if (!blockOf.has(hour)) checks.push({ ...base, chain: null, status: "no_block" });
      else if (!goodBlock.get(hour)) checks.push({ ...base, chain: null, status: "bad_block" });
      else {
        const chain = chainAt.get(hour) ?? null;
        checks.push({ ...base, chain, status: chain === null ? "no_swap" : samePrice(stored, chain) ? "match" : "differs" });
      }
    }
    console.log(`  ${pool.symbol}: ${logs.length} swaps read`);
  }

  const summary = summarize(checks);
  const skipped = Object.keys(bundle.candles).filter((address) => !sources.pools[address]).map((address) => bundle.symbols[address] ?? address);
  console.log(`  Closes checked: ${summary.hours} (${new Date(firstHour * 1000).toISOString().slice(0, 13)}:00 to ${new Date(sources.to * 1000).toISOString().slice(0, 13)}:00 UTC), ${rpcCalls} RPC requests`);
  console.log(`  Same as the chain: ${summary.match}. Different: ${summary.differs}.`);
  const u = summary.unchecked;
  if (u.noBlock + u.badBlock + u.offChain + u.noSwap) {
    console.log(`  Not checkable: ${u.noBlock} without a stored block, ${u.badBlock} whose block failed the time check, ${u.offChain} filled from GeckoTerminal, ${u.noSwap} with no swap found.`);
  }
  if (skipped.length) console.log(`  Not on Robinhood Chain (not checked): ${skipped.join(", ")}`);
  for (const check of summary.firstDifferences) {
    console.log(`  DIFFERENT ${check.market} ${iso(check.hour)}: stored ${check.stored}, chain ${check.chain}`);
  }
  return summary.differs > 0 || u.badBlock > 0;
}

main().catch((cause: unknown) => {
  console.error(cause instanceof Error ? cause.message : String(cause));
  process.exit(2);
});
