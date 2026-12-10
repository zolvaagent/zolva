"use client";

import { useRouter } from "next/navigation";

import { LiveApply } from "@/components/app/LiveApply";

/** The real money application on the new trench agent page; a refresh shows the next step. */
export function TrenchApply({ application }: { application: "none" | "pending" | "approved" | "rejected" }) {
  const router = useRouter();
  return (
    <div className="card live-setup">
      <LiveApply application={application} defaultVenue="trench" onApplied={() => router.refresh()} />
    </div>
  );
}
