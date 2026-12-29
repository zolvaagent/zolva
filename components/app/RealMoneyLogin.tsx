"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { useAuth } from "@/components/ui/Providers";
import { track } from "@/lib/funnel";

/**
 * Real money needs the wallet Zolva makes at an email or Google login: a browser wallet cannot let
 * Zolva trade on its own. Shown before the sign-up, so nobody fills it in for a wallet that cannot finish.
 */
export function RealMoneyLogin() {
  const { address, openLogin } = useAuth();
  const router = useRouter();
  // Funnel: who is asked to log in again, a browser wallet login or a logged-out visitor.
  const blocked = Boolean(address);
  useEffect(() => track("real_money_view", blocked ? "wallet_block" : "login_prompt"), [blocked]);
  return (
    <>
      <p>
        <strong>Real money needs the wallet Zolva makes for you.</strong> Agents trade every hour without asking you to sign, and a browser wallet cannot allow that.
        {address && " Paper agents you made with this wallet stay with it."}
      </p>
      <button
        className="button button--primary"
        type="button"
        onClick={() => openLogin(() => router.refresh(), { source: "real_money", heading: "Log in for real money", emailOnly: true })}
      >
        Log in with email or Google
      </button>
    </>
  );
}
