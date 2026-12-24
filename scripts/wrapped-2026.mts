/**
 * Freezes the numbers and stories behind /2026 into lib/wrapped/2026.json. The page reads only that file,
 * so a visit costs no database read. Read-only: totals come from the hourly public stats snapshot, and
 * trades are read for Zolva's own published agents only, so no user's agent is singled out.
 *
 * Run it once more before the page is announced, then read the page: the sentences around the stories
 * (components/wrapped/Wrapped.tsx) were written for the stories it picked.
 * Run: npm run wrapped:freeze
 */
import { readFileSync, writeFileSync } from "node:fs";

import { createClient } from "@supabase/supabase-js";

import type { Decision } from "../lib/engine/engine.ts";
import type { WrappedData, WrappedTrade } from "../lib/wrapped/types.ts";

const HOUR_MS = 3_600_000;
const OUT = new URL("../lib/wrapped/2026.json", import.meta.url);

const vars = Object.fromEntries(
  readFileSync(new URL("../.dev.vars", import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter((line) => /^[A-Z_0-9]+=/.test(line))
    .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1).trim()]),
);
const db = createClient(vars.SUPABASE_URL, vars.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

type PublicAgent = { id: string; name: string; byZolva: boolean; markets: string[]; returnPct: number; holdingReturnPct: number; vsHoldingPts: number; hoursRun: number; trades: number };
type Trade = { agent_id: string; ts: string; token_address: string; side: "buy" | "sell"; quantity: number; price: number; cost_usd: number };
type Trip = { agentId: string; token: string; from: string; to: string; entry: number; exit: number; pnl: number; pct: number };

function must<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error || !result.data) throw new Error(result.error?.message ?? "no data");
  return result.data;
}

const response = await fetch("https://zolvaagent.app/api/public/v1/agents");
if (!response.ok) throw new Error(`Public agents: ${response.status}`);
const agents = ((await response.json()) as { agents: PublicAgent[] }).agents;
const ours = agents.filter((agent) => agent.byZolva);
const shortName = (name: string) => name.replace(/^Lab · /, "");
const names = new Map(ours.map((agent) => [agent.id, shortName(agent.name)]));

type Totals = { decisions: number; paper_trades: number; agent_hours: number; engine_hours: number; first_run: string; last_tick: string };
const snapshot = must(await db.from("public_stats_snapshot").select("stats").single()) as unknown as { stats: { totals: Totals } };
const { totals } = snapshot.stats;
const span = (Date.parse(totals.last_tick) - Date.parse(totals.first_run)) / HOUR_MS + 1;
if (span !== totals.engine_hours) throw new Error(`The page says no hour was missed, but ${span - totals.engine_hours} of ${span} are missing.`);

const symbols = new Map(must(await db.from("tokens").select("address, symbol")).map((token) => [token.address as string, token.symbol as string]));
const trades: Trade[] = [];
for (let from = 0; ; from += 1000) {
  const rows = must(
    await db
      .from("trades")
      .select("agent_id, ts, token_address, side, quantity, price, cost_usd")
      .in("agent_id", [...names.keys()])
      .order("ts")
      .order("id")
      .range(from, from + 999),
  ) as unknown as Trade[];
  trades.push(...rows);
  if (rows.length < 1000) break;
}

// A trip runs from a flat position back to flat, trading costs included, perps funding left out.
const trips: Trip[] = [];
const open = new Map<string, { size: number; cash: number; gross: number; from: string; entry: number; long: boolean }>();
for (const trade of trades) {
  const key = `${trade.agent_id} ${trade.token_address}`;
  const price = Number(trade.price);
  const quantity = Number(trade.quantity) * (trade.side === "buy" ? 1 : -1);
  const lot = open.get(key) ?? { size: 0, cash: 0, gross: 0, from: trade.ts, entry: price, long: quantity > 0 };
  if (quantity > 0 === lot.long) lot.gross += Math.abs(quantity * price);
  lot.size += quantity;
  lot.cash -= quantity * price + Number(trade.cost_usd);
  if (Math.abs(lot.size * price) >= 1) {
    open.set(key, lot);
    continue;
  }
  open.delete(key);
  trips.push({ agentId: trade.agent_id, token: trade.token_address, from: lot.from, to: trade.ts, entry: lot.entry, exit: price, pnl: lot.cash, pct: (lot.cash / lot.gross) * 100 });
}
trips.sort((a, b) => b.pnl - a.pnl);

