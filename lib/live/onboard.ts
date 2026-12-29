import "server-only";

import { PrivyClient } from "@privy-io/node";
import type { SupabaseClient } from "@supabase/supabase-js";
import { erc20Abi, type Hex, type PublicClient } from "viem";

import { env } from "../env.ts";
import { applicationStatus, isLiveApproved, type ApplicationStatus } from "./applications.ts";
import { livePolicyRules, USDG } from "./contracts.ts";
import { linkedTradingWallet, pickTradingWallet, tradingWalletOwner, type LinkedAccount } from "./trading-wallet.ts";

/**
 * Self-serve real money onboarding (2026-11-10). What the owner did by hand with
 * `npm run live:setup` and `live:agent`, for any user with a Privy embedded wallet:
 *
 * 1. prepare: create a Privy policy for this one wallet (only router approvals and
 *    Uniswap swaps of allowlisted tokens, paid back into the same wallet, on Robinhood
 *    Chain) and return it with Zolva's signer id.
 * 2. the browser adds Zolva's signer to the wallet with that policy (privy.addSigner).
 * 3. confirm: read the wallet from Privy and only allowlist it (live_wallets) once the
 *    signer is really on it with exactly that policy.
 *
 * An account that logs in with a browser wallet first does a "link" step: it logs in to Privy with
 * that same wallet, gets an embedded wallet there, and the server stores it as the account's trading
 * wallet (lib/live/trading-wallet.ts). The three steps above then run on the trading wallet.
 *
 * The database then accepts a live agent for the wallet (live_agent_guard), and the
 * hourly runner trades it under the global limits in live_settings.
 *
 * The wallet has to finish the real money sign-up first (lib/live/applications.ts): prepare and
 * confirm refuse it until then, and refuse a wallet the owner blocked.
 */

export class LiveOnboardError extends Error {}

const NOT_APPROVED = "Turn on real money for your wallet first, with the form above.";

type Signer = { signerId: string; privy: PrivyClient };

/** Zolva's signer and a Privy client, or a clear error when real money is not configured. */
function signer(): Signer {
  const config = env.privy;
  const signerId = env.privySignerId;
  if (!config || !signerId || !env.privyAuthorizationKey) throw new LiveOnboardError("Real money trading is not available right now.");
  return { signerId, privy: new PrivyClient({ appId: config.appId, appSecret: config.appSecret }) };
}

/** The Privy embedded wallet behind an address, or an error for external wallets. */
async function embeddedWallet(privy: PrivyClient, address: string) {
  const found = (await privy.wallets().list({ address, chain_type: "ethereum" })).data?.[0];
  if (!found) throw new LiveOnboardError("Real money needs a trading wallet made by Zolva. Create yours in the step above.");
  return found;
}

/** Tokens a live agent may trade: USDG and every enabled market with a v3 USDG pool. */
async function liveTokens(db: SupabaseClient): Promise<string[]> {
  const { data, error } = await db.from("tokens").select("address").eq("enabled", true).eq("pool_kind", "v3");
  if (error) throw new Error(`Loading tokens failed: ${error.message}`);
  return [USDG, ...data.map((row) => row.address.toLowerCase())];
}

/** The wallet this account trades from: its linked trading wallet, or the wallet it logs in with. */
async function tradingWalletFor(db: SupabaseClient, owner: string): Promise<string> {
  const link = await linkedTradingWallet(db, owner);
  if (link) return link.address;
  // Someone logged in with a wallet that already trades for another account: two accounts must not share one.
  if (await tradingWalletOwner(db, owner)) throw new LiveOnboardError("This wallet already trades for another Zolva account. Log in with that account instead.");
  return owner;
}

/**
 * Browser wallet accounts: stores the embedded wallet of the Privy user behind `accessToken` as the
 * trading wallet of `owner`. Privy only adds a browser wallet to a user after checking a signature from
 * it, so a user holding both `owner` and the embedded wallet proves they belong to one person. The link
 * is permanent; doing it again with the same wallet changes nothing.
 */
export async function linkTradingWallet(db: SupabaseClient, owner: string, accessToken: unknown): Promise<string> {
  if (typeof accessToken !== "string" || !accessToken) throw new LiveOnboardError("Unknown request.");
  if (!(await isLiveApproved(db, owner))) throw new LiveOnboardError(NOT_APPROVED);
  const { privy } = signer();
  const claims = await privy
    .utils()
    .auth()
    .verifyAccessToken(accessToken)
    .catch(() => null);
  if (!claims) throw new LiveOnboardError("Your wallet could not be verified. Please try again.");
  // Fetched fresh: the embedded wallet was often made seconds ago.
  const user = await privy.users()._get(claims.user_id);
  const address = pickTradingWallet(owner, user.linked_accounts as LinkedAccount[]);
  if (!address) throw new LiveOnboardError("That was not the wallet you logged in to Zolva with. Switch your wallet back to that account, then try again.");

  const existing = await linkedTradingWallet(db, owner);
  if (existing) {
    if (existing.address !== address) throw new LiveOnboardError("Your account already has a trading wallet.");
    return address;
  }
  // An embedded wallet that is a Zolva account of its own keeps its agents and money there.
  const { data: account, error: accountError } = await db.from("wallets").select("address").eq("address", address).maybeSingle();
  if (accountError) throw new Error(`Checking the wallet failed: ${accountError.message}`);
  if (account) throw new LiveOnboardError("That wallet already has its own Zolva account. Log in with email or Google to use it.");

  const wallet = await embeddedWallet(privy, address);
  const { error } = await db.from("trading_wallets").insert({ owner, address, privy_user_id: claims.user_id, privy_wallet_id: wallet.id });
  if (error) {
    // Two clicks at once: the first one linked it, and the second finds the same wallet.
    if (error.code === "23505" && (await linkedTradingWallet(db, owner))?.address === address) return address;
    if (error.code === "23505") throw new LiveOnboardError("That wallet is already the trading wallet of another account.");
    throw new Error(`Linking the trading wallet failed: ${error.message}`);
  }
  return address;
}

