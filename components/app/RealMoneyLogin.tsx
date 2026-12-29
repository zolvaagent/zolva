"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { useAuth } from "@/components/ui/Providers";
import { track } from "@/lib/funnel";

/** Shown to logged-out visitors in place of the real money steps. Every login works: see TradingWalletStep. */
export function RealMoneyLogin() {
  const { openLogin } = useAuth();
  const router = useRouter();
  useEffect(() => track("real_money_view", "login_prompt"), []);
  return (
    <>
      <p>
        <strong>Log in to set up real money.</strong> Use your email, Google or a wallet like MetaMask or Rabby.
      </p>
      <button className="button button--primary" type="button" onClick={() => openLogin(() => router.refresh(), { source: "real_money", heading: "Log in for real money" })}>
        Log in
      </button>
    </>
  );
}
