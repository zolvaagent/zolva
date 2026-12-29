"use client";

import { useEffect, useState } from "react";

import { useAuth } from "@/components/ui/Providers";
import { track } from "@/lib/funnel";
import { WalletError } from "@/lib/wallet-client";

/**
 * Browser wallet accounts: one more signature with the same wallet makes their trading wallet
 * (lib/live/trading-wallet.ts). `onLinked` runs once the server has stored it.
 */
export function TradingWalletStep({ onLinked }: { onLinked: () => void }) {
  const { address, privy } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => track("real_money_view", "wallet_link"), []);

  const link = async () => {
    const handle = privy();
    if (!address) return;
    if (!handle) return setError("The secure wallet window is still loading. Try again in a moment.");
    setBusy(true);
    setError(null);
    try {
      const { accessToken } = await handle.openTradingWallet(address);
      const response = await fetch("/api/live/setup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ step: "link", accessToken }) });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new WalletError(body.error ?? "Creating your trading wallet failed. Please try again.");
      onLinked();
    } catch (cause) {
      // The reason goes to the funnel (letters only, no addresses), since the page shows a general message.
      const reason = cause instanceof Error ? cause.message.replace(/0x[0-9a-f]+/gi, "").replace(/[^\w .-]/g, "") : "unknown";
      if (reason) track("real_money_view", `wallet_fail ${reason}`.slice(0, 64));
      // An empty WalletError means the user closed the wallet prompt.
      setError(cause instanceof WalletError ? cause.message || null : "Creating your trading wallet failed. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <span className="muted">
        Agents trade every hour, and a browser wallet asks you to confirm each time. So you get a separate wallet for trading. Sign once more with the wallet you logged in with: it is free and moves nothing. The new wallet is yours, and you can export its key in Settings.
      </span>
      <button className="button button--primary" type="button" disabled={busy} onClick={() => void link()}>
        {busy ? "Confirm in your wallet…" : "Create my trading wallet"}
      </button>
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </>
  );
}
