"use client";

import { useEffect, useState } from "react";
import type { Hex } from "viem";

import { DepositDialog } from "@/components/app/DepositDialog";
import { WalletFunding } from "@/components/app/WalletFunding";
import { LiveApply } from "@/components/app/LiveApply";
import { RealMoneyLogin } from "@/components/app/RealMoneyLogin";
import { TradingWalletStep } from "@/components/app/TradingWalletStep";
import { useAuth, useToast } from "@/components/ui/Providers";
import { MIN_FUNDS_USD } from "@/lib/live/deposit";
import { WalletError } from "@/lib/wallet-client";

/** What /api/live/setup returns (lib/live/onboard.ts LiveStatus). */
export type LiveStatusView = {
  /** The account this status belongs to. */
  owner: string;
  /** The wallet to fund and trade from: the login wallet, or a browser wallet account's trading wallet. */
  tradingWallet: string;
  linked: boolean;
  enabled: boolean;
  /** The wallet's real money sign-up; the steps below only show once it is approved. */
  application: "none" | "pending" | "approved" | "rejected";
  usdg: number;
  eth: number;
  maxCapitalUsd: number;
  dailyVolumeUsd: number;
  open: boolean;
  hasActiveLiveAgent: boolean;
  /** Logged in with a browser wallet that has no trading wallet yet: TradingWalletStep comes first. */
  externalWallet: boolean;
};

/** Least ETH for gas, the same floor the launch route checks. */
export const MIN_GAS_ETH = 0.00002;

/** Ready to launch a real money agent with this status. */
export const liveReady = (status: LiveStatusView | null) => Boolean(status && status.open && status.enabled && status.usdg >= 10 && status.eth >= MIN_GAS_ETH && !status.hasActiveLiveAgent);

/**
 * The real money steps in the Studio, in order: fill in the sign-up, get a trading wallet
 * (browser wallet logins only; email and Google accounts already have one), allow Zolva's
 * signer under a policy made for that wallet, then fund it with USDG and a little ETH for
 * gas. Reports the wallet status up so the Studio can cap the capital and enable the launch.
 */
/**
 * The real money wallet's status (/api/live/setup) and the "allow Zolva's signer" step, shared by
 * LiveSetup (the Studio) and the swap card's DCA mode. `onStatus` must be stable (a state setter).
 */