/** Step 1: a fresh policy for this wallet. Returns what the browser needs to add the signer. */
export async function prepareLiveWallet(db: SupabaseClient, owner: string): Promise<{ signerId: string; policyId: string; tradingWallet: string }> {
  if (!(await isLiveApproved(db, owner))) throw new LiveOnboardError(NOT_APPROVED);
  const { signerId, privy } = signer();
  const tradingWallet = await tradingWalletFor(db, owner);
  await embeddedWallet(privy, tradingWallet);
  const policy = await privy.policies().create({
    version: "1.0",
    chain_type: "ethereum",
    name: `Zolva live ${tradingWallet.slice(0, 8)}`,
    // The SDK types each condition as a union; the rule objects follow it field for field.
    // Swaps pay out to the trading wallet, never to the login wallet.
    rules: livePolicyRules(tradingWallet, await liveTokens(db)) as never,
  });
  return { signerId, policyId: policy.id, tradingWallet };
}

/** Step 3: allowlist the wallet once Zolva's signer is on it with this policy. */
export async function confirmLiveWallet(db: SupabaseClient, owner: string, policyId: unknown): Promise<void> {
  if (typeof policyId !== "string" || !policyId) throw new LiveOnboardError("Unknown request.");
  if (!(await isLiveApproved(db, owner))) throw new LiveOnboardError(NOT_APPROVED);
  const { signerId, privy } = signer();
  const tradingWallet = await tradingWalletFor(db, owner);
  const wallet = await embeddedWallet(privy, tradingWallet);
  const signers = (wallet.additional_signers ?? []) as { signer_id: string; override_policy_ids?: string[] }[];
  const granted = signers.some((item) => item.signer_id === signerId && (item.override_policy_ids ?? []).includes(policyId));
  if (!granted) throw new LiveOnboardError("Zolva's signer is not on your wallet yet. Approve it in the Privy window, then try again.");
  const { error } = await db
    .from("live_wallets")
    .upsert({ address: tradingWallet, owner, privy_wallet_id: wallet.id, policy_id: policyId, note: "self-serve" }, { onConflict: "address" });
  if (error) throw new Error(`Allowlisting failed: ${error.message}`);
}

export type LiveStatus = {
  /** The account this status is for, so a page never shows one account's wallet to another. */
  owner: string;
  /** The wallet to fund and trade from: the linked trading wallet, or the login wallet itself. */
  tradingWallet: string;
  /** A browser wallet account with its own trading wallet. */
  linked: boolean;
  /** Allowlisted, so a live agent can be launched. */
  enabled: boolean;
  /** USDG in the wallet (token units) and ETH for gas (ether). */
  usdg: number;
  eth: number;
  /** The wallet's real money sign-up: only "approved" may set up the signer and launch. */
  application: ApplicationStatus;
  /** Limits from live_settings (spot cap: max_spot_capital_usd). */
  maxCapitalUsd: number;
  dailyVolumeUsd: number;
  /** Real money is switched on globally. */
  open: boolean;
  /** The owner already runs a live agent (one at a time). */
  hasActiveLiveAgent: boolean;
};

/** Everything the Studio needs to show the real money steps for a wallet. */
export async function liveStatus(db: SupabaseClient, chain: PublicClient, owner: string): Promise<LiveStatus> {
  const link = await linkedTradingWallet(db, owner);
  const tradingWallet = link?.address ?? owner;
  const [listed, settings, active, usdgRaw, ethWei, application] = await Promise.all([
    db.from("live_wallets").select("address").eq("address", tradingWallet).eq("owner", owner).maybeSingle(),
    db.from("live_settings").select("enabled, max_spot_capital_usd, daily_volume_usd").eq("id", 1).single(),
    db.from("agents").select("id", { count: "exact", head: true }).eq("owner", owner).eq("mode", "live").eq("status", "active"),
    chain.readContract({ address: USDG as Hex, abi: erc20Abi, functionName: "balanceOf", args: [tradingWallet as Hex] }).catch(() => 0n),
    chain.getBalance({ address: tradingWallet as Hex }).catch(() => 0n),
    applicationStatus(db, owner),
  ]);
  if (settings.error) throw new Error(`Loading live settings failed: ${settings.error.message}`);
  return {
    owner,
    tradingWallet,
    linked: Boolean(link),
    // Allowlisted and approved: a wallet allowlisted before the sign-up form existed still has to fill it in.
    enabled: Boolean(listed.data) && application === "approved",
    application,
    usdg: Number(usdgRaw) / 1e6,
    eth: Number(ethWei) / 1e18,
    maxCapitalUsd: Number(settings.data.max_spot_capital_usd),
    dailyVolumeUsd: Number(settings.data.daily_volume_usd),
    open: Boolean(settings.data.enabled),
    hasActiveLiveAgent: (active.count ?? 0) > 0,
  };
}
