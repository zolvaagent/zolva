"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Hex } from "viem";

import { useAuth } from "@/components/ui/Providers";
import { USDG } from "@/lib/live/contracts";
import { DepositFailedError, depositProblem, depositSources, ethPriceUsd, GAS_RESERVE_WEI, MIN_FUNDS_USD, pickSource, quoteEthDeposit, typeAmount, waitForDeposit, type Balances, type DepositSource, type DepositSourceId } from "@/lib/live/deposit";
import { fundingBalance } from "@/lib/live/funding-balance";
import { ravnFundingUrl } from "@/lib/live/ravn";
import { hasInjectedWallet, sendFromBrowserWallet, transferCall, WalletError } from "@/lib/wallet-client";

const QUICK_USD = [10, 25, 50, 100];
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "back"];
const SEND_FAILED = "The wallet did not send it. Check you have a little ETH for gas, then try again.";

/** The browser wallet's own name, for the "From" row. */
function browserWalletName(): string {
  const wallet = typeof window === "undefined" ? undefined : (window.ethereum as { isRabby?: boolean; isMetaMask?: boolean } | undefined);
  return wallet?.isRabby ? "Rabby" : wallet?.isMetaMask ? "MetaMask" : "Your wallet";
}

type Props = {
  /** The wallet the agent trades from; every deposit is paid to it. */
  tradingWallet: Hex;
  /** Logged in with a browser wallet, which can then pay the deposit itself. */
  linked: boolean;
  balances: Balances;
  /** ETH the trading wallet needs before an agent can trade (wei). */
  minGasWei: bigint;
  /** The amount the agent starts with, offered as the deposit. */
  targetUsd: number;
  /** Links to services outside Zolva are shown only when this wallet is confirmed as the user's own. */
  showRavn: boolean;
  onClose: () => void;
  /** Fresh balances of the trading wallet, after a deposit and while waiting for one. */
  onBalances: (balances: Balances) => void;
  onDeposited: (usd: number) => void;
};

/**
 * The full screen deposit window: the amount first, then where it comes from, one button. What it can take:
 * USDG or ETH from the browser wallet, ETH already in the trading wallet, or a plain transfer to its address.
 */
