"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

import { useAuth } from "@/components/ui/Providers";
import { Select } from "@/components/ui/Select";
import type { LighterAccount } from "@/lib/live/lighter";
import { formatPrice } from "@/lib/terminal/chart";
import {
  browserWalletSigner,
  cancelOrder,
  connectAccount,
  forgetSession,
  loadSession,
  ownedAccounts,
  placeOrders,
  readAccount,
  readAccountFills,
  readMarket,
  readOpenOrders,
  sessionRaw,
  setLeverage,
  withdrawUsdg,
  type LighterSession,
  type MessageSigner,
} from "@/lib/terminal/lighter-browser";
import {
  depositCalls,
  LEVERAGE_CHOICES,
  LIGHTER_FUNDS,
  MARKET_SLIPPAGE_BPS,
  MAX_ORDER_USD,
  planClose,
  planTicket,
  usdgRaw,
  type LighterSubAccount,
  type OpenOrder,
  type OrderPlanResult,
  type OrderTicket,
  type OwnFill,
} from "@/lib/terminal/lighter-trade";
import { TERMINAL_MARKETS, type TerminalMarket } from "@/lib/terminal/markets";
import { hasInjectedWallet, sendFromBrowserWallet, WalletError } from "@/lib/wallet-client";

/**
 * Zolva Terminal v1: manual orders on the user's own Lighter account. The account belongs to the wallet the user
 * logged in to Zolva with (the Privy wallet for email and Google logins), so there is no separate "connect" step:
 * log in, deposit USDG once (the first deposit creates the Lighter account), enable trading with one signed message,
 * trade. Orders are signed in this browser with Lighter's own signer and sent straight to Lighter
 * (lib/terminal/lighter-browser.ts); Zolva's server never sees the key or holds the money.
 *
 * Exports the order panel (right column) and the Positions and Open orders tabs (under the chart). They share the
 * key (useTradeSession) and the account (useLighterAccount), so the account is read once however many parts show it.
 */

export type LoginMethod = "privy" | "wallet" | null;

// ---------- Shared state ----------

