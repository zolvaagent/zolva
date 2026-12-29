import type { Metadata } from "next";
import { cookies, headers } from "next/headers";

import { Studio, type StudioTemplate } from "@/components/app/Studio";
import { countryFromHeaders, isLiveBlockedCountry } from "@/lib/auth/geo";
import { studioRevision } from "@/lib/live/funding-session";
import { getSessionAddress } from "@/lib/auth/session";
import { getAgentTemplate, listAgentsByOwner } from "@/lib/data/agents";
import { getCredits } from "@/lib/data/credits";
import { getMarket } from "@/lib/data/market";
import { parseRules } from "@/lib/engine/rules";
import { liveTokenAddresses } from "@/lib/live/tokens";
import { db } from "@/lib/supabase";
import { volTrendTemplate } from "@/lib/terminal/studio-preset";

export const metadata: Metadata = { title: "Agent Studio" };
export const dynamic = "force-dynamic";

const clamp = (value: number, min: number, max: number, fallback: number) => (Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback);

export default async function StudioPage({ searchParams }: PageProps<"/studio">) {
  const client = db();
  // Perps markets too: the Studio builds paper perps agents (it shows them under Perps).
  const [market, address, params, liveTokens] = await Promise.all([getMarket(client, { perps: true }), getSessionAddress(), searchParams, liveTokenAddresses(client)]);
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  // "Copy to Studio" on /agents and agent pages: start from a published agent's settings. Unknown or private ids open a blank Studio.
  const fromId = first(params.from);
  const [[mine, credits], source] = await Promise.all([
    address ? Promise.all([listAgentsByOwner(client, address), getCredits(client, address)]) : Promise.resolve([[], null] as const),
    fromId ? getAgentTemplate(client, fromId) : Promise.resolve(null),
  ]);
  const rules = source?.strategy === "custom" ? parseRules(source.rules, { venue: source.venue }).rules : null;
  // "Make this an agent" on /trade/<market>: Vol Trend on that one perp, on paper (lib/terminal/studio-preset.ts).
  const volTrend = !fromId && first(params.preset) === "vol-trend" ? volTrendTemplate(first(params.market) ?? "") : null;
  const template: StudioTemplate | null = volTrend
    ? volTrend
    : fromId && source && (source.strategy !== "custom" || rules)
      ? {
          id: fromId,
          name: source.name,
          strategy: source.strategy,
          venue: source.venue,
          rules,
          symbols: source.symbols,
          // Same ranges as the Studio sliders.
          maxPositionPct: clamp(source.maxPositionPct, 10, 100, 33),
          stopLossPct: clamp(source.stopLossPct, 2, 25, 8),
          dca: source.dca,
          sizing: source.sizing,
          leverage: source.leverage,
        }
      : null;
  // Reuse this page request and its existing session. Only the approved address can receive funds.
  const country = countryFromHeaders(await headers());
  return (
    <Studio
      fundingRevision={(await cookies()).get(studioRevision)?.value}
      fundingOwner={country && !isLiveBlockedCountry(country) ? address : null}
      market={market}
      liveTokens={liveTokens}
      activeCount={mine.filter((agent) => agent.status === "active").length}
      initialStrategy={first(params.strategy)}
      initialStock={first(params.stock)}
      initialLive={first(params.mode) === "live"}
      credits={credits}
      template={template}
    />
  );
}
