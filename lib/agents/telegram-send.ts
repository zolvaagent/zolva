import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { agentAlertMessage, tradeAlertsOn, type AgentHourAlert } from "@/lib/agents/telegram-alerts";
import { env } from "@/lib/env";
import { sendTelegram } from "@/lib/telegram";

/** At most this many messages a tick, so a busy hour never holds the tick up (Telegram allows ~30 a second). */
const MAX_MESSAGES = 60;

export type AgentAlertsResult = { candidates: number; sent: number; note: string | null };

/**
 * Sends the hour's agent alerts to their owners' linked Telegram chats. Best effort: never throws.
 *
 * Database reads happen only when an agent traded or was vetoed in the hour just written, and return
 * only the agents whose alerts are on (the filter runs in Postgres), then the linked chats of their
 * owners: a few hundred bytes in a normal hour, nothing in a quiet one.
 */
export async function sendAgentAlerts(db: SupabaseClient, alerts: AgentHourAlert[], fetchImpl: typeof fetch = fetch): Promise<AgentAlertsResult> {
  const active = alerts.filter((alert) => alert.trades.length || alert.vetoes.length);
  const result: AgentAlertsResult = { candidates: active.length, sent: 0, note: null };
  if (!active.length) return result;
  const token = env.telegramBotToken;
  if (!token) return { ...result, note: "Telegram bot is not set" };

  try {
    // Trades: on when chosen, or by default for real money. Vetoes: only when chosen.
    const { data: agents, error } = await db
      .from("agents")
      .select("id, owner, name, mode, telegram_alerts, telegram_vetoes")
      .in("id", [...new Set(active.map((alert) => alert.agentId))])
      .or("telegram_alerts.eq.true,telegram_vetoes.eq.true,and(mode.eq.live,telegram_alerts.is.null)");
    if (error) return { ...result, note: `agents: ${error.message.slice(0, 160)}` };
    if (!agents.length) return result;

    const { data: links, error: linksError } = await db
      .from("telegram_links")
      .select("owner, chat_id")
      .in("owner", [...new Set(agents.map((agent) => agent.owner as string))])
      .not("chat_id", "is", null);
    if (linksError) return { ...result, note: `telegram_links: ${linksError.message.slice(0, 160)}` };
    const chatOf = new Map(links.map((link) => [link.owner as string, Number(link.chat_id)]));

    const agentOf = new Map(agents.map((agent) => [agent.id as string, agent]));
    let attempted = 0;
    for (const alert of active) {
      const agent = agentOf.get(alert.agentId);
      const chat = agent && chatOf.get(agent.owner);
      if (!agent || chat === undefined) continue;
      const text = agentAlertMessage({ id: agent.id, name: agent.name }, alert, { trades: tradeAlertsOn(agent), vetoes: Boolean(agent.telegram_vetoes) });
      if (!text) continue;
      if (attempted >= MAX_MESSAGES) {
        result.note = `stopped at ${MAX_MESSAGES} messages`;
        break;
      }
      attempted += 1;
      if (await sendTelegram(token, chat, text, fetchImpl)) result.sent += 1;
    }
    return result;
  } catch (cause) {
    return { ...result, note: cause instanceof Error ? cause.message.slice(0, 160) : String(cause) };
  }
}