// The key lives in localStorage, one entry per login; React reads it through an external store so server and first
// render agree (null).
const sessionListeners = new Set<() => void>();
const sessionCache = new Map<string, { raw: string | null; value: LighterSession | null }>();
function sessionSnapshot(address: string): LighterSession | null {
  const raw = sessionRaw(address);
  const cached = sessionCache.get(address);
  if (cached && cached.raw === raw) return cached.value;
  const value = loadSession(address);
  sessionCache.set(address, { raw, value });
  return value;
}
const notifySession = () => sessionListeners.forEach((listener) => listener());
function subscribeSession(listener: () => void) {
  sessionListeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    sessionListeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/** The Zolva login and, when trading is enabled in this browser, its Lighter key. */
export function useTradeSession(): { address: string | null; session: LighterSession | null } {
  const { address } = useAuth();
  const session = useSyncExternalStore(
    subscribeSession,
    () => (address ? sessionSnapshot(address) : null),
    () => null,
  );
  return { address, session };
}

/**
 * One poller per Lighter account for every part of the page that shows it (every 10 seconds while the tab is
 * visible). `refreshAccount()` asks for a read soon after an order, a cancel or a deposit.
 */
type AccountState = { account: LighterAccount | null; error: string | null };
const emptyAccount: AccountState = { account: null, error: null };
const accountStore = { index: -1, state: emptyAccount, listeners: new Set<() => void>(), timer: 0 };

async function loadAccount(index: number) {
  if (document.hidden) return;
  try {
    const account = await readAccount(index);
    if (accountStore.index !== index) return;
    accountStore.state = { account, error: null };
  } catch (cause) {
    if (accountStore.index !== index) return;
    accountStore.state = { ...accountStore.state, error: errorText(cause, "Could not read your Lighter account.") };
  }
  accountStore.listeners.forEach((listener) => listener());
}

/** Reads the account again shortly (after an order, a cancel, a deposit or a withdrawal). */
export function refreshAccount(delayMs = 1500) {
  const index = accountStore.index;
  if (index >= 0) window.setTimeout(() => void loadAccount(index), delayMs);
}

export function useLighterAccount(session: LighterSession | null): AccountState {
  const index = session?.accountIndex ?? -1;
  // Stable per account: a new subscribe function each render would unsubscribe and start a fresh read every time.
  const subscribe = useCallback(
    (listener: () => void) => {
      if (index < 0) return () => undefined;
      accountStore.listeners.add(listener);
      if (accountStore.index !== index) {
        window.clearInterval(accountStore.timer);
        accountStore.index = index;
        accountStore.state = emptyAccount;
        void loadAccount(index);
        accountStore.timer = window.setInterval(() => void loadAccount(index), 10_000);
      }
      // A page opened in the background skips its reads; read as soon as it is shown.
      const onVisible = () => {
        if (!document.hidden) void loadAccount(index);
      };
      document.addEventListener("visibilitychange", onVisible);
      return () => {
        document.removeEventListener("visibilitychange", onVisible);
        accountStore.listeners.delete(listener);
        if (!accountStore.listeners.size) {
          window.clearInterval(accountStore.timer);
          accountStore.index = -1;
        }
      };
    },
    [index],
  );
  return useSyncExternalStore(
    subscribe,
    () => (index >= 0 && accountStore.index === index ? accountStore.state : emptyAccount),
    () => emptyAccount,
  );
}

/** Fired after an order or a cancel, so the open orders tab reads again. */
const ORDERS_CHANGED = "zolva:lighter-orders";

// ---------- Helpers ----------

type Status = { tone: "ok" | "error" | "busy"; text: string } | null;

const usd = (value: number) => `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const numberOrUndefined = (text: string) => (text.trim() === "" ? undefined : Number(text));
const shortAddress = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;
function errorText(cause: unknown, fallback: string): string {
  if (cause instanceof WalletError) return cause.message || "Closed in the wallet.";
  return cause instanceof Error ? cause.message : fallback;
}
const statusClass = (status: NonNullable<Status>) => (status.tone === "error" ? "tp-msg tp-msg--error" : status.tone === "busy" ? "tp-msg term-loading" : "tp-msg tp-msg--ok");
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const symbolOf = (marketId: number, fallback: string) => TERMINAL_MARKETS.find((entry) => entry.lighterMarketId === marketId)?.symbol ?? fallback;

/** How this login signs and sends: the Privy window for email and Google, the browser wallet for wallet logins. */
function useWalletActions(address: string, loginMethod: LoginMethod) {
  const { privy } = useAuth();
  const privyHandle = () => {
    const handle = privy();
    if (!handle) throw new Error("Zolva's wallet is still loading. Try again in a moment.");
    return handle;
  };
  const signMessage: MessageSigner = async (message) => {
    if (loginMethod !== "privy") return browserWalletSigner(address)(message);
    return privyHandle().signMessage(address, message, {
      title: "Enable trading on Lighter",
      description: "Adds a trading key for this browser to your Lighter account. Free, not a transaction. The key can trade, and can send money back to this wallet only.",
      buttonText: "Enable trading",
    });
  };
  const send = async (to: string, data: `0x${string}`): Promise<`0x${string}`> => {
    if (loginMethod === "privy") return privyHandle().sendTransaction(address, to, data);
    if (!hasInjectedWallet()) throw new Error("No wallet found in this browser. Open Zolva where your wallet is.");
    return sendFromBrowserWallet(to, data, "The wallet did not send the transaction.");
  };
  return { signMessage, send };
}

/** Waits for a Robinhood Chain transaction through /api/terminal/wallet (up to about 2 minutes). */
async function waitForTx(hash: string): Promise<void> {
  for (let attempt = 0; attempt < 60; attempt++) {
    await pause(2000);
    const body = (await fetch(`/api/terminal/wallet?tx=${hash}`)
      .then((response) => response.json())
      .catch(() => null)) as { status?: string } | null;
    if (body?.status === "confirmed") return;
    if (body?.status === "failed") throw new Error("The transaction failed on chain.");
  }
  throw new Error("The transaction has not confirmed yet. Check your wallet, then reload.");
}

/** A typed USDG amount: raw units and dollars, or why it cannot be used. */
function readAmount(text: string, max: number | null, overMax: string): { raw: bigint | null; value: number; problem: string | null } {
  const raw = usdgRaw(text);
  const value = raw === null ? 0 : Number(raw) / 10 ** LIGHTER_FUNDS.decimals;
  let problem: string | null = null;
  if (text.trim() === "") problem = null;
  else if (raw === null) problem = "Type an amount in dollars.";
  else if (value < LIGHTER_FUNDS.minUsd) problem = `Lighter takes at least $${LIGHTER_FUNDS.minUsd}.`;
  else if (max !== null && value > max) problem = overMax;
  return { raw, value, problem };
}

/** A row of the panel: a label on the left, a value on the right. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="tp-row">
      <span>{label}</span>
      <span>{children}</span>
    </div>
  );
}

// ---------- Funds ----------

/** Moves USDG from the login wallet to its Lighter account: approve exactly the amount, then deposit. */
function Deposit({ address, loginMethod, first, onDone }: { address: string; loginMethod: LoginMethod; first: boolean; onDone: () => void }) {
  const { send } = useWalletActions(address, loginMethod);
  const [funds, setFunds] = useState<{ usdg: number | null; eth: number | null } | null>(null);
  const [amount, setAmount] = useState("");
  const [status, setStatus] = useState<Status>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let stopped = false;
    fetch("/api/terminal/wallet")
      .then((response) => (response.ok ? (response.json() as Promise<{ usdg: string | null; ethWei: string | null }>) : null))
      .then((body) => {
        if (stopped || !body) return;
        setFunds({
          usdg: body.usdg === null ? null : Number(body.usdg) / 10 ** LIGHTER_FUNDS.decimals,
          eth: body.ethWei === null ? null : Number(body.ethWei) / 1e18,
        });
      })
      .catch(() => undefined);
    return () => {
      stopped = true;
    };
  }, [reload]);

  const { raw, problem } = readAmount(amount, funds?.usdg ?? null, "More than the USDG in your wallet.");
  const busy = status?.tone === "busy";

  const deposit = async () => {
    if (raw === null || problem) return;
    const calls = depositCalls(address, raw);
    try {
      setStatus({ tone: "busy", text: "1 of 2: approve USDG for Lighter in your wallet…" });
      await waitForTx(await send(calls.approve.to, calls.approve.data));
      setStatus({ tone: "busy", text: "2 of 2: deposit to Lighter in your wallet…" });
      await waitForTx(await send(calls.deposit.to, calls.deposit.data));
      setStatus({ tone: "ok", text: first ? "Deposited. Lighter opens your account, usually within a few minutes." : "Deposited. It shows on Lighter within a few minutes." });
      setAmount("");
      setReload((value) => value + 1);
      onDone();
    } catch (cause) {
      setStatus({ tone: "error", text: errorText(cause, "The deposit did not go through.") });
    }
  };

  return (
    <div className="tp-stack">
      {first && <p className="tp-note">Your Lighter account opens with your first deposit.</p>}
      <Row label="Wallet">{shortAddress(address)}</Row>
      <Row label="USDG in wallet">{funds === null || funds.usdg === null ? "…" : usd(funds.usdg)}</Row>
      {funds?.eth === 0 && <p className="tp-msg tp-msg--error">No ETH for gas on Robinhood Chain.</p>}
      <label className="tp-input">
        <input inputMode="decimal" placeholder="Amount" value={amount} onChange={(event) => setAmount(event.target.value)} aria-label="Deposit amount in USDG" />
        <span>USDG</span>
      </label>
      <button type="button" className="tp-action" disabled={busy || raw === null || problem !== null} onClick={deposit}>
        Deposit to Lighter
      </button>
      {problem && <p className="tp-msg tp-msg--error">{problem}</p>}
      {status && <p className={statusClass(status)}>{status.text}</p>}
    </div>
  );
}

/** Sends USDG from the Lighter account back to the login wallet (the only place Lighter pays a key's withdrawal). */
function Withdraw({ session, available, onDone }: { session: LighterSession; available: number | null; onDone: () => void }) {
  const [amount, setAmount] = useState("");
  const [status, setStatus] = useState<Status>(null);
  const { raw, value, problem } = readAmount(amount, available, "More than your available balance.");
  const busy = status?.tone === "busy";

  const withdraw = async () => {
    if (raw === null || problem) return;
    setStatus({ tone: "busy", text: "Signing in this browser and sending to Lighter…" });
    try {
      await withdrawUsdg(session, raw);
      setAmount("");
      setStatus({ tone: "ok", text: "Sent. Lighter pays it to your wallet on Robinhood Chain in about 7 minutes." });
      onDone();
    } catch (cause) {
      setStatus({ tone: "error", text: errorText(cause, "Lighter did not take the withdrawal.") });
    }
  };

  return (
    <div className="tp-stack">
      <Row label="To your wallet">{shortAddress(session.address)}</Row>
      <label className="tp-input">
        <input
          inputMode="decimal"
          placeholder="Amount"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          aria-label="Withdraw amount in USDG"
        />
        <span>USDG</span>
      </label>
      <ConfirmButton
        label="Withdraw"
        className="tp-action"
        disabled={busy || raw === null || problem !== null}
        title={`Withdraw ${usd(value)} USDG?`}
        rows={[
          ["From", `Lighter account ${session.accountIndex}`],
          ["To your wallet", shortAddress(session.address)],
          ["Amount", `${usd(value)} USDG`],
        ]}
        note="Lighter pays it to your wallet on Robinhood Chain in about 7 minutes. It cannot be undone."
        confirmLabel="Withdraw"
        onConfirm={withdraw}
      />
      {problem && <p className="tp-msg tp-msg--error">{problem}</p>}
      {status && <p className={statusClass(status)}>{status.text}</p>}
      <p className="tp-note">Lighter only pays a withdrawal to the account&apos;s own wallet.</p>
    </div>
  );
}

// ---------- Setup ----------

/** Logged in, no key in this browser yet: find the Lighter account, open it with a deposit if needed, enable trading. */
function Setup({ address, loginMethod }: { address: string; loginMethod: LoginMethod }) {
  const { signMessage } = useWalletActions(address, loginMethod);
  const [accounts, setAccounts] = useState<LighterSubAccount[] | null>(null);
  const [deposited, setDeposited] = useState(0);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Looks for the account; after a first deposit keeps looking every 10 seconds until Lighter has opened it.
  useEffect(() => {
    let stopped = false;
    let timer: number | undefined;
    const look = async () => {
      const found = await ownedAccounts(address);
      if (stopped) return;
      setAccounts(found);
      if (found.length && timer) window.clearInterval(timer);
    };
    void look();
    if (deposited > 0) timer = window.setInterval(() => void look(), 10_000);
    return () => {
      stopped = true;
      if (timer) window.clearInterval(timer);
    };
  }, [address, deposited]);

  if (accounts === null) return <p className="tp-msg term-loading">Looking for your Lighter account…</p>;
  if (!accounts.length) {
    return (
      <>
        <h3 className="tp-heading">Fund your Lighter account</h3>
        <Deposit address={address} loginMethod={loginMethod} first onDone={() => setDeposited((value) => value + 1)} />
        {deposited > 0 && <p className="tp-msg term-loading">Waiting for Lighter to open your account…</p>}
      </>
    );
  }

  // The main account comes first; sub-accounts are for later.
  const account = accounts[0];
  const enable = async () => {
    setError(null);
    setBusy(true);
    try {
      await connectAccount(address, account.index, signMessage);
      notifySession();
    } catch (cause) {
      setError(errorText(cause, "Could not enable trading."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="tp-stack">
      <h3 className="tp-heading">Enable trading</h3>
      <Row label="Lighter account">{account.index}</Row>
      <Row label="Balance">{usd(account.collateral)}</Row>
      <p className="tp-note">
        Your wallet signs one free message that adds a trading key for this browser. Orders go from here straight to Lighter; Zolva never sees the key or holds your money.
      </p>
      <ul className="tp-risks">
        <li>Real money. Perps can lose more than you expect quickly, especially with leverage.</li>
        <li>Zolva&apos;s agents and signals are not advice. Past results do not predict future results.</li>
        <li>Anyone with this device can trade your account; disconnect on shared devices.</li>
      </ul>
      <label className="tp-check">
        <input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} /> I understand and trade at my own risk
      </label>
      <button type="button" className="tp-action" disabled={!agreed || busy} onClick={enable}>
        Enable trading
      </button>
      {busy && <p className="tp-msg term-loading">Confirm in the wallet window, then Lighter adds the key…</p>}
      {error && <p className="tp-msg tp-msg--error">{error}</p>}
    </div>
  );
}

// ---------- Order form ----------

const PERCENTS = [25, 50, 75, 100];
const LEVERAGE_OPTIONS = LEVERAGE_CHOICES.map((choice) => ({ value: choice as number, label: `Cross ${choice}x` }));

function OrderForm({ session, market, lastPrice, available }: { session: LighterSession; market: TerminalMarket; lastPrice: number | null; available: number | null }) {
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [type, setType] = useState<"market" | "limit">("market");
  const [size, setSize] = useState("");
  const [limit, setLimit] = useState("");
  const [postOnly, setPostOnly] = useState(false);
  const [reduceOnly, setReduceOnly] = useState(false);
  const [withExits, setWithExits] = useState(false);
  const [stopLoss, setStopLoss] = useState("");
  const [takeProfit, setTakeProfit] = useState("");
  const [leverage, setLeverageChoice] = useState<number>(1);
  const [review, setReview] = useState<Extract<OrderPlanResult, { ok: true }> | null>(null);
  const [status, setStatus] = useState<Status>(null);

  const sizeUsd = Number(size) || 0;
  const price = type === "limit" ? Number(limit) || lastPrice : lastPrice;
  // The most this account can open at the chosen leverage, within the terminal's cap per order.
  const maxUsd = available === null ? null : Math.min(MAX_ORDER_USD, Math.floor(available * leverage));

  const ticket = (): OrderTicket => ({
    side,
    type,
    sizeUsd,
    limitPrice: type === "limit" ? Number(limit) : undefined,
    postOnly: type === "limit" && postOnly,
    reduceOnly,
    stopLoss: withExits && !reduceOnly ? numberOrUndefined(stopLoss) : undefined,
    takeProfit: withExits && !reduceOnly ? numberOrUndefined(takeProfit) : undefined,
  });

  const prepare = async () => {
    setStatus({ tone: "busy", text: "Reading the market from Lighter…" });
    try {
      const rules = await readMarket(market.lighterMarketId);
      if (!rules) throw new Error("Lighter did not return this market.");
      const plan = planTicket(ticket(), rules, lastPrice ?? rules.lastPrice);
      if (!plan.ok) {
        setStatus({ tone: "error", text: plan.reason });
        return;
      }
      setReview(plan);
      setStatus(null);
    } catch (cause) {
      setStatus({ tone: "error", text: errorText(cause, "Could not prepare the order.") });
    }
  };

  const send = async () => {
    if (!review) return;
    setStatus({ tone: "busy", text: "Signing in this browser and sending to Lighter…" });
    try {
      await placeOrders(session, review.orders);
      setReview(null);
      setSize("");
      setStatus({ tone: "ok", text: "Sent to Lighter. Positions and orders update in a few seconds." });
      refreshAccount();
      window.dispatchEvent(new Event(ORDERS_CHANGED));
    } catch (cause) {
      setStatus({ tone: "error", text: errorText(cause, "Lighter did not take the order.") });
    }
  };

  const applyLeverage = async () => {
    setStatus({ tone: "busy", text: `Setting ${leverage}x on ${market.symbol}…` });
    try {
      await setLeverage(session, market.lighterMarketId, leverage);
      setStatus({ tone: "ok", text: `${market.symbol} leverage set to ${leverage}x (cross margin).` });
    } catch (cause) {
      setStatus({ tone: "error", text: errorText(cause, "Could not set leverage.") });
    }
  };

  const busy = status?.tone === "busy";
  const sideWord = side === "buy" ? "long" : "short";
  return (
    <div className="tp-stack">
      <div className="tp-side" role="group" aria-label="Side">
        <button type="button" className={side === "buy" ? "is-long" : ""} aria-pressed={side === "buy"} onClick={() => setSide("buy")}>
          Long
        </button>
        <button type="button" className={side === "sell" ? "is-short" : ""} aria-pressed={side === "sell"} onClick={() => setSide("sell")}>
          Short
        </button>
      </div>

      <div className="tp-tabs" role="tablist" aria-label="Order type">
        <button type="button" role="tab" aria-selected={type === "market"} onClick={() => setType("market")}>
          Market
        </button>
        <button type="button" role="tab" aria-selected={type === "limit"} onClick={() => setType("limit")}>
          Limit
        </button>
        <span className="tp-tabs__lev">
          <Select value={leverage} label={`Leverage on ${market.symbol}`} options={LEVERAGE_OPTIONS} onChange={setLeverageChoice} />
          <button type="button" className="tp-link" disabled={busy} onClick={applyLeverage} title={`Set ${leverage}x on Lighter`}>
            Set
          </button>
        </span>
      </div>

      <Row label="Available to trade">{available === null ? "…" : usd(available)}</Row>

      {type === "limit" && (
        <label className="tp-input">
          <span className="tp-input__label">Price</span>
          <input inputMode="decimal" placeholder={lastPrice ? formatPrice(lastPrice, market.priceDecimals) : ""} value={limit} onChange={(event) => setLimit(event.target.value)} />
          <span>USD</span>
        </label>
      )}
      <label className="tp-input">
        <span className="tp-input__label">Size</span>
        <input inputMode="decimal" placeholder="0" value={size} onChange={(event) => setSize(event.target.value)} />
        <span>USD</span>
      </label>
      <div className="tp-percents" role="group" aria-label="Size as a share of what you can open">
        {PERCENTS.map((percent) => (
          <button key={percent} type="button" disabled={!maxUsd} onClick={() => setSize(String(Math.floor(((maxUsd ?? 0) * percent) / 100)))}>
            {percent}%
          </button>
        ))}
      </div>

      <div className="tp-checks">
        <label className="tp-check">
          <input type="checkbox" checked={reduceOnly} onChange={(event) => setReduceOnly(event.target.checked)} /> Reduce only
        </label>
        {!reduceOnly && (
          <label className="tp-check">
            <input type="checkbox" checked={withExits} onChange={(event) => setWithExits(event.target.checked)} /> TP / SL
          </label>
        )}
        {type === "limit" && (
          <label className="tp-check">
            <input type="checkbox" checked={postOnly} onChange={(event) => setPostOnly(event.target.checked)} /> Post only
          </label>
        )}
      </div>
      {withExits && !reduceOnly && (
        <div className="tp-pair">
          <label className="tp-input">
            <span className="tp-input__label">TP</span>
            <input inputMode="decimal" placeholder="price" value={takeProfit} onChange={(event) => setTakeProfit(event.target.value)} aria-label="Take profit price" />
          </label>
          <label className="tp-input">
            <span className="tp-input__label">SL</span>
            <input inputMode="decimal" placeholder="price" value={stopLoss} onChange={(event) => setStopLoss(event.target.value)} aria-label="Stop loss price" />
          </label>
        </div>
      )}

      <button type="button" className={`tp-action tp-action--${sideWord}`} disabled={busy || !sizeUsd} onClick={prepare}>
        {sideWord === "long" ? "Long" : "Short"} {market.symbol.replace("-PERP", "")}
      </button>
      {review && (
        <ConfirmDialog
          open
          onClose={() => setReview(null)}
          tone={sideWord}
          title={`${sideWord === "long" ? "Long" : "Short"} ${market.symbol}?`}
          rows={orderRows(review, ticket(), leverage, market)}
          note="Real money on your Lighter account. Fees and fills are Lighter's."
          confirmLabel={`Confirm ${sideWord}`}
          cancelLabel="Edit"
          onConfirm={send}
        />
      )}
      {status && <p className={statusClass(status)}>{status.text}</p>}

      <div className="tp-summary">
        <Row label="Order value">{sizeUsd ? usd(sizeUsd) : "–"}</Row>
        <Row label="Margin required">{sizeUsd ? usd(sizeUsd / leverage) : "–"}</Row>
        <Row label={type === "market" ? "Est. price" : "Limit price"}>{price ? `$${formatPrice(price, market.priceDecimals)}` : "–"}</Row>
        {type === "market" && <Row label="Max slippage">{MARKET_SLIPPAGE_BPS / 100}%</Row>}
        <Row label="Max per order">{usd(MAX_ORDER_USD)}</Row>
      </div>
    </div>
  );
}

/** What the confirm modal lists for a new order: the plan Lighter will get, in plain rows. */
function orderRows(plan: Extract<OrderPlanResult, { ok: true }>, ticket: OrderTicket, leverage: number, market: TerminalMarket): [string, string][] {
  const coin = market.symbol.replace(/-PERP$/, "");
  const price = plan.notionalUsd / plan.base;
  const rows: [string, string][] = [
    ["Order", `${ticket.type === "market" ? "Market" : "Limit"} ${ticket.side}`],
    ["Size", `${plan.base} ${coin}`],
    ["Value", `≈ ${usd(plan.notionalUsd)}`],
    [ticket.type === "market" ? "Est. price" : "Limit price", `$${formatPrice(price, market.priceDecimals)}`],
  ];
  if (ticket.type === "market") rows.push(["Max slippage", `${MARKET_SLIPPAGE_BPS / 100}%`]);
  rows.push(["Leverage", `Cross ${leverage}x`], ["Margin", `≈ ${usd(plan.notionalUsd / leverage)}`]);
  if (ticket.takeProfit) rows.push(["Take profit", `$${formatPrice(ticket.takeProfit, market.priceDecimals)}`]);
  if (ticket.stopLoss) rows.push(["Stop loss", `$${formatPrice(ticket.stopLoss, market.priceDecimals)}`]);
  const flags = [ticket.reduceOnly && "Reduce only", ticket.postOnly && "Post only"].filter(Boolean);
  if (flags.length) rows.push(["Options", flags.join(", ")]);
  return rows;
}

// ---------- Order panel (right column) ----------

/** The right column: log in, fund, enable once, then the order form and the account. */
export function TradePanel({ market, lastPrice, blocked, loginMethod }: { market: TerminalMarket; lastPrice: number | null; blocked: boolean; loginMethod: LoginMethod }) {
  const { openLogin } = useAuth();
  const { address, session } = useTradeSession();
  const { account } = useLighterAccount(session);
  const [funds, setFunds] = useState<"deposit" | "withdraw" | null>(null);

  let body;
  if (blocked) body = <p className="tp-note">Trading on Lighter is not available in your country. The chart, the agents and paper trading stay open.</p>;
  else if (!address)
    body = (
      <div className="tp-stack">
        <h3 className="tp-heading">Trade {market.symbol}</h3>
        <p className="tp-note">Real money on your own Lighter account. Log in with email or Google: Zolva gives you a wallet, no extension needed.</p>
        <button type="button" className="tp-action" onClick={() => openLogin(undefined, { source: "terminal_trade" })}>
          Log in to trade
        </button>
      </div>
    );
  else if (!session) body = <Setup address={address} loginMethod={loginMethod} />;
  else body = <OrderForm session={session} market={market} lastPrice={lastPrice} available={account?.available ?? null} />;

  return (
    <section className="tp" aria-label={`Trade ${market.symbol}`}>
      <div className="tp-body">{body}</div>
      {session && (
        <div className="tp-account">
          <div className="tp-account__head">
            <span>Lighter account {session.accountIndex}</span>
            <button
              type="button"
              className="tp-link"
              onClick={() => {
                forgetSession(session.address);
                notifySession();
              }}
              title={`Forget the key in this browser. Remove it from the account in Lighter's app (key slot ${session.apiKeyIndex}).`}
            >
              Disconnect
            </button>
          </div>
          <Row label="Account value">{account ? usd(account.totalValue) : "…"}</Row>
          <Row label="Available">{account ? usd(account.available) : "…"}</Row>
          <div className="tp-funds">
            <button type="button" aria-pressed={funds === "deposit"} onClick={() => setFunds((current) => (current === "deposit" ? null : "deposit"))}>
              Deposit
            </button>
            <button type="button" aria-pressed={funds === "withdraw"} onClick={() => setFunds((current) => (current === "withdraw" ? null : "withdraw"))}>
              Withdraw
            </button>
          </div>
          {funds === "deposit" && <Deposit address={session.address} loginMethod={loginMethod} first={false} onDone={() => refreshAccount(5000)} />}
          {funds === "withdraw" && <Withdraw session={session} available={account?.available ?? null} onDone={() => refreshAccount()} />}
        </div>
      )}
    </section>
  );
}

