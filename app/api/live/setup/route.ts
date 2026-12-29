import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";

import { BLOCKED_MESSAGE, countryFromHeaders, isBlockedCountry, isLiveBlockedCountry, LIVE_BLOCKED_MESSAGE } from "@/lib/auth/geo";
import { getSessionAddress, LOGIN_METHOD_COOKIE } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { recordFunnelEvent } from "@/lib/funnel-server";
import { adminChats, ApplicationError, applicationMessage, parseApplication, submitApplication } from "@/lib/live/applications";
import { confirmLiveWallet, linkTradingWallet, liveStatus, LiveOnboardError, prepareLiveWallet } from "@/lib/live/onboard";
import { createChainClient } from "@/lib/prices/onchain";
import { db } from "@/lib/supabase";
import { sendTelegram } from "@/lib/telegram";

/**
 * Self-serve real money setup for the logged-in wallet (lib/live/onboard.ts).
 *
 * GET: the wallet's live status (application, allowlisted, trading wallet, USDG and ETH, limits), plus
 *   externalWallet when the login was a browser wallet that has no trading wallet yet. That only picks what
 *   the page shows; link, prepare and confirm check with Privy.
 * POST { step: "apply", notUsPerson, venue, capitalUsd, contact?, note?, termsAccepted, riskAccepted }:
 *   turn real money on for this wallet; the owner's linked Telegram hears about it.
 * POST { step: "link", accessToken }: browser wallet accounts only, stores their trading wallet.
 * POST { step: "prepare" }: a new policy for this wallet, plus Zolva's signer id.
 * POST { step: "confirm", policyId }: allowlist the wallet once the signer is on it.
 */
export async function GET() {
  const owner = await getSessionAddress();
  if (!owner) return NextResponse.json({ error: "Please log in first." }, { status: 401 });
  try {
    const status = await liveStatus(db(), createChainClient(env.robinhoodRpcUrl), owner);
    // A wallet that finished the setup is Zolva's own, whatever the login cookie says.
    const externalWallet = !status.enabled && !status.linked && (await cookies()).get(LOGIN_METHOD_COOKIE)?.value === "wallet";
    return NextResponse.json({ ...status, externalWallet });
  } catch (cause) {
    console.error(cause);
    return NextResponse.json({ error: "Loading your wallet failed. Please try again." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const owner = await getSessionAddress();
  if (!owner) return NextResponse.json({ error: "Please log in first." }, { status: 401 });
  const country = countryFromHeaders(request.headers);
  if (isBlockedCountry(country)) return NextResponse.json({ error: BLOCKED_MESSAGE }, { status: 451 });
  if (isLiveBlockedCountry(country)) return NextResponse.json({ error: LIVE_BLOCKED_MESSAGE }, { status: 451 });

  const body = (await request.json().catch(() => null)) as { step?: unknown; policyId?: unknown; accessToken?: unknown } | null;
  try {
    if (body?.step === "apply") {
      const parsed = parseApplication(body);
      if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
      await submitApplication(db(), owner, parsed.value, country);
      await notifyOwner(applicationMessage(owner.toLowerCase(), parsed.value, country));
      await recordFunnelEvent(db(), request, "real_money_step", owner, `apply ${parsed.value.venue}`);
      return NextResponse.json({ ok: true, application: "approved" });
    }
    if (body?.step === "link") {
      const tradingWallet = await linkTradingWallet(db(), owner, body.accessToken);
      await recordFunnelEvent(db(), request, "real_money_step", owner, "link");
      return NextResponse.json({ ok: true, tradingWallet });
    }
    if (body?.step === "prepare") {
      const prepared = await prepareLiveWallet(db(), owner);
      await recordFunnelEvent(db(), request, "real_money_step", owner, "prepare");
      return NextResponse.json(prepared);
    }
    if (body?.step === "confirm") {
      await confirmLiveWallet(db(), owner, body.policyId);
      await recordFunnelEvent(db(), request, "real_money_step", owner, "confirm");
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "Unknown request." }, { status: 400 });
  } catch (cause) {
    if (cause instanceof LiveOnboardError || cause instanceof ApplicationError) return NextResponse.json({ error: cause.message }, { status: 400 });
    console.error(cause);
    return NextResponse.json({ error: "Setting up real money failed. Please try again." }, { status: 500 });
  }
}

/** Best effort: a Telegram failure never fails the sign-up. */
async function notifyOwner(text: string) {
  const token = env.telegramBotToken;
  if (!token) return;
  try {
    for (const chat of await adminChats(db())) await sendTelegram(token, chat, text);
  } catch (cause) {
    console.error("live application notice failed", cause instanceof Error ? cause.message : cause);
  }
}
