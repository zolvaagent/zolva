import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { withCopilot, type CopilotAgent } from "@/lib/agents/copilot-runner";
import { agentParams, planAgentHours, type AgentRow, type PositionRow } from "@/lib/agents/plan";
import { hourAlert, type AgentHourAlert } from "@/lib/agents/telegram-alerts";
import { getMarket, RUNNER_MARKET_HOURS, type Market } from "@/lib/data/market";
import { loadRanges, needsRanges, RANGE_HOURS, type Ranges } from "@/lib/data/ranges";

export type RunnerResult = {
  agents: number;
  hoursWritten: number;
  /** Hours another tick had already written (harmless). */
  hoursSkipped: number;
  failed: { agentId: string; error: string }[];
  /** AI co-pilot skips and failures (the rules decided those hours). */
  copilot: { agentId: string; note: string }[];
};

/**
 * Runs every active paper agent on the hours since it last ran, up to the
 * newest stored price. Each hour is written atomically and at most once, so
 * running this twice (or two ticks at once) cannot double-trade.
 *
 * onAlert hears each agent's newest hour when this run wrote it (Telegram alerts, lib/agents/telegram-send.ts).
 * Catch-up hours after a missed tick are not reported, so an outage never turns into a burst of messages.
 */
export async function runActiveAgents(
  db: SupabaseClient,
  // The tick passes its one shared load (loadRunnerMarket); alone it reads the prices directly.
  loadMarket: () => Promise<Market> = () => getMarket(db, { perps: true, hours: RUNNER_MARKET_HOURS, fresh: true }),
  onAlert?: (alert: AgentHourAlert) => void,
): Promise<RunnerResult> {
  // Perps included: Lab agents trade them on paper. The longer window covers the longest rule.
  const market = await loadMarket();
  const result: RunnerResult = { agents: 0, hoursWritten: 0, hoursSkipped: 0, failed: [], copilot: [] };
  if (!market.hours) return result;
  const latestTs = market.startTs + (market.hours - 1) * 3600;
  const closes = Object.fromEntries(market.tokens.map((token) => [token.address, token.closes]));
  const funding = Object.fromEntries(market.tokens.filter((token) => token.funding).map((token) => [token.address, token.funding!]));
  const openInterest = Object.fromEntries(market.tokens.filter((token) => token.openInterest).map((token) => [token.address, token.openInterest!]));
  const symbols = Object.fromEntries(market.tokens.map((token) => [token.address, token.symbol]));

  const { data: agents, error } = await db
    .from("agents")
    .select("id, owner, name, ai_model, strategy_prompt, strategy, params, token_addresses, start_capital, cash, last_run_ts")
    .eq("status", "active")
    .eq("mode", "paper");
  if (error) throw new Error(`Loading agents failed: ${error.message}`);
  result.agents = agents.length;
  if (!agents.length) return result;

  const { data: positions, error: positionsError } = await db
    .from("positions")
    .select("agent_id, token_address, quantity, avg_entry_price, opened_at, side, margin, stop_price")
    .in(
      "agent_id",
      agents.map((agent) => agent.id),
    );
  if (positionsError) throw new Error(`Loading positions failed: ${positionsError.message}`);

  // Hourly highs and lows only when a Lab structure agent is active (the only reader), only for its markets and
  // only for its replay window: about 110 KB a tick for 6 markets, nothing for every other agent.
  const structureTokens = new Set<string>();
  for (const agent of agents as AgentRow[]) {
    if (needsRanges(agentParams(agent))) for (const address of agent.token_addresses) structureTokens.add(address);
  }
  let ranges: Ranges | undefined;
  if (structureTokens.size) {
    try {
      ranges = await loadRanges(db, [...structureTokens], market.startTs, market.hours, latestTs - RANGE_HOURS * 3600, closes);
    } catch (cause) {
      // Without them a structure agent waits (no new entries) and its positions keep the stop loss % and the
      // holding time; every other agent runs as usual.
      console.error("runner: structure ranges", cause instanceof Error ? cause.message : String(cause));
    }
  }

  for (const agent of agents as CopilotAgent[]) {
    try {
      const own = (positions as (PositionRow & { agent_id: string })[]).filter((position) => position.agent_id === agent.id);
      const series = { startTs: market.startTs, closes, funding, openInterest, ...(ranges ? { ranges } : {}) };
      const planned = planAgentHours(agent, own, series, latestTs);
      const { writes, note } = await withCopilot(db, agent, own, { ...series, symbols }, latestTs, planned);
      if (note) result.copilot.push({ agentId: agent.id, note });
      for (const hour of writes) {
        const { data: written, error: writeError } = await db.rpc("apply_agent_hour", {
          p_agent_id: agent.id,
          p_ts: hour.ts,
          p_cash: hour.cash,
          p_equity: hour.equity,
          p_hold_equity: hour.holdEquity,
          p_decisions: hour.decisions,
          p_positions: hour.positions,
          p_trades: hour.trades,
        });
        if (writeError) throw new Error(writeError.message);
        if (!written) {
          // Another tick got here first; its state is the truth from now on.
          result.hoursSkipped += 1;
          break;
        }
        result.hoursWritten += 1;
        if (onAlert && Date.parse(hour.ts) / 1000 === latestTs) onAlert(hourAlert(agent.id, hour, symbols));
      }
    } catch (cause) {
      result.failed.push({ agentId: agent.id, error: cause instanceof Error ? cause.message : String(cause) });
    }
  }
  return result;
}
