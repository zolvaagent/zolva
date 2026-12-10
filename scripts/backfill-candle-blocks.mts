/**
 * Fills candle_blocks (migration 20261210000100) for hours the ingest priced on chain before it started storing the
 * block: for each hour, the last block before the hour ended, found by binary search on block timestamps with
 * ROBINHOOD_RPC_URL. The ingest reads every pool at exactly that block (lib/prices/ingest.ts blockBefore), so the
 * stored close is the pool price there. Resumable: hours already in candle_blocks are skipped.
 *
 *   npm run backfill:blocks              (writes)
 *   npm run backfill:blocks -- --dry-run (counts only)
 *
 * Reads .dev.vars (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ROBINHOOD_RPC_URL); never prints them.
 */
import { readFileSync } from "node:fs";

import { createClient } from "@supabase/supabase-js";

const dryRun = process.argv.includes("--dry-run");
const HOUR = 3600;

function readDevVars(): Record<string, string> {
  const text = readFileSync(new URL("../.dev.vars", import.meta.url), "utf8");
  return Object.fromEntries(
    text
      .split(/\r?\n/)
      .filter((line) => /^[A-Z_]+=/.test(line))
      .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1).trim()]),
  );
}

const vars = readDevVars();
const db = createClient(vars.SUPABASE_URL, vars.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const rpcUrl = vars.ROBINHOOD_RPC_URL;
if (!rpcUrl) throw new Error("ROBINHOOD_RPC_URL is missing from .dev.vars");

let calls = 0;
async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      calls += 1;
      const response = await fetch(rpcUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(20_000) });
      const json = (await response.json()) as { result?: T; error?: { message: string } };
      if (json.error) throw new Error(json.error.message);
      return json.result as T;
    } catch (cause) {
      if (attempt >= 5) throw new Error(`RPC ${method} failed: ${cause instanceof Error ? cause.message : String(cause)}`);
      await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
    }
  }
}

const timeCache = new Map<number, number>();
async function timeOf(block: number): Promise<number> {
  const cached = timeCache.get(block);
  if (cached !== undefined) return cached;
  const result = await rpc<{ timestamp: string } | null>("eth_getBlockByNumber", [`0x${block.toString(16)}`, false]);
  if (!result) throw new Error(`Block ${block} not found`);
  const time = Number(result.timestamp);
  timeCache.set(block, time);
  return time;
}

/** Last block with a timestamp before `end`, searching from a guess (walks out until the bracket holds, then halves). */
async function lastBlockBefore(end: number, guess: number, latest: number, blocksPerSecond: number): Promise<number> {
  let step = Math.max(64, Math.ceil(blocksPerSecond * 120));
  let lo = Math.max(1, Math.min(guess, latest));
  while ((await timeOf(lo)) >= end) {
    lo = Math.max(1, lo - step);
    step *= 2;
  }
  let hi = Math.min(latest, lo + step);
  while ((await timeOf(hi)) < end) {
    lo = hi;
    if (hi === latest) throw new Error(`Hour ending ${new Date(end * 1000).toISOString()} is not over on chain yet`);
    hi = Math.min(latest, hi + step);
    step *= 2;
  }
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if ((await timeOf(mid)) < end) lo = mid;
    else hi = mid;
  }
  return lo;
}

async function main() {
  const { data: first, error: firstError } = await db.from("candles").select("ts").eq("source", "onchain").order("ts").limit(1);
  if (firstError) throw new Error(firstError.message);
  const { data: last, error: lastError } = await db.from("candles").select("ts").eq("source", "onchain").order("ts", { ascending: false }).limit(1);
  if (lastError) throw new Error(lastError.message);
  if (!first?.length || !last?.length) return console.log("No on-chain candles.");
  const firstHour = Date.parse(first[0].ts) / 1000;
  const lastHour = Date.parse(last[0].ts) / 1000;

  const have = new Set<number>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("candle_blocks").select("ts").order("ts").range(from, from + 999);
    if (error) throw new Error(`Reading candle_blocks failed (is migration 20261210000100 applied?): ${error.message}`);
    for (const row of data ?? []) have.add(Date.parse(row.ts) / 1000);
    if ((data ?? []).length < 1000) break;
  }
  const missing: number[] = [];
  for (let hour = firstHour; hour <= lastHour; hour += HOUR) if (!have.has(hour)) missing.push(hour);
  console.log(`On-chain hours ${new Date(firstHour * 1000).toISOString()} to ${new Date(lastHour * 1000).toISOString()}: ${have.size} have a block, ${missing.length} missing.`);
  if (dryRun || !missing.length) return;

  const latest = Number(await rpc<string>("eth_blockNumber", []));
  const sample = Math.max(1, latest - 200_000);
  const blocksPerSecond = (latest - sample) / Math.max(1, (await timeOf(latest)) - (await timeOf(sample)));
  let guess = latest - Math.ceil(((await timeOf(latest)) - (missing[0] + HOUR)) * blocksPerSecond);

  const pending: { ts: string; block_number: number }[] = [];
  const flush = async () => {
    if (!pending.length) return;
    const { error } = await db.from("candle_blocks").upsert(pending, { onConflict: "ts", ignoreDuplicates: true });
    if (error) throw new Error(`Writing candle_blocks failed: ${error.message}`);
    pending.length = 0;
  };
  for (const [index, hour] of missing.entries()) {
    const block = await lastBlockBefore(hour + HOUR, guess, latest, blocksPerSecond);
    pending.push({ ts: new Date(hour * 1000).toISOString(), block_number: block });
    guess = block + Math.round(blocksPerSecond * HOUR);
    if (pending.length >= 100) await flush();
    if (index % 25 === 0) process.stdout.write(`\r${index + 1} of ${missing.length} hours, ${calls} RPC calls`);
  }
  await flush();
  console.log(`\rDone: ${missing.length} hours written, ${calls} RPC calls.`);
}

main().catch((cause: unknown) => {
  console.error(cause instanceof Error ? cause.message : String(cause));
  process.exit(1);
});
