"use client";

import { useRouter } from "next/navigation";

import { LiveApply } from "@/components/app/LiveApply";
import { TradingWalletStep } from "@/components/app/TradingWalletStep";

/**
 * What comes before a new trench agent: the real money sign-up, then (`linkWallet`) the trading wallet step
 * for a browser wallet login, which gives it the Privy account that will own the agent's wallet.
 */
export function TrenchApply({ application, linkWallet }: { application: "none" | "pending" | "approved" | "rejected"; linkWallet: boolean }) {
  const router = useRouter();
  return (
    <div className="card live-setup">
      {linkWallet ? <TradingWalletStep onLinked={() => router.refresh()} /> : <LiveApply application={application} defaultVenue="trench" onApplied={() => router.refresh()} />}
    </div>
  );
}
