import type { Metadata } from "next";
import { headers } from "next/headers";

import { Dashboard } from "@/components/app/Dashboard";
import { LoginPrompt } from "@/components/app/LoginPrompt";
import { countryFromHeaders, isLiveBlockedCountry } from "@/lib/auth/geo";
import { getSessionAddress } from "@/lib/auth/session";
import { equityCurves, listAgents, listAgentsByOwner, STUDIO_MAX_MARKETS, STUDIO_STRATEGIES, tokenSymbols } from "@/lib/data/agents";
import { getCredits } from "@/lib/data/credits";
import { realMoneyNextStep } from "@/lib/live/next-step";
import { storedTier } from "@/lib/membership";
import { TIERS } from "@/lib/tiers";
import type { Decision } from "@/lib/engine/engine";
import { DEVLOG } from "@/lib/devlog";
import { db } from "@/lib/supabase";
import { whatsNewItems } from "@/lib/whats-new";
import { unreadAlertCount } from "@/lib/guardian/data";

export const metadata: Metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const address = await getSessionAddress();
  if (!address) {
    return (
      <div className="container page">
        <div className="card">
          <div className="empty" style={{ padding: "var(--space-800) var(--space-300)" }}>
            <img src="/img/brand/zolva-mark.png" alt="" width={88} height={88} />
            <h1 className="page__title">Log in to Zolva</h1>
            <p>Use your wallet to sign in. Your dashboard keeps your agents, their results and your account in one place.</p>
            <LoginPrompt />
          </div>
        </div>
      </div>
    );
  }

  const client = db();
  const [agents, everyone, symbols, credits, tier, guardianUnread] = await Promise.all([
    listAgentsByOwner(client, address),
    listAgents(client),
    tokenSymbols(client),
    getCredits(client, address),
    storedTier(client, address),
    // Extra: the dashboard still loads if Guardian alerts cannot be counted.
    unreadAlertCount(client, address).catch(() => 0),
  ]);
  // The agents above already say when a real money agent exists, so the sign-up is only read without one.
  const mayFinishSetup = !agents.some((agent) => agent.live) && !isLiveBlockedCountry(countryFromHeaders(await headers()));
  const [curves, realMoneyHref] = await Promise.all([
    equityCurves(client, agents.map((agent) => agent.id)),
    // Extra: the dashboard still loads if this cannot be read.
    mayFinishSetup ? realMoneyNextStep(client, address).catch(() => null) : null,
  ]);

  // Latest decisions of the newest running agent that has run at least once.
  const newest = agents.find((agent) => agent.status === "active" && agent.runs > 0);
  let latest = null;
  if (newest) {
    const { data } = await client.from("agent_runs").select("ts, decisions").eq("agent_id", newest.id).order("ts", { ascending: false }).limit(1).maybeSingle();
    if (data) {
      latest = {
        agentId: newest.id,
        agentName: newest.name,
        ts: Date.parse(data.ts) / 1000,
        decisions: (data.decisions as Decision[]).map((decision) => ({ ...decision, symbol: symbols.get(decision.token) ?? decision.token })),
      };
    }
  }

  const top = everyone.filter((agent) => agent.status === "active").sort((a, b) => b.returnPct - a.returnPct).slice(0, 3);
  // For a new account: the best public spot agent the Studio can copy, with at least 3 days on the record.
  // The Studio page itself refuses private and real money agents, so the link can never copy one.
  const starter = agents.length
    ? null
    : (everyone
        .filter((agent) => agent.status === "active" && agent.published && agent.venue === "spot" && agent.runs >= 72 && agent.tokens.length <= STUDIO_MAX_MARKETS && (STUDIO_STRATEGIES as readonly string[]).includes(agent.strategy))
        .sort((a, b) => b.returnPct - a.returnPct)[0] ?? null);
  return <Dashboard address={address} agents={agents} curves={Object.fromEntries(curves)} latest={latest} top={top} credits={credits} tier={tier} maxActive={TIERS[tier].activeAgents} starter={starter} whatsNew={whatsNewItems(DEVLOG)} guardianUnread={guardianUnread} realMoneyHref={realMoneyHref} />;
}
