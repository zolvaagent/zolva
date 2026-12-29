import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * The trading wallet of an account (2026-12-29).
 *
 * An email or Google account logs in with the Privy embedded wallet it also trades from. A browser
 * wallet account cannot: MetaMask or Rabby will not sign for an agent every hour. It gets a separate
 * embedded wallet, linked once in trading_wallets after Privy confirmed that one Privy user holds both
 * (linkTradingWallet in lib/live/onboard.ts).
 *
 * Everything that needs the wallet an account trades from reads it here, by owner. It never comes from a request.
 */

export type LinkedAccount = { type: string; address?: string | null; chain_type?: string; wallet_client_type?: string | null; connector_type?: string | null };

const ADDRESS = /^0x[0-9a-f]{40}$/;
const isEmbedded = (account: LinkedAccount) => account.wallet_client_type === "privy" || account.connector_type === "embedded";

/**
 * The embedded wallet of a Privy user who also logged in to Privy with `owner`, their browser wallet.
 * Null when the user does not hold `owner`, or does not have exactly one embedded wallet to trade from.
 */
export function pickTradingWallet(owner: string, accounts: LinkedAccount[]): string | null {
  const wallets = accounts
    .filter((account) => account.type === "wallet" && account.chain_type === "ethereum")
    .map((account) => ({ address: (account.address ?? "").toLowerCase(), embedded: isEmbedded(account) }))
    .filter((wallet) => ADDRESS.test(wallet.address));
  if (!wallets.some((wallet) => !wallet.embedded && wallet.address === owner.toLowerCase())) return null;
  const embedded = wallets.filter((wallet) => wallet.embedded);
  return embedded.length === 1 ? embedded[0].address : null;
}

export type TradingWalletLink = { owner: string; address: string; privy_wallet_id: string };

/** The trading wallet linked to an account, or null when it has none (email and Google accounts never do). */
export async function linkedTradingWallet(db: SupabaseClient, owner: string): Promise<TradingWalletLink | null> {
  const { data, error } = await db.from("trading_wallets").select("owner, address, privy_wallet_id").eq("owner", owner).maybeSingle();
  if (error) throw new Error(`Loading the trading wallet failed: ${error.message}`);
  return data;
}

/** The account a wallet is the trading wallet of, or null. */
export async function tradingWalletOwner(db: SupabaseClient, address: string): Promise<string | null> {
  const { data, error } = await db.from("trading_wallets").select("owner").eq("address", address).maybeSingle();
  if (error) throw new Error(`Loading the trading wallet failed: ${error.message}`);
  return data?.owner ?? null;
}
