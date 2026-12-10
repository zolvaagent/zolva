import "server-only";

import { getCloudflareContext } from "@opennextjs/cloudflare";

/**
 * Reads a required secret. On Cloudflare these are Worker secrets, locally
 * they come from .dev.vars. Both reach the Cloudflare context; `next dev`
 * does not copy .dev.vars into process.env, so the context is read first.
 *
 * Blank counts as missing: copying .dev.vars.example produces empty values,
 * and an empty key should fail loudly here rather than as a vague 401 later.
 */
function required(name: keyof CloudflareEnv & string): string {
  const fromContext: unknown = getCloudflareContext().env[name];
  const raw = typeof fromContext === "string" ? fromContext : process.env[name];
  const value = raw?.trim();
  if (!value) {
    throw new MissingEnvError(name);
  }
  return value;
}

/** Reads an optional setting; blank or absent returns null. */
function optional(name: string): string | null {
  const fromContext: unknown = (getCloudflareContext().env as unknown as Record<string, unknown>)[name];
  const raw = typeof fromContext === "string" ? fromContext : process.env[name];
  return raw?.trim() || null;
}

export class MissingEnvError extends Error {
  constructor(readonly variable: string) {
    super(`Missing environment variable ${variable}. See .dev.vars.example.`);
    this.name = "MissingEnvError";
  }
}

