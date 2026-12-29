"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { track } from "@/lib/funnel";

/** What the page is for; it goes with the sign-up, so nobody has to pick it again. */
type Venue = "spot" | "trench";

/**
 * The real money sign-up (lib/live/applications.ts). Shown instead of the real money steps until the
 * wallet has filled it in; sending it switches real money on at once. `capitalUsd` is the amount the page
 * already asked for; without it the form asks.
 */
export function LiveApply({ application, venue = "spot", capitalUsd, onApplied }: { application: "none" | "pending" | "approved" | "rejected"; venue?: Venue; capitalUsd?: number; onApplied: () => void }) {
  const [form, setForm] = useState({ capitalUsd: "100", contact: "", notUsPerson: false, riskAccepted: false, termsAccepted: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Funnel: the form was shown (once per mount). Not for a blocked wallet, which sees no form.
  useEffect(() => {
    if (application !== "rejected") track("real_money_view", `form ${venue}`);
  }, [application, venue]);

  if (application === "rejected") {
    return <p className="live-apply__status">Real money is blocked for this wallet. Contact us on X (@zolva_agent) if you think that is wrong. Paper trading stays open.</p>;
  }

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/live/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ step: "apply", ...form, venue, capitalUsd: capitalUsd ?? Number(form.capitalUsd) }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Turning on real money failed. Please try again.");
      onApplied();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Turning on real money failed. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    // Not a <form>: the Studio shows this inside its own form, and a nested form's submit reloads the page
    // without ever sending the sign-up. The server checks every field.
    <div className="live-apply" role="group" aria-label="Turn on real money">
      <p>
        <strong>Real money is open to everyone on Zolva.</strong> Confirm this once and it is on for your wallet right away.
      </p>
      {capitalUsd === undefined && (
        <label className="live-apply__field">
          <span>About how much you plan to put in (USD)</span>
          <input className="input mono" type="number" min={10} step={1} required value={form.capitalUsd} onChange={(event) => set("capitalUsd", event.target.value)} />
        </label>
      )}
      <label className="live-apply__field">
        <span>
          X or Telegram handle <span className="muted">(optional)</span>
        </span>
        <input className="input" maxLength={100} placeholder="@yourname" value={form.contact} onChange={(event) => set("contact", event.target.value)} />
        <span className="muted">If a setup step gets stuck, this is the only way we can reach you and help.</span>
      </label>
      <label className="check">
        <input type="checkbox" checked={form.notUsPerson} onChange={(event) => set("notUsPerson", event.target.checked)} />
        <span>I am not a US person, and I do not live in a country where Zolva&apos;s real money trading is not offered.</span>
      </label>
      <label className="check">
        <input type="checkbox" checked={form.riskAccepted} onChange={(event) => set("riskAccepted", event.target.checked)} />
        <span>I understand an agent trades my own money on its rules, past results do not promise future ones, and I can lose some or all of it.</span>
      </label>
      <label className="check">
        <input type="checkbox" checked={form.termsAccepted} onChange={(event) => set("termsAccepted", event.target.checked)} />
        <span>
          I accept the <Link href="/terms">terms</Link>.
        </span>
      </label>
      {error && <p className="field-error">{error}</p>}
      <button className="button button--primary" type="button" onClick={() => void submit()} disabled={busy || !form.notUsPerson || !form.riskAccepted || !form.termsAccepted}>
        {busy ? "Turning on…" : "Turn on real money"}
      </button>
    </div>
  );
}
