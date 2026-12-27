import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";

import { AgentView, type Preview } from "@/components/app/AgentView";
import type { TelegramAlerts } from "@/components/app/AgentTelegramAlerts";
import { readFingerprint } from "@/lib/agents/fingerprint";
import { symbolFor } from "@/lib/agents/settings-versions";
import { agentParams } from "@/lib/agents/plan";
import { tradeAlertsOn } from "@/lib/agents/telegram-alerts";
import { canViewAgent } from "@/lib/agents/visibility";
import { getSessionAddress, LOGIN_METHOD_COOKIE } from "@/lib/auth/session";
import { loadAgentDetail } from "@/lib/data/agents";
import { storedLiveCheck } from "@/lib/data/live-check";
import { palisecLinkStatus } from "@/lib/data/palisec";
import { loadLedger } from "@/lib/data/ledger";
import { getCredits } from "@/lib/data/credits";
import { getMarket } from "@/lib/data/market";
import { dayAt, percent, signedUsd } from "@/lib/format";
import { getAgentShare } from "@/lib/share/agent-share";
import { env } from "@/lib/env";
import { buyAndHold, costRateFor, paramsLookback, simulate } from "@/lib/engine/engine";
import { describeAgent } from "@/lib/engine/summary";
import { db } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const canView = canViewAgent;

export async function generateMetadata({ params }: PageProps<"/agents/[id]">): Promise<Metadata> {
  const client = db();
  const { id } = await params;
  const [detail, address, share] = await Promise.all([loadAgentDetail(id, "log"), getSessionAddress(), getAgentShare(client, id)]);
  if (!detail || !canView(detail, address)) return { title: "Agent not found" };
  // Shareable agents get their own preview text; the image comes from opengraph-image.tsx.
  if (!share) return { title: detail.agent.name };
  const title = `${share.name}: ${percent(share.returnPct)} since ${dayAt(share.createdAt)}`;
  const description = `${share.live ? "Real money" : "Paper"} AI trading agent on ${share.symbols.join(", ")}. P&L ${signedUsd(share.pnlUsd)}, holding the same markets ${percent(share.holdReturnPct)}. Every decision and its reason is public on Zolva.`;
  return {
    title: share.name,
    description,
    openGraph: { title, description, url: `/agents/${id}`, type: "website", siteName: "Zolva" },
    twitter: { card: "summary_large_image", site: "@zolva_agent", title, description },
  };
}

export default async function AgentPage({ params }: PageProps<"/agents/[id]">) {
  const client = db();
  const { id } = await params;
  const [detail, address, market] = await Promise.all([loadAgentDetail(id, "log"), getSessionAddress(), getMarket(client, { perps: true })]);
  // A private agent looks like it does not exist to everyone but its owner.
  if (!detail || !canView(detail, address)) notFound();

  const last = market.hours - 1;
  const prices: Record<string, number> = {};
  const symbols: Record<string, string> = {};
  for (const token of market.tokens) {
    symbols[token.address] = token.symbol;
    const close = token.closes[last];
    if (close != null) prices[token.address] = close;
  }

  // While the agent has no history, show the same settings over the last 30 days.
  let preview: Preview = null;
  if (!detail.runs.length) {
    const fromIndex = market.hours - 30 * 24;
    const own = detail.agent.token_addresses.map((address) => market.tokens.find((token) => token.address === address));
    const series = Object.fromEntries(detail.agent.token_addresses.map((address, i) => [address, own[i]?.closes ?? []]));
    // Perps agents also pay funding (missing for DEX tokens, which the engine ignores).
    const funding = Object.fromEntries(detail.agent.token_addresses.map((address, i) => [address, own[i]?.funding ?? []]));
    const params = agentParams(detail.agent);
    // Only when the window holds the rule's whole look-back (the 1,200 hour Lab rules do not fit).
    if (fromIndex - paramsLookback(params) >= 0 && Object.values(series).every((closes) => closes[fromIndex - paramsLookback(params)] != null)) {
      const result = simulate({ series, params, capital: detail.summary.startCapital, fromIndex, times: market.tokens[0].closes.map((_, i) => market.startTs + i * 3600), funding });
      const hold = buyAndHold(series, detail.summary.startCapital, fromIndex, undefined, costRateFor(params.venue));
      preview = { startTs: market.startTs + fromIndex * 3600, equity: result.runs.map((run) => run.equity), hold: hold.curve, returnPct: result.returnPct, holdReturnPct: hold.returnPct };
    }
  }

  const isOwner = address === detail.agent.owner;
  const palisec = detail.agent.mode === "paper" ? detail.agent.palisec_account : null;
  const [credits, ledger, palisecLink, liveCheck, telegram] = await Promise.all([
    isOwner && address ? getCredits(client, address) : Promise.resolve(null),
    loadLedger(client, detail, prices, market),
    palisec ? palisecLinkStatus(palisec, detail.agent.id) : Promise.resolve(null),
    // Real money agents: the replay check behind the Verified live badge (the proof page shares the cache).
    detail.agent.mode === "live" ? storedLiveCheck(client, detail.agent.id) : Promise.resolve(null),
    isOwner && address ? telegramAlertsFor(detail.agent.id, address) : Promise.resolve(null),
  ]);
  // Display only: how to sign a manual sale on a live agent (Privy window or browser wallet).
  const method = (await cookies()).get(LOGIN_METHOD_COOKIE)?.value;
  const loginMethod = method === "privy" || method === "wallet" ? method : null;
  const howItTrades = describeAgent(agentParams(detail.agent), {
    symbols: detail.agent.token_addresses.map((address) => symbols[address] ?? address),
    mode: detail.agent.mode,
    aiModel: detail.agent.ai_model,
  });
  // The creator's prompt reaches the browser only for the owner, or while the agent is published.
  const shown = isOwner || detail.agent.published_at ? detail : { ...detail, agent: { ...detail.agent, strategy_prompt: null } };
  return <AgentView detail={shown} isOwner={isOwner} ledger={ledger} credits={credits} prices={prices} preview={preview} symbols={symbols} howItTrades={howItTrades} loginMethod={loginMethod} palisecLink={palisecLink} fingerprint={readFingerprint(detail.agent, detail.settingsVersions, symbolFor(detail))} verifiedLive={liveCheck?.verified ?? null} telegram={telegram} />;
}

/**
 * The owner's Telegram alert settings for this agent, and whether their account has a linked chat. Two
 * one-row reads, owner only. null hides the card (no bot set, or the columns are not migrated yet).
 */
async function telegramAlertsFor(agentId: string, owner: string): Promise<TelegramAlerts | null> {
  if (!env.telegramBotToken || !env.telegramBotUsername) return null;
  const client = db();
  const [settings, link] = await Promise.all([
    client.from("agents").select("mode, telegram_alerts, telegram_vetoes").eq("id", agentId).maybeSingle(),
    client.from("telegram_links").select("chat_id").eq("owner", owner).maybeSingle(),
  ]);
  if (settings.error || !settings.data) return null;
  return {
    connected: !link.error && link.data?.chat_id != null,
    trades: tradeAlertsOn(settings.data),
    vetoes: Boolean(settings.data.telegram_vetoes),
  };
}
