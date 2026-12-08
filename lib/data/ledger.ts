import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { buildLedger, type FundingHour, type Ledger, type LedgerSide } from "@/lib/agents/ledger";
import { fundingFromMarket, hoursMissingPrevious, joinFunding, ledgerRunHours } from "@/lib/agents/ledger-inputs";
import type { AgentDetail } from "@/lib/data/agents";
import type { Market } from "@/lib/data/market";

import { allRows } from "./paged";

const iso = (ts: number) => new Date(ts * 1000).toISOString();
/** Timestamps per .in() filter, so the request URL stays short. */
const IN_CHUNK = 100;

/**
 * The order ledger for one agent page (lib/agents/ledger.ts): every trade it recorded, the cash around each
 * hour with a trade, and on perps each hour's close and funding since its first trade, from the page's
 * market (edge cached) with only older hours read from the database (lib/agents/ledger-inputs.ts).
 * The page already holds the agent, its positions, the latest prices and the market.
 */
export async function loadLedger(db: SupabaseClient, detail: AgentDetail, prices: Record<string, number>, market: Market): Promise<Ledger> {
  const { agent } = detail;
  const symbolOf = new Map(detail.summary.tokens.map((token) => [token.address, token.symbol]));
  const trades = await allRows<{ ts: string; token_address: string; side: LedgerSide; quantity: number; price: number; cost_usd: number; reason: string; executions: { tx_hash: string | null; gas_cost_usd: number | null } | null }>((from, to) =>
    db
      .from("trades")
      .select("ts, token_address, side, quantity, price, cost_usd, reason, executions(tx_hash, gas_cost_usd)")
      .eq("agent_id", agent.id)
      // Several orders in one hour keep the order they were recorded in.
      .order("ts")
      .order("id")
      .range(from, to),
  );
  const tradeHours = [...new Set(trades.map((trade) => Date.parse(trade.ts) / 1000))];
  const firstTrade = tradeHours.length ? Math.min(...tradeHours) : null;
  const perps = agent.params.venue === "perps";
  // Live perps (Lighter): every order is computed from its fill, and funding is the gap to the cash Lighter
  // reports, so neither the runs nor the candles are read.
  const livePerps = perps && agent.mode === "live";

  const runHours = livePerps ? [] : ledgerRunHours(tradeHours);
  const chunks: number[][] = [];
  for (let i = 0; i < runHours.length; i += IN_CHUNK) chunks.push(runHours.slice(i, i + IN_CHUNK));
  const [runChunks, olderCandles] = await Promise.all([
    Promise.all(
      chunks.map(async (hours) => {
        const { data, error } = await db.from("agent_runs").select("ts, cash").eq("agent_id", agent.id).in("ts", hours.map(iso));
        if (error) throw new Error(error.message);
        return (data ?? []) as { ts: string; cash: number }[];
      }),
    ),
    // Perps hours older than the page's market window (agents trading for more than MARKET_HOURS).
    perps && !livePerps && firstTrade !== null && firstTrade < market.startTs
      ? allRows<{ token_address: string; ts: string; close: number; funding_rate: number | null }>((from, to) =>
          db
            .from("candles")
            .select("token_address, ts, close, funding_rate")
            .in("token_address", agent.token_addresses)
            .gte("ts", iso(firstTrade))
            .lt("ts", iso(market.startTs))
            .order("ts")
            .range(from, to),
        )
      : Promise.resolve([]),
  ]);
  const runs = runChunks.flat().map((run) => ({ ts: Date.parse(run.ts) / 1000, cash: Number(run.cash) }));
  // A trade hour right after a pause: its cash before is the latest earlier run (rare, one small read each).
  const gaps = await Promise.all(
    (livePerps ? [] : hoursMissingPrevious(tradeHours, runs.map((run) => run.ts))).map(async (ts) => {
      const { data, error } = await db.from("agent_runs").select("ts, cash").eq("agent_id", agent.id).lt("ts", iso(ts)).order("ts", { ascending: false }).limit(1);
      if (error) throw new Error(error.message);
      return (data ?? []).map((run) => ({ ts: Date.parse(run.ts) / 1000, cash: Number(run.cash) }));
    }),
  );
  const ledgerRuns = [...new Map([...runs, ...gaps.flat()].map((run) => [run.ts, run])).values()].sort((a, b) => a.ts - b.ts);

  let funding: Record<string, FundingHour[]> | undefined;
  if (perps && !livePerps) {
    funding = {};
    if (firstTrade !== null) {
      const older: Record<string, FundingHour[]> = {};
      for (const row of olderCandles) {
        (older[row.token_address] ??= []).push({ ts: Date.parse(row.ts) / 1000, close: Number(row.close), rate: Number(row.funding_rate ?? 0) });
      }
      funding = joinFunding(older, fundingFromMarket(market, agent.token_addresses, firstTrade));
    }
  }

  return buildLedger({
    startCapital: Number(agent.start_capital),
    trades: trades.map((trade) => ({
      ts: Date.parse(trade.ts) / 1000,
      token: trade.token_address,
      symbol: symbolOf.get(trade.token_address) ?? "?",
      side: trade.side,
      quantity: Number(trade.quantity),
      price: Number(trade.price),
      costUsd: Number(trade.cost_usd),
      reason: trade.reason,
      txHash: trade.executions?.tx_hash ?? null,
      // Live swaps move cash by the USDG swapped plus or minus gas (apply_live_fill). Live perps swap nothing.
      ...(agent.mode === "live" && !livePerps ? { gasUsd: Number(trade.executions?.gas_cost_usd ?? 0) } : {}),
    })),
    runs: ledgerRuns,
    cash: Number(agent.cash),
    positions: detail.positions.map((position) => ({ token: position.token, quantity: position.quantity, entryPrice: position.entryPrice, side: position.side, margin: position.margin })),
    prices,
    ...(funding ? { funding } : {}),
    leverage: Number(agent.params.leverage ?? 1),
    portfolio: Boolean(agent.params.portfolio),
    ...(livePerps ? { liveMargin: { leverage: Number(agent.params.portfolio?.leverage ?? agent.params.leverage ?? 1) } } : {}),
  });
}