export const env = {
  get supabaseUrl() {
    return required("SUPABASE_URL");
  },
  get supabaseServiceRoleKey() {
    return required("SUPABASE_SERVICE_ROLE_KEY");
  },
  /** Shared secret pg_cron sends to /api/cron/tick. */
  get cronSecret() {
    return required("CRON_SECRET");
  },
  /** Robinhood Chain RPC (Alchemy); the URL contains the API key. Hourly prices are read through it. */
  get robinhoodRpcUrl() {
    return required("ROBINHOOD_RPC_URL");
  },
  /** HMAC key for the wallet session cookie. */
  get sessionSecret() {
    return required("SESSION_SECRET");
  },
  /**
   * Privy app (email and Google login). Optional: without both values the
   * app offers wallet login only. The app ID is public; the secret is not.
   */
  /** OpenRouter key for the AI co-pilot. Absent = co-pilot off, agents trade on their rules alone. */
  get openRouterKey(): string | null {
    return optional("OPENROUTER_API_KEY");
  },
  /** Orbio key (orbio.so), only for the strategy writer experiment (lib/ai/providers.ts). Absent = OpenRouter only. */
  get orbioKey(): string | null {
    return optional("ORBIO_API_KEY");
  },
  /** "orbio" sends strategy-writer calls to Orbio first (needs ORBIO_API_KEY); anything else or unset = OpenRouter. */
  get aiWriterProvider(): string | null {
    return optional("AI_WRITER_PROVIDER");
  },
  /** Most all AI reviews together may cost per UTC day, in USD (the global brake). Default $5. */
  get aiDailyBudgetUsd(): number {
    const value = Number(optional("AI_DAILY_BUDGET_USD") ?? 5);
    return Number.isFinite(value) && value >= 0 ? value : 5;
  },
  /**
   * Real money spike (owner only, local): the Privy signer (key quorum) and
   * policy created by `npm run live:setup`. Null until that has run.
   */
  /**
   * Live executor: the private key of Zolva's Privy signer, used to sign
   * swaps for allowlisted wallets under their policy. Null keeps live trading off.
   */
  get privyAuthorizationKey(): string | null {
    return optional("PRIVY_AUTHORIZATION_KEY");
  },
  /** Telegram bot (Wallet Guardian alerts). Null keeps Telegram off; alerts stay in the app. */
  get telegramBotToken(): string | null {
    return optional("TELEGRAM_BOT_TOKEN");
  },
  /** The bot's public username (without @), for the t.me link on /guardian. */
  get telegramBotUsername(): string | null {
    return optional("TELEGRAM_BOT_USERNAME");
  },
  /** Shared secret for the zolva-lighter Worker (perps live); null keeps perps live off. */
  get lighterInternalToken(): string | null {
    return optional("LIGHTER_INTERNAL_TOKEN");
  },
  /** Turns on /api/dev/live-sign-check (local wrangler dev only; never set as a Worker secret). */
  get liveSignCheck(): boolean {
    return optional("LIVE_SIGN_CHECK") === "1";
  },
  /**
   * Trench agents (docs/rushr-integration-plan.md): 32-byte base64 key that encrypts each agent's
   * Rushr API key at rest. Null keeps Rushr sign-up (and so trench agents) off.
   */
  get trenchKeySecret(): string | null {
    return optional("TRENCH_KEY_SECRET");
  },
  /** getxapi.com key for the per-token X checks of trench agents. Null: tokens needing X checks are never bought. */
  get xApiKey(): string | null {
    return optional("X_API_KEY");
  },
  /** Octio premium pilot key (docs/outreach-octio.md). Null keeps the pilot off; the pilot ends by deleting the secret. */
  get octioApiKey(): string | null {
    return optional("OCTIO_API_KEY");
  },
  /** OpenRouter model for the per-token narrative veto. Default: the cheapest lite model. */
  get trenchNarrativeModel(): string {
    return optional("TRENCH_NARRATIVE_MODEL") ?? "anthropic/claude-haiku-5.5";
  },
  /** Zolva's Privy signer (key quorum) that self-serve live wallets add, with their own policy. */
  get privySignerId(): string | null {
    return optional("PRIVY_SIGNER_ID");
  },
  get liveSigner(): { signerId: string; policyId: string } | null {
    const signerId = optional("PRIVY_SIGNER_ID");
    const policyId = optional("PRIVY_LIVE_POLICY_ID");
    return signerId && policyId ? { signerId, policyId } : null;
  },
  /**
   * The ZOLVA token for holder tiers (docs/ai-and-token-plan.md section 11). Null until the
   * token launches: then every account stays on the Free tier.
   */
  get zolvaToken(): { address: `0x${string}`; decimals: number } | null {
    const address = optional("ZOLVA_TOKEN_ADDRESS")?.toLowerCase();
    if (!address || !/^0x[0-9a-f]{40}$/.test(address)) return null;
    const decimals = Number(optional("ZOLVA_TOKEN_DECIMALS") ?? 18);
    return { address: address as `0x${string}`, decimals: Number.isInteger(decimals) && decimals >= 0 ? decimals : 18 };
  },
  /**
   * Public links for the launched ZOLVA token (scripts/token-launch.mts writes both): its main
   * pool (GeckoTerminal page) and the page where people trade it (Pons). Either may be null.
   */
  get zolvaLinks(): { pool: `0x${string}` | null; tradeUrl: string | null } {
    const pool = optional("ZOLVA_POOL_ADDRESS")?.toLowerCase();
    const tradeUrl = optional("ZOLVA_TRADE_URL");
    return {
      // A pool contract (v2/v3, 20 bytes) or a Uniswap v4 pool id (32 bytes).
      pool: pool && /^0x([0-9a-f]{40}|[0-9a-f]{64})$/.test(pool) ? (pool as `0x${string}`) : null,
      tradeUrl: tradeUrl && /^https:\/\//.test(tradeUrl) ? tradeUrl : null,
    };
  },
  /**
   * Zolva's swap fee (lib/swap-zolva.ts SwapFee), in basis points: 0 or unset is off, at most 100.
   * On ZOLVA buys the fee is burnt; on the other fee pairs it goes to SWAP_FEE_RECIPIENT, and
   * without a valid recipient those pairs pay no fee. Stock and imported tokens never pay it.
   */
  get swapFee(): { bps: number; recipient: `0x${string}` | null } | null {
    const bps = Number(optional("SWAP_FEE_BPS") ?? 0);
    if (!Number.isInteger(bps) || bps <= 0 || bps > 100) return null;
    const recipient = optional("SWAP_FEE_RECIPIENT")?.toLowerCase();
    return { bps, recipient: recipient && /^0x[0-9a-f]{40}$/.test(recipient) ? (recipient as `0x${string}`) : null };
  },
  /**
   * Premium API over x402 (lib/x402). Off unless X402_ENABLED is "1" and Zolva's
   * receiving address is set; then paid endpoints answer 402 with a USDG price.
   */
  get x402(): { payTo: `0x${string}` } | null {
    const payTo = optional("X402_PAY_TO")?.toLowerCase();
    if (optional("X402_ENABLED") !== "1" || !payTo || !/^0x[0-9a-f]{40}$/.test(payTo)) return null;
    return { payTo: payTo as `0x${string}` };
  },
  /**
   * Where USDG credit top-ups are paid (lib/usdg-topup.ts): CREDITS_PAY_TO, or else Zolva's
   * x402 receiving address. Null when neither is set: then the USDG top-up stays off.
   */
  get creditsPayTo(): `0x${string}` | null {
    const payTo = (optional("CREDITS_PAY_TO") ?? optional("X402_PAY_TO"))?.toLowerCase();
    return payTo && /^0x[0-9a-f]{40}$/.test(payTo) ? (payTo as `0x${string}`) : null;
  },
  /** The Privy server wallet that settles x402 payments and pays their gas (scripts/x402-relayer-setup.mts). */
  get x402Relayer(): { walletId: string; address: `0x${string}` } | null {
    const walletId = optional("X402_RELAYER_WALLET_ID");
    const address = optional("X402_RELAYER_ADDRESS")?.toLowerCase();
    if (!walletId || !address || !/^0x[0-9a-f]{40}$/.test(address)) return null;
    return { walletId, address: address as `0x${string}` };
  },
  /** The notary wallet that writes rules fingerprints on chain (lib/agents/anchor.ts, scripts/notary-setup.mts). */
  get notary(): { walletId: string; address: `0x${string}` } | null {
    const walletId = optional("PRIVY_NOTARY_WALLET_ID");
    const address = optional("NOTARY_WALLET")?.toLowerCase();
    if (!walletId || !address || !/^0x[0-9a-f]{40}$/.test(address)) return null;
    return { walletId, address: address as `0x${string}` };
  },
  get privy(): { appId: string; appSecret: string } | null {
    const appId = optional("PRIVY_APP_ID");
    const appSecret = optional("PRIVY_APP_SECRET");
    return appId && appSecret ? { appId, appSecret } : null;
  },
};
