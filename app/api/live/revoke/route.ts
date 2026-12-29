import { NextResponse } from "next/server";

import { getSessionAddress } from "@/lib/auth/session";
import { linkedTradingWallet } from "@/lib/live/trading-wallet";
import { db } from "@/lib/supabase";

/**
 * Called after the owner removed Zolva's signer from their wallet: pauses
 * their live agents (they could no longer sign) and takes the wallet off the
 * live allowlist. Paper agents are untouched. A browser wallet account keeps its
 * trading wallet link, so it can still find and export that wallet.
 */
export async function POST() {
  const owner = await getSessionAddress();
  if (!owner) return NextResponse.json({ error: "Please log in first." }, { status: 401 });
  const client = db();
  let tradingWallet = owner;
  try {
    tradingWallet = (await linkedTradingWallet(client, owner))?.address ?? owner;
  } catch (cause) {
    console.error(cause);
    return NextResponse.json({ error: "Loading your wallet failed. Please try again." }, { status: 500 });
  }
  const { data: paused, error } = await client.from("agents").update({ status: "paused" }).eq("owner", owner).eq("trading_wallet", tradingWallet).eq("mode", "live").eq("status", "active").select("id");
  if (error) return NextResponse.json({ error: "Pausing your live agents failed. Please try again." }, { status: 500 });
  const { error: listError } = await client.from("live_wallets").delete().eq("address", tradingWallet).eq("owner", owner);
  if (listError) return NextResponse.json({ error: "Removing the wallet from live trading failed. Please try again." }, { status: 500 });
  return NextResponse.json({ ok: true, paused: paused?.length ?? 0 });
}