export function DepositDialog({ tradingWallet, linked, balances, minGasWei, targetUsd, showRavn, onClose, onBalances, onDeposited }: Props) {
  const { address, privy } = useAuth();
  const dialog = useRef<HTMLDialogElement>(null);
  // What is still needed to reach the $10 minimum; $1 once it is there.
  const held = Number(balances.usdg) / 1e6;
  const minUsd = Math.max(1, Math.ceil((MIN_FUNDS_USD - held) * 100) / 100);
  const [amount, setAmount] = useState(() => String(Math.max(held >= MIN_FUNDS_USD ? MIN_FUNDS_USD : minUsd, Math.round((targetUsd - held) * 100) / 100)));
  const [view, setView] = useState<"amount" | "sources" | "address">("amount");
  const [wallet, setWallet] = useState<{ balances: Balances | null; ethPrice: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<DepositSourceId | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => dialog.current?.showModal(), []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([linked && address ? fundingBalance(address as Hex) : null, ethPriceUsd()])
      .then(([own, ethPrice]) => !cancelled && setWallet({ balances: own, ethPrice }))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [linked, address]);

  const sources = wallet ? depositSources(balances, wallet.balances, wallet.ethPrice) : [];
  const usd = Number(amount) || 0;
  const source = sources.find((item) => item.id === picked) ?? pickSource(sources, usd);
  const problem = depositProblem(usd, minUsd, source);
  const walletName = browserWalletName();
  const sourceName = (item: DepositSource) => (item.id === "trading-eth" ? "ETH already here" : `${item.symbol} in ${walletName}`);

  // Someone who sends from an exchange watches the address screen: look for the money every 10 seconds.
  const arrived = useEffectEvent((next: Balances) => {
    if (next.usdg === balances.usdg && next.eth === balances.eth) return;
    const added = Number(next.usdg - balances.usdg) / 1e6;
    onBalances(next);
    // ETH still has to become USDG: back to the amount, with that ETH as the source.
    if (added > 0) onDeposited(added);
    else setView("amount");
  });
  useEffect(() => {
    if (view !== "address") return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") fundingBalance(tradingWallet).then(arrived, () => undefined);
    }, 10_000);
    return () => clearInterval(timer);
  }, [view, tradingWallet]);

  /** From the browser wallet, only while it is on the account the user logged in with. */
  const sendFromOwn = async (to: Hex, data: Hex, value?: bigint): Promise<Hex> => {
    if (!hasInjectedWallet()) throw new WalletError("Open Zolva in the browser or wallet app you logged in with.");
    const [account] = (await window.ethereum!.request({ method: "eth_requestAccounts" })) as string[];
    if (account?.toLowerCase() !== address?.toLowerCase()) throw new WalletError("Switch your wallet to the account you logged in with, then try again.");
    return sendFromBrowserWallet(to, data, SEND_FAILED, value);
  };

  /** From the trading wallet, in Privy's window. This dialog sits in the top layer, so it closes meanwhile. */
  const sendFromTrading = async (to: Hex, data: Hex, value: bigint): Promise<Hex> => {
    const handle = privy();
    if (!handle || !address) throw new WalletError("The secure wallet window is still loading. Try again in a moment.");
    dialog.current?.close();
    try {
      if (linked) {
        const opened = await handle.openTradingWallet(address);
        if (opened.address.toLowerCase() !== tradingWallet.toLowerCase()) throw new WalletError("This browser opened a different trading wallet. Reload the page and try again.");
      }
      return await handle.sendTransaction(tradingWallet, to, data, value);
    } finally {
      dialog.current?.showModal();
    }
  };

  const deposit = async () => {
    if (!source || problem) return;
    setError(null);
    // USDG has 6 decimals; the amount has at most two.
    const raw = BigInt(Math.round(usd * 100)) * 10_000n;
    // Set once the money itself is on its way, so an error after it never reads as "nothing happened".
    let sent = false;
    try {
      const own = source.id !== "trading-eth";
      // An agent pays its own gas, so a wallet without ETH gets a little first.
      if (own && balances.eth < minGasWei) {
        setBusy(`Confirm 1 of 2 in ${walletName}: ETH for gas`);
        await waitForDeposit(await sendFromOwn(tradingWallet, "0x", GAS_RESERVE_WEI));
      }
      let hash: Hex;
      if (source.id === "wallet-usdg") {
        setBusy(`Confirm in ${walletName}…`);
        hash = await sendFromOwn(USDG, transferCall(tradingWallet, raw));
      } else {
        setBusy("Getting the price…");
        const call = await quoteEthDeposit(raw, tradingWallet);
        setBusy(own ? `Confirm in ${walletName}…` : "Confirm in the secure wallet window…");
        hash = await (own ? sendFromOwn : sendFromTrading)(call.to, call.data, call.value);
      }
      sent = true;
      setBusy("Your deposit is on its way…");
      await waitForDeposit(hash);
      onBalances(await fundingBalance(tradingWallet));
      onDeposited(usd);
    } catch (cause) {
      if (cause instanceof DepositFailedError) setError("The deposit failed on chain. Your money is still in the wallet it came from.");
      else if (sent) setError("The deposit was sent, but it is not confirmed yet. Close this window and check your balance before sending again.");
      // An empty WalletError means the user closed the wallet prompt.
      else if (cause instanceof WalletError) setError(cause.message || null);
      else if (!(cause instanceof Error && /reject|exited|closed/i.test(cause.message))) setError("The deposit did not go through. No USDG was moved. Try again in a moment.");
    } finally {
      setBusy(null);
    }
  };

  const copy = () =>
    navigator.clipboard?.writeText(tradingWallet).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      },
      () => setCopied(false),
    );

  const press = (key: string) => {
    setAmount((current) => typeAmount(current, key));
    setError(null);
  };

  const action = busy
    ? { label: busy, disabled: true, onClick: undefined }
    : !wallet && !failed
      ? { label: "Checking your balances…", disabled: true, onClick: undefined }
      : !source
        ? { label: "Choose how to deposit", disabled: false, onClick: () => setView("sources") }
        : { label: problem ?? "Deposit", disabled: Boolean(problem), onClick: () => void deposit() };

  return (
    <dialog
      ref={dialog}
      className="deposit"
      aria-label="Deposit"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="deposit__body">
        <div className="deposit__head">
          {view === "amount" ? (
            <span />
          ) : (
            <button className="deposit__icon" type="button" aria-label="Back" onClick={() => setView(view === "address" ? "sources" : "amount")}>
              <i className="ph ph-arrow-left" aria-hidden="true" />
            </button>
          )}
          <strong>{view === "amount" ? "Deposit" : view === "sources" ? "Deposit from" : "Send crypto"}</strong>
          <button className="deposit__icon" type="button" aria-label="Close" disabled={Boolean(busy)} onClick={onClose}>
            <i className="ph ph-x" aria-hidden="true" />
          </button>
        </div>

        {view === "amount" && (
          <>
            <div className="deposit__amount">
              <label className="deposit__value">
                <span aria-hidden="true">$</span>
                {/* inputMode none: phones use the keypad below, a keyboard still types here. */}
                <input
                  aria-label="Amount in dollars"
                  inputMode="none"
                  autoComplete="off"
                  placeholder="0"
                  value={amount}
                  disabled={Boolean(busy)}
                  style={{ width: `${Math.max(1, amount.length)}ch` }}
                  onChange={(event) => {
                    if (/^\d{0,6}(\.\d{0,2})?$/.test(event.target.value)) setAmount(event.target.value);
                    setError(null);
                  }}
                />
              </label>
              <div className="deposit__quick">
                {QUICK_USD.map((value) => (
                  <button key={value} type="button" className="deposit__chip" aria-pressed={usd === value} disabled={Boolean(busy)} onClick={() => setAmount(String(value))}>
                    ${value}
                  </button>
                ))}
              </div>
            </div>
            <div className="deposit__keys">
              {KEYS.map((key) => (
                <button key={key} type="button" disabled={Boolean(busy)} aria-label={key === "back" ? "Delete" : key === "." ? "Decimal point" : undefined} onClick={() => press(key)}>
                  {key === "back" ? <i className="ph ph-backspace" aria-hidden="true" /> : key}
                </button>
              ))}
            </div>
            <button className="deposit__row" type="button" disabled={Boolean(busy)} onClick={() => setView("sources")}>
              <span className="muted">From</span>
              <strong>{source ? sourceName(source) : "Choose"}</strong>
              <i className="ph ph-caret-right" aria-hidden="true" />
            </button>
            {error && (
              <p className="field-error" role="alert">
                {error}
              </p>
            )}
            <button className="button button--primary deposit__action" type="button" disabled={action.disabled} onClick={action.onClick} aria-live="polite">
              {action.label}
            </button>
          </>
        )}

        {view === "sources" && (
          <div className="deposit__list">
            {sources.map((item) => (
              <button
                key={item.id}
                className="deposit__row"
                type="button"
                aria-pressed={item.id === source?.id}
                onClick={() => {
                  setPicked(item.id);
                  setView("amount");
                }}
              >
                <i className={`ph ${item.id === "trading-eth" ? "ph-arrows-clockwise" : "ph-wallet"}`} aria-hidden="true" />
                <span className="deposit__text">
                  <strong>{sourceName(item)}</strong>
                  <span className="muted">
                    {item.symbol === "ETH" ? `${item.balance.toFixed(4)} ETH, becomes USDG` : `${item.balance.toFixed(2)} USDG`}
                  </span>
                </span>
                <span className="mono">${item.usd.toFixed(2)}</span>
              </button>
            ))}
            <button className="deposit__row" type="button" onClick={() => setView("address")}>
              <i className="ph ph-arrow-down" aria-hidden="true" />
              <span className="deposit__text">
                <strong>Send crypto</strong>
                <span className="muted">From an exchange or another wallet</span>
              </span>
              <i className="ph ph-caret-right" aria-hidden="true" />
            </button>
            {showRavn &&
              (["bitcoin", "solana"] as const).map((chain) => (
                <a key={chain} className="deposit__row" href={ravnFundingUrl(chain, tradingWallet)} target="_blank" rel="noopener noreferrer">
                  <i className={`ph ${chain === "bitcoin" ? "ph-currency-btc" : "ph-coins"}`} aria-hidden="true" />
                  <span className="deposit__text">
                    <strong>{chain === "bitcoin" ? "Bitcoin" : "Solana"}</strong>
                    <span className="muted">Opens RAVN{chain === "bitcoin" ? ", can take 30+ min" : ""}</span>
                  </span>
                  <i className="ph ph-arrow-up-right" aria-hidden="true" />
                </a>
              ))}
            {linked && wallet && !sources.some((item) => item.id !== "trading-eth") && <p className="muted">No USDG or ETH on Robinhood Chain in {walletName} right now.</p>}
            {failed && <p className="field-error">Could not read your balances. Close this window and open it again.</p>}
          </div>
        )}

        {view === "address" && (
          <div className="deposit__list">
            <p>
              Send <strong>USDG or ETH</strong> on <strong>Robinhood Chain</strong> to this address.
            </p>
            <code className="deposit__address">{tradingWallet}</code>
            <button className="button button--primary deposit__action" type="button" onClick={copy} aria-live="polite">
              <i className={`ph ${copied ? "ph-check" : "ph-copy"}`} aria-hidden="true" />
              {copied ? "Copied" : "Copy address"}
            </button>
            <p className="muted">Other tokens or networks can be lost. USDG also needs a little ETH here for gas.</p>
            <p className="muted" role="status">
              Waiting for your money. This updates by itself.
            </p>
          </div>
        )}
      </div>
    </dialog>
  );
}
