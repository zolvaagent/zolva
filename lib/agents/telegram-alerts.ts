/**
 * Telegram alerts for agents: what an agent did in the hour the tick just wrote, as one plain-text
 * message per agent. Pure (no database, no network); lib/agents/telegram-send.ts sends them.
 */
import { EXPLORER_URL } from "../chain.ts";
import type { HourWrite } from "./plan.ts";

export type AlertTrade = {
  symbol: string;
  side: "buy" | "sell" | "short" | "cover";
  /** Coins. For real money, the planned size (what filled can differ slightly). */
  quantity: number;
  price: number;
  reason: "signal" | "stop_loss" | "take_profit" | "max_hold" | "resize";
  /** The agent's own sentence for this token this hour. */
  reasoning: string | null;
  /** Real money on Robinhood Chain: the swap transaction. */
  txHash?: string | null;
};

export type AlertVeto = { symbol: string; reasoning: string };

/** One agent's newest hour. venue says where real money traded; null for paper. */
export type AgentHourAlert = { agentId: string; venue: "chain" | "lighter" | null; trades: AlertTrade[]; vetoes: AlertVeto[] };

/** The agent's alert settings as stored (agents.telegram_alerts, agents.telegram_vetoes). */
export type AlertSettings = { mode: string; telegram_alerts: boolean | null; telegram_vetoes: boolean };

/** Trade alerts: the owner's choice, else on for real money agents and off for paper ones. */
export function tradeAlertsOn(settings: Pick<AlertSettings, "mode" | "telegram_alerts">): boolean {
  return settings.telegram_alerts ?? settings.mode === "live";
}

type HourLike = Pick<HourWrite, "decisions" | "trades">;

/** One trade of a written hour, with its symbol and the agent's sentence for that token. */
export function alertTrade(hour: Pick<HourWrite, "decisions">, trade: HourWrite["trades"][number], symbols: Record<string, string>, txHash?: string | null): AlertTrade {
  return {
    symbol: symbols[trade.token_address] ?? trade.token_address,
    side: trade.side,
    quantity: trade.quantity,
    price: trade.price,
    reason: trade.reason,
    reasoning: hour.decisions.find((decision) => decision.token === trade.token_address)?.reasoning ?? null,
    ...(txHash ? { txHash } : {}),
  };
}

/** The alert for a written paper hour: its trades and the co-pilot's vetoes. */
export function hourAlert(agentId: string, hour: HourLike, symbols: Record<string, string>): AgentHourAlert {
  return {
    agentId,
    venue: null,
    trades: hour.trades.map((trade) => alertTrade(hour, trade, symbols)),
    vetoes: hour.decisions.flatMap((decision) =>
      decision.ai?.verdict === "passed" ? [{ symbol: symbols[decision.token] ?? decision.token, reasoning: decision.ai.reasoning }] : [],
    ),
  };
}

const VERBS: Record<AlertTrade["side"], string> = { buy: "Bought", sell: "Sold", short: "Shorted", cover: "Covered" };
const EXITS: Partial<Record<AlertTrade["reason"], string>> = { stop_loss: "stop loss", take_profit: "take profit", max_hold: "max holding time" };
const MAX_REASONING = 280;

const money = (value: number) => (value >= 10 ? `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : `$${value.toPrecision(4)}`);
const coins = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: value >= 1 ? 4 : 8 });
const clip = (text: string) => (text.length > MAX_REASONING ? `${text.slice(0, MAX_REASONING - 1).trimEnd()}…` : text);

/**
 * The message for one agent's hour, or null when nothing in it is switched on. `on` holds the agent's
 * settings, already resolved (tradeAlertsOn). Agent names are user text: Telegram gets plain text only.
 */
export function agentAlertMessage(
  agent: { id: string; name: string },
  alert: AgentHourAlert,
  on: { trades: boolean; vetoes: boolean },
  site = "https://zolvaagent.app",
): string | null {
  const trades = on.trades ? alert.trades : [];
  const vetoes = on.vetoes ? alert.vetoes : [];
  if (!trades.length && !vetoes.length) return null;
  const live = alert.venue !== null;
  const lines = [`🤖 ${agent.name} (${live ? "real money" : "virtual dollars, real prices"})`];
  for (const trade of trades) {
    const exit = EXITS[trade.reason];
    lines.push(`${VERBS[trade.side]} ${coins(trade.quantity)} ${trade.symbol} at ${live ? "about " : ""}${money(trade.price)} (${money(trade.quantity * trade.price)})${exit ? `, ${exit}` : ""}.`);
    if (trade.reasoning) lines.push(`Why: ${clip(trade.reasoning)}`);
    if (trade.txHash) lines.push(`Transaction: ${EXPLORER_URL}/tx/${trade.txHash}`);
    else if (alert.venue === "lighter") lines.push("Filled on Lighter.");
  }
  for (const veto of vetoes) lines.push(`AI co-pilot passed on a ${veto.symbol} trade: ${clip(veto.reasoning)}`);
  lines.push(`Open the agent: ${site}/agents/${agent.id}`);
  return lines.join("\n");
}