export function useLiveWallet(onStatus?: (status: LiveStatusView | null) => void) {
  const { address, privy, openLogin } = useAuth();
  const [loaded, setStatus] = useState<LiveStatusView | null>(null);
  // After switching accounts, the old account's status must never show: it names the wallet to send money to.
  const status = loaded && loaded.owner === address ? loaded : null;
  const [version, setVersion] = useState(0);
  const [readFailed, setReadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!address) return;
    let cancelled = false;
    fetch("/api/live/setup")
      .then((response) => (response.ok ? (response.json() as Promise<LiveStatusView>) : Promise.reject()))
      .then((body) => {
        if (cancelled) return;
        // Another tab changed the login: this page still shows the old account.
        if (body.owner !== address) throw new Error("session changed");
        setReadFailed(false);
        setStatus(body);
        onStatus?.(body);
      })
      .catch(() => {
        if (cancelled) return;
        if (onStatus) {
          setReadFailed(true);
          setStatus(null);
          onStatus(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [address, version, onStatus]);

  const allow = async () => {
    const handle = privy();
    if (!handle || !address || !status) {
      setError("The secure wallet window is still loading. Try again in a moment.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // A browser wallet account may need a new Privy session (another browser, or an expired one).
      if (status.linked) await handle.openTradingWallet(address);
      const prepared = await fetch("/api/live/setup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ step: "prepare" }) });
      const plan = (await prepared.json().catch(() => ({}))) as { signerId?: string; policyId?: string; tradingWallet?: string; error?: string };
      if (!prepared.ok || !plan.signerId || !plan.policyId || !plan.tradingWallet) throw new Error(plan.error ?? "Setting up real money failed. Please try again.");
      await handle.addSigner(plan.tradingWallet, plan.signerId, [plan.policyId]);
      const confirmed = await fetch("/api/live/setup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ step: "confirm", policyId: plan.policyId }) });
      const done = (await confirmed.json().catch(() => ({}))) as { error?: string };
      if (!confirmed.ok) throw new Error(done.error ?? "Setting up real money failed. Please try again.");
      setVersion((value) => value + 1);
    } catch (cause) {
      // An empty WalletError means the user closed the wallet prompt.
      setError(cause instanceof WalletError ? cause.message || null : cause instanceof Error ? cause.message : "Setting up real money failed. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const updateBalances = (usdg: bigint, eth: bigint) => {
    if (!status) return;
    const updated = { ...status, usdg: Number(usdg) / 1e6, eth: Number(eth) / 1e18 };
    setStatus(updated);
    onStatus?.(updated);
  };

  return { address, openLogin, status, busy, error, allow, readFailed, updateBalances, refresh: () => setVersion((value) => value + 1) };
}

export function LiveSetup({ onStatus, fundingOwner, fundingRevision, targetUsd }: { fundingOwner?: string | null; fundingRevision?: string; targetUsd: number; onStatus: (status: LiveStatusView | null) => void }) {
  const { fundingAddress } = useAuth();
  const toast = useToast();
  const [depositing, setDepositing] = useState(false);
  const { address, status, busy, error, allow, refresh, readFailed, updateBalances } = useLiveWallet(onStatus);
  if (!address) {
    return (
      <div className="live-setup">
        <RealMoneyLogin />
      </div>
    );
  }

  if (!status && readFailed) return (
    <div className="live-setup">
      Could not check your wallet. <button type="button" className="text-link" onClick={refresh}>Try again</button>
    </div>
  );
  if (!status) return <div className="live-setup muted">Checking your wallet…</div>;
  if (!status.open) return <div className="live-setup">Real money trading is paused right now. Paper trading stays open.</div>;
  // One step on screen at a time. A browser wallet account has one more: its trading wallet.
  const extra = status.externalWallet || status.linked ? 1 : 0;
  const total = 3 + extra;
  const progress = (step: number) => (
    <span className="live-progress">
      Step {step} of {total}
    </span>
  );
  if (status.application !== "approved") {
    return (
      <div className="live-setup">
        {status.application === "none" && progress(1)}
        <LiveApply application={status.application} capitalUsd={targetUsd} onApplied={refresh} />
      </div>
    );
  }

  if (status.externalWallet) {
    return (
      <div className="live-setup live-now">
        {progress(2)}
        <strong>Create your trading wallet</strong>
        <TradingWalletStep onLinked={refresh} />
      </div>
    );
  }

  if (!status.enabled) {
    return (
      <div className="live-setup live-now">
        {progress(2 + extra)}
        <strong>Allow Zolva to trade for you</strong>
        <span className="muted">
          Zolva can only swap between USDG and listed markets on Uniswap, paid back into your own wallet. It can never send your money anywhere else. You can remove it any time.
        </span>
        <button className="button button--primary" type="button" disabled={busy} onClick={() => void allow()}>
          {busy ? "Waiting for approval…" : "Allow Zolva"}
        </button>
        {error && <p className="field-error">{error}</p>}
      </div>
    );
  }

  const wallet = status.tradingWallet as Hex;
  const needsUsdg = status.usdg < MIN_FUNDS_USD;
  const needsEth = status.eth < MIN_GAS_ETH;
  const funded = !needsUsdg && !needsEth;
  const balances = { usdg: BigInt(Math.round(status.usdg * 1e6)), eth: BigInt(Math.round(status.eth * 1e18)) };
  // Privy confirms the wallet as this user's own before any link to another service carries it.
  const confirmedWallet = fundingOwner === address && fundingAddress === wallet;
  return (
    <div className="live-setup live-now">
      {!funded && progress(total)}
      <strong>{funded ? "Your wallet is ready" : "Add money"}</strong>
      <span className="live-cash mono">${status.usdg.toFixed(2)}</span>
      <span className="muted">
        {needsUsdg
          ? `Add $${(Math.ceil((MIN_FUNDS_USD - status.usdg) * 100) / 100).toFixed(2)} or more to launch.${status.eth > 0.0005 ? ` You also have ${status.eth.toFixed(4)} ETH here, which you can use.` : ""}`
          : needsEth
            ? "One thing is missing: a little ETH for gas."
            : `Up to $${status.maxCapitalUsd} per agent. One real money agent at a time.`}
      </span>
      <button className={`button ${funded ? "button--ghost" : "button--primary"}`} type="button" onClick={() => setDepositing(true)}>
        Deposit
      </button>
      {!status.linked && !status.hasActiveLiveAgent && confirmedWallet && (
        // Spice Flow renders its own card, or nothing while it is off. It needs an email or Google login.
        <div className="fund-options">
          <WalletFunding owner={wallet} revision={fundingRevision} targetUsd={Math.min(status.maxCapitalUsd, Math.max(10, targetUsd))} onDelivered={updateBalances} />
        </div>
      )}
      {depositing && (
        <DepositDialog
          tradingWallet={wallet}
          linked={status.linked}
          balances={balances}
          minGasWei={BigInt(Math.round(MIN_GAS_ETH * 1e18))}
          targetUsd={Math.min(status.maxCapitalUsd, Math.max(MIN_FUNDS_USD, targetUsd))}
          showRavn={confirmedWallet}
          onClose={() => setDepositing(false)}
          onBalances={(next) => updateBalances(next.usdg, next.eth)}
          onDeposited={(usd) => {
            setDepositing(false);
            toast(`$${usd.toFixed(2)} added to your trading wallet.`);
          }}
        />
      )}
      {status.hasActiveLiveAgent && <p className="field-error">You already run a real money agent. Pause it in your dashboard to launch another.</p>}
      {error && <p className="field-error">{error}</p>}
    </div>
  );
}