// ---------- Tabs under the chart ----------

function TabNote({ address }: { address: string | null }) {
  return <p className="term-empty">{address ? "Enable trading in the panel on the right to see your Lighter positions and orders here." : "Log in to see your Lighter positions and orders."}</p>;
}

/** Positions on every market of the account, with Close (a reduce-only market order). */
export function PositionsTab({ market, prices }: { market: TerminalMarket; prices: Record<number, number> }) {
  const { address, session } = useTradeSession();
  const { account, error } = useLighterAccount(session);
  const [problem, setProblem] = useState<string | null>(null);
  if (!session) return <TabNote address={address} />;

  const close = async (size: number, marketId: number) => {
    setProblem(null);
    try {
      const rules = await readMarket(marketId);
      if (!rules) throw new Error("Lighter did not return this market.");
      const plan = planClose(size, rules, prices[marketId] ?? rules.lastPrice);
      if (!plan.ok) throw new Error(plan.reason);
      await placeOrders(session, plan.orders);
      refreshAccount();
    } catch (cause) {
      setProblem(errorText(cause, "Lighter did not take it."));
    }
  };

  if (!account) return <p className={`term-empty${error ? "" : " term-loading"}`}>{error ?? "Reading your account…"}</p>;
  return (
    <>
      {account.positions.length ? (
        <table className="term-table">
          <thead>
            <tr>
              <th>Market</th>
              <th>Side</th>
              <th>Size</th>
              <th>Entry</th>
              <th>Mark</th>
              <th>PnL</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {account.positions.map((position) => {
              const decimals = TERMINAL_MARKETS.find((item) => item.lighterMarketId === position.marketId)?.priceDecimals ?? 2;
              const mark = prices[position.marketId];
              return (
                <tr key={position.marketId} className={position.marketId === market.lighterMarketId ? "is-current" : undefined}>
                  <td>
                    <b>{symbolOf(position.marketId, position.symbol)}</b>
                  </td>
                  <td className={position.size > 0 ? "gain" : "loss"}>{position.size > 0 ? "Long" : "Short"}</td>
                  <td>{Math.abs(position.size)}</td>
                  <td>{formatPrice(position.avgEntryPrice, decimals)}</td>
                  <td>{mark ? formatPrice(mark, decimals) : "–"}</td>
                  <td className={position.unrealizedPnl >= 0 ? "gain" : "loss"}>{usd(position.unrealizedPnl)}</td>
                  <td>
                    <ConfirmButton
                      label="Close"
                      className="tp-link"
                      tone="danger"
                      title={`Close your ${symbolOf(position.marketId, position.symbol)} position?`}
                      rows={[
                        ["Side", position.size > 0 ? "Long" : "Short"],
                        ["Size", String(Math.abs(position.size))],
                        ["Entry", formatPrice(position.avgEntryPrice, decimals)],
                        ["Mark", mark ? formatPrice(mark, decimals) : "–"],
                        ["Unrealized PnL", usd(position.unrealizedPnl)],
                      ]}
                      note={`A market order closes all of it, with at most ${MARKET_SLIPPAGE_BPS / 100}% slippage. Real money.`}
                      confirmLabel="Close position"
                      onConfirm={() => close(position.size, position.marketId)}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="term-empty">No open positions.</p>
      )}
      {(problem ?? error) && <p className="tp-msg tp-msg--error term-table__msg">{problem ?? error}</p>}
    </>
  );
}

/** Open orders on this market (Lighter needs an auth token per read), with Cancel. */
export function OrdersTab({ market }: { market: TerminalMarket }) {
  const { address, session } = useTradeSession();
  const [orders, setOrders] = useState<{ key: string; list: OpenOrder[] } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const key = session ? `${session.accountIndex}:${market.lighterMarketId}` : "";

  useEffect(() => {
    if (!session) return;
    let stopped = false;
    const load = async () => {
      if (document.hidden) return;
      try {
        const list = await readOpenOrders(session, market.lighterMarketId);
        if (!stopped) setOrders({ key: `${session.accountIndex}:${market.lighterMarketId}`, list });
      } catch (cause) {
        if (!stopped) setProblem(errorText(cause, "Could not read your open orders."));
      }
    };
    void load();
    const timer = window.setInterval(load, 15_000);
    const onChange = () => window.setTimeout(load, 1500);
    window.addEventListener(ORDERS_CHANGED, onChange);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      window.removeEventListener(ORDERS_CHANGED, onChange);
    };
  }, [session, market.lighterMarketId]);

  if (!session) return <TabNote address={address} />;

  const cancel = async (order: OpenOrder) => {
    setProblem(null);
    try {
      await cancelOrder(session, order.marketId, order.orderIndex);
      window.dispatchEvent(new Event(ORDERS_CHANGED));
    } catch (cause) {
      setProblem(errorText(cause, "Lighter did not take it."));
    }
  };

  const list = orders && orders.key === key ? orders.list : null;
  if (list === null) return <p className="term-empty term-loading">Reading your open orders…</p>;
  return (
    <>
      {list.length ? (
        <table className="term-table">
          <thead>
            <tr>
              <th>Type</th>
              <th>Side</th>
              <th>Size</th>
              <th>Price</th>
              <th>Trigger</th>
              <th>Reduce only</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {list.map((order) => (
              <tr key={order.orderIndex}>
                <td>{order.kind}</td>
                <td className={order.side === "buy" ? "gain" : "loss"}>{order.side === "buy" ? "Buy" : "Sell"}</td>
                <td>{order.remainingBase || "–"}</td>
                <td>{order.price ? formatPrice(order.price, market.priceDecimals) : "–"}</td>
                <td>{order.triggerPrice ? formatPrice(order.triggerPrice, market.priceDecimals) : "–"}</td>
                <td>{order.reduceOnly ? "Yes" : "No"}</td>
                <td>
                  <ConfirmButton
                    label="Cancel"
                    className="tp-link"
                    tone="danger"
                    title="Cancel this order?"
                    rows={[
                      ["Order", `${order.kind} ${order.side === "buy" ? "buy" : "sell"}`],
                      ["Size", order.remainingBase ? String(order.remainingBase) : "–"],
                      ["Price", order.price ? formatPrice(order.price, market.priceDecimals) : "–"],
                    ]}
                    note="It is removed from Lighter's book. Anything already filled stays."
                    confirmLabel="Cancel order"
                    cancelLabel="Keep order"
                    onConfirm={() => cancel(order)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="term-empty">No open orders on {market.symbol}.</p>
      )}
      {problem && <p className="tp-msg tp-msg--error term-table__msg">{problem}</p>}
    </>
  );
}

/** How many positions the account holds, for the tab label (null before the key or the first read). */
type ConfirmTone = "primary" | "long" | "short" | "danger";

/**
 * Zolva's own confirm modal (an HTML <dialog>, never the browser's confirm pop-up) for real-money actions: what will
 * happen, then back out (the button, Escape or a click outside) or confirm. It stays open, busy, until the action has
 * been sent. Controlled: the parent opens it (after it has prepared what to show) and hears when it closes.
 */
function ConfirmDialog({
  open,
  onClose,
  tone = "primary",
  title,
  rows,
  note,
  confirmLabel,
  cancelLabel = "Back",
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  tone?: ConfirmTone;
  title: string;
  rows: [string, string][];
  note: string;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => Promise<void>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  const close = () => {
    if (!busy) dialogRef.current?.close();
  };
  const confirm = async () => {
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
      dialogRef.current?.close();
    }
  };
  const confirmClass = tone === "long" ? " tp-action--long" : tone === "short" || tone === "danger" ? " tp-action--short" : "";
  return (
    <dialog
      ref={dialogRef}
      className="modal tp-modal"
      aria-label={title}
      onClose={onClose}
      onCancel={(event) => {
        // Escape while sending would hide the dialog before the result is known.
        if (busy) event.preventDefault();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) close();
      }}
    >
      <div className="modal__body">
        <h2 className="tp-modal__title">{title}</h2>
        <dl className="tp-modal__rows">
          {rows.map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <p className="tp-note">{note}</p>
        <div className="modal__actions">
          <button type="button" className="tp-action tp-action--ghost" disabled={busy} onClick={close}>
            {cancelLabel}
          </button>
          <button type="button" className={`tp-action${confirmClass}`} disabled={busy} onClick={confirm}>
            {busy ? "Sending…" : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}

/** A button that opens the confirm modal (Close, Cancel, Withdraw). */
function ConfirmButton({
  label,
  className,
  disabled = false,
  ...dialog
}: { label: string; className: string; disabled?: boolean } & Omit<Parameters<typeof ConfirmDialog>[0], "open" | "onClose">) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} disabled={disabled} onClick={() => setOpen(true)}>
        {label}
      </button>
      <ConfirmDialog {...dialog} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** The user's open position on one market and their recent fills there, for the chart (entry line and arrows). */
export type OwnChart = { position: { size: number; entry: number } | null; fills: OwnFill[] };

// One empty list, so the chart's memos do not recompute on every render before the fills arrive.
const NO_FILLS: OwnFill[] = [];

export function useOwnChart(market: TerminalMarket): OwnChart {
  const { session } = useTradeSession();
  const { account } = useLighterAccount(session);
  const accountIndex = session?.accountIndex ?? -1;
  const marketId = market.lighterMarketId;
  const held = account?.positions.find((position) => position.marketId === marketId && position.size !== 0) ?? null;
  // Fills tagged with what they were read for, so another account or market never shows the old ones.
  const [loaded, setLoaded] = useState<{ key: string; fills: OwnFill[] } | null>(null);
  const key = `${accountIndex}|${marketId}`;
  // Read again when the position changes (the account poll sees a fill) or an order is sent or cancelled.
  const sizeSeen = held ? String(held.size) : "0";
  useEffect(() => {
    if (accountIndex < 0) return;
    let stale = false;
    const load = () =>
      readAccountFills(accountIndex, marketId)
        .then((fills) => {
          if (!stale) setLoaded({ key: `${accountIndex}|${marketId}`, fills });
        })
        .catch(() => undefined);
    void load();
    // Lighter needs a moment to list a fill after the order is taken.
    const onChange = () => window.setTimeout(load, 2_500);
    window.addEventListener(ORDERS_CHANGED, onChange);
    return () => {
      stale = true;
      window.removeEventListener(ORDERS_CHANGED, onChange);
    };
  }, [accountIndex, marketId, sizeSeen]);
  return {
    position: held ? { size: held.size, entry: held.avgEntryPrice } : null,
    fills: loaded?.key === key ? loaded.fills : NO_FILLS,
  };
}

export function usePositionCount(): number | null {
  const { session } = useTradeSession();
  const { account } = useLighterAccount(session);
  return account ? account.positions.length : null;
}
