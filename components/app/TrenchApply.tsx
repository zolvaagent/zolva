"use client";

import { useRouter } from "next/navigation";

import { LiveApply } from "@/components/app/LiveApply";
import { RealMoneyLogin } from "@/components/app/RealMoneyLogin";

/** The real money sign-up on the new trench agent page; a refresh shows the next step. */
export function TrenchApply({ application, externalWallet }: { application: "none" | "pending" | "approved" | "rejected"; externalWallet: boolean }) {
  const router = useRouter();
  return (
    <div className="card live-setup">
      {externalWallet ? <RealMoneyLogin /> : <LiveApply application={application} defaultVenue="trench" onApplied={() => router.refresh()} />}
    </div>
  );
}