/** The trade with the agent's own words at both ends, and the closes from a day before to a day after. */
async function tell(trip: Trip): Promise<WrappedTrade> {
  const at = (ts: string, hours: number) => new Date(Date.parse(ts) + hours * HOUR_MS).toISOString();
  const runs = must(await db.from("agent_runs").select("ts, decisions").eq("agent_id", trip.agentId).in("ts", [trip.from, trip.to]).order("ts"));
  const closes = must(await db.from("candles").select("ts, close").eq("token_address", trip.token).gte("ts", at(trip.from, -24)).lte("ts", at(trip.to, 24)).order("ts").limit(1000));
  const reason = (index: number) => {
    const found = ((runs[index]?.decisions ?? []) as (Decision & { token: string })[]).find((decision) => decision.token === trip.token);
    if (!found) throw new Error(`No recorded reason for ${trip.agentId} at ${trip.from}`);
    return found.reasoning;
  };
  return {
    agent: names.get(trip.agentId)!,
    symbol: symbols.get(trip.token)!,
    from: Date.parse(trip.from) / 1000,
    to: Date.parse(trip.to) / 1000,
    entry: Number(trip.entry.toFixed(2)),
    exit: Number(trip.exit.toFixed(2)),
    pnlUsd: Math.round(trip.pnl),
    pct: Number(trip.pct.toFixed(1)),
    entryReason: reason(0),
    exitReason: reason(1),
    closes: closes.map((row) => [Date.parse(row.ts as string) / 1000, Number(Number(row.close).toFixed(2))]),
  };
}

const idle = ours.filter((agent) => agent.trades === 0).sort((a, b) => b.hoursRun - a.hoursRun || b.holdingReturnPct - a.holdingReturnPct);
const patient = idle.find((agent) => agent.name.includes("SOL")) ?? idle[0];
const count = (test: (agent: PublicAgent) => boolean) => agents.filter(test).length;
const lastWinner = trips.length - 1;

const data: WrappedData = {
  from: totals.first_run,
  to: totals.last_tick,
  hours: totals.engine_hours,
  agentHours: totals.agent_hours,
  decisions: totals.decisions,
  trades: totals.paper_trades,
  best: await tell(trips[0]),
  worst: { ...(await tell(trips[lastWinner])), ranks: trips.slice(-4).reverse().map((trip) => names.get(trip.agentId)!) },
  patient: {
    agent: shortName(patient.name),
    symbol: patient.markets[0].replace("-PERP", ""),
    hours: patient.hoursRun,
    holdingReturnPct: patient.holdingReturnPct,
    tiedWith: idle.filter((agent) => agent !== patient && agent.hoursRun === patient.hoursRun).map((agent) => agent.markets[0].replace("-PERP", "")).sort(),
  },
  board: {
    both: count((agent) => agent.returnPct > 0 && agent.vsHoldingPts > 0),
    money: count((agent) => agent.returnPct > 0 && agent.vsHoldingPts <= 0),
    beat: count((agent) => agent.returnPct <= 0 && agent.vsHoldingPts > 0),
    neither: count((agent) => agent.returnPct <= 0 && agent.vsHoldingPts <= 0),
  },
};

// Closes on one line each story; everything else readable in a diff.
writeFileSync(OUT, `${JSON.stringify(data, null, 2).replace(/\[\s+(\d+),\s+([\d.]+)\s+\]/g, "[$1, $2]").replace(/\],\n\s+\[/g, "], [")}\n`);
const { best, worst, ...rest } = data;
console.log(JSON.stringify({ ...rest, best: { ...best, closes: best.closes.length }, worst: { ...worst, closes: worst.closes.length } }, null, 2));
