"use client";

import { useEffect, useState } from "react";

import { FundingOption, RavnLogo } from "@/components/app/FundingOption";
import { WalletFunding } from "@/components/app/WalletFunding";
import { LiveApply } from "@/components/app/LiveApply";
import { RealMoneyLogin } from "@/components/app/RealMoneyLogin";
import { useAuth } from "@/components/ui/Providers";
import { EXPLORER_URL } from "@/lib/chain";
import { shortAddress } from "@/lib/format";
import { ravnFundingUrl } from "@/lib/live/ravn";

/** What /api/live/setup returns (lib/live/onboard.ts LiveStatus). */
export type LiveStatusView = {
  enabled: boolean;
  /** The wallet's real money sign-up; the steps below only show once it is approved. */
  application: "none" | "pending" | "approved" | "rejected";
  usdg: number;
  eth: number;
  maxCapitalUsd: number;
  dailyVolumeUsd: number;
  open: boolean;
  hasActiveLiveAgent: boolean;
  /** Logged in with a browser wallet, which cannot run real money: ask for an email or Google login. */
  externalWallet: boolean;
};

/** Least ETH for gas, the same floor the launch route checks. */
export const MIN_GAS_ETH = 0.00002;

/** Ready to launch a real money agent with this status. */
export const liveReady = (status: LiveStatusView | null) => Boolean(status && status.open && status.enabled && status.usdg >= 10 && status.eth >= MIN_GAS_ETH && !status.hasActiveLiveAgent);

/**
 * The real money steps in the Studio, in order: log in with email or Google (a Privy
 * embedded wallet), allow Zolva's signer under a policy made for this wallet, then fund
 * it with USDG and a little ETH for gas. Reports the wallet status up so the Studio can
 * cap the capital and enable the launch.
 */
/**
 * The real money wallet's status (/api/live/setup) and the "allow Zolva's signer" step, shared by
 * LiveSetup (the Studio) and the swap card's DCA mode. `onStatus` must be stable (a state setter).
 */
export function useLiveWallet(onStatus?: (status: LiveStatusView | null) => void) {
  const { address, privy, openLogin } = useAuth();
  const [status, setStatus] = useState<LiveStatusView | null>(null);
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
    if (!handle) {
      setError("Real money needs the wallet Zolva makes for you. Log out, then log in with email or Google.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const prepared = await fetch("/api/live/setup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ step: "prepare" }) });
      const plan = (await prepared.json().catch(() => ({}))) as { signerId?: string; policyId?: string; error?: string };
      if (!prepared.ok || !plan.signerId || !plan.policyId) throw new Error(plan.error ?? "Setting up real money failed. Please try again.");
      await handle.addSigner(address!, plan.signerId, [plan.policyId]);
      const confirmed = await fetch("/api/live/setup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ step: "confirm", policyId: plan.policyId }) });
      const done = (await confirmed.json().catch(() => ({}))) as { error?: string };
      if (!confirmed.ok) throw new Error(done.error ?? "Setting up real money failed. Please try again.");
      setVersion((value) => value + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Setting up real money failed. Please try again.");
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
  if (status.externalWallet) {
    return (
      <div className="live-setup">
        <RealMoneyLogin />
      </div>
    );
  }
  if (status.application !== "approved") {
    return (
      <div className="live-setup">
        <LiveApply application={status.application} onApplied={refresh} />
      </div>
    );
  }

  const funded = status.usdg >= 10 && status.eth >= MIN_GAS_ETH;
  return (
    <div className="live-setup">
      <ol className="live-steps">
        <li className={`live-step${status.enabled ? " live-step--done" : ""}`}>
          <strong>Allow Zolva to trade for you</strong>
          <span className="muted">
            Zolva can only swap between USDG and listed markets on Uniswap, paid back into your own wallet. It can never send your money anywhere else. You can remove it any time.
          </span>
          {!status.enabled && (
            <button className="button button--primary" type="button" disabled={busy} onClick={() => void allow()}>
              {busy ? "Waiting for approval…" : "Allow Zolva"}
            </button>
          )}
        </li>
        <li className={`live-step${funded ? " live-step--done" : ""}`}>
          <strong>Fund your wallet</strong>
          <span className="muted">
            Send USDG and a little ETH for gas on Robinhood Chain to{" "}
            <a className="text-link mono" href={`${EXPLORER_URL}/address/${address}`} target="_blank" rel="noopener noreferrer">
              {shortAddress(address)}
            </a>
            .
          </span>
          <span className="live-balance mono">
            {status.usdg.toFixed(2)} USDG · {status.eth.toFixed(5)} ETH
            <button className="text-link" type="button" onClick={() => refresh()}>
              Refresh
            </button>
          </span>
          {status.enabled && !status.hasActiveLiveAgent && fundingOwner === address && fundingAddress === address && (
            // Two equal cards; WalletFunding renders its own card, or nothing when Spice Flow is off, and RAVN then
            // takes the full width. Same guards for both, so a wallet switch never leaves an old address in a link.
            <div className="fund-options">
              <WalletFunding owner={address} revision={fundingRevision} targetUsd={Math.min(status.maxCapitalUsd, Math.max(10, targetUsd))} onDelivered={updateBalances} />
              <FundingOption logo={<RavnLogo />} title="From BTC or SOL" note="Opens RAVN. Check the destination is your wallet. BTC can take 30+ min.">
                <a className="button button--ghost" href={ravnFundingUrl("bitcoin", address)} target="_blank" rel="noopener noreferrer">
                  BTC via RAVN
                </a>
                <a className="button button--ghost" href={ravnFundingUrl("solana", address)} target="_blank" rel="noopener noreferrer">
                  SOL via RAVN
                </a>
              </FundingOption>
            </div>
          )}
        </li>
        <li className="live-step">
          <strong>Set the capital</strong>
          <span className="muted">
            Up to ${status.maxCapitalUsd} per agent and ${status.dailyVolumeUsd} of trading a day. One real money agent at a time.
          </span>
        </li>
      </ol>
      {status.hasActiveLiveAgent && <p className="field-error">You already run a real money agent. Pause it in your dashboard to launch another.</p>}
      {error && <p className="field-error">{error}</p>}
    </div>
  );
}
