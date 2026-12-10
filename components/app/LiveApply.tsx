"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { LIVE_BLOCKED_COUNTRIES } from "@/lib/auth/geo";
import { COUNTRY_CODES } from "@/lib/countries";

type Venue = "spot" | "perps" | "trench" | "any";

const VENUES: { value: Venue; label: string }[] = [
  { value: "spot", label: "Stocks, ETH and BTC (spot)" },
  { value: "perps", label: "Perps on Lighter (coming later)" },
  { value: "trench", label: "Trench agents (memecoins)" },
  { value: "any", label: "Not sure yet" },
];

/**
 * The real money application (lib/live/applications.ts). Shown instead of the real money steps
 * until the owner approves the wallet; `application` is the wallet's current status.
 */
export function LiveApply({ application, defaultVenue = "spot", onApplied }: { application: "none" | "pending" | "approved" | "rejected"; defaultVenue?: Venue; onApplied: () => void }) {
  const countries = useMemo(() => {
    const names = typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
    return COUNTRY_CODES.filter((code) => !LIVE_BLOCKED_COUNTRIES.has(code))
      .map((code) => ({ code, name: names?.of(code) ?? code }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, []);
  const [form, setForm] = useState({ residence: "", venue: defaultVenue, capitalUsd: "100", contact: "", note: "", notUsPerson: false, riskAccepted: false, termsAccepted: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (application === "pending") {
    return (
      <p className="live-apply__status">
        <strong>Application received.</strong> We check every wallet by hand and switch real money on for it, usually within a day. This page shows the next steps once it is on.
      </p>
    );
  }
  if (application === "rejected") {
    return <p className="live-apply__status">Your application was not approved. Contact us on X (@zolva_agent) if you think that is wrong. Paper trading stays open.</p>;
  }

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/live/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ step: "apply", ...form, capitalUsd: Number(form.capitalUsd) }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Sending the application failed. Please try again.");
      onApplied();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Sending the application failed. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="live-apply"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <p>
        <strong>Real money is open to everyone on Zolva.</strong> Apply once for your wallet and we switch it on, usually within a day.
      </p>
      <label className="live-apply__field">
        <span>Country you live in</span>
        <select className="input" required value={form.residence} onChange={(event) => set("residence", event.target.value)}>
          <option value="">Pick a country</option>
          {countries.map((country) => (
            <option key={country.code} value={country.code}>
              {country.name}
            </option>
          ))}
        </select>
      </label>
      <label className="live-apply__field">
        <span>What you want to trade</span>
        <select className="input" value={form.venue} onChange={(event) => set("venue", event.target.value as Venue)}>
          {VENUES.map((venue) => (
            <option key={venue.value} value={venue.value}>
              {venue.label}
            </option>
          ))}
        </select>
      </label>
      <label className="live-apply__field">
        <span>About how much you plan to put in (USD)</span>
        <input className="input mono" type="number" min={10} step={1} required value={form.capitalUsd} onChange={(event) => set("capitalUsd", event.target.value)} />
      </label>
      <label className="live-apply__field">
        <span>
          X or Telegram handle <span className="muted">(optional, so we can reach you)</span>
        </span>
        <input className="input" maxLength={100} value={form.contact} onChange={(event) => set("contact", event.target.value)} />
      </label>
      <label className="live-apply__field">
        <span>
          Anything we should know <span className="muted">(optional)</span>
        </span>
        <textarea className="input" maxLength={500} rows={2} value={form.note} onChange={(event) => set("note", event.target.value)} />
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
      <button className="button button--primary" type="submit" disabled={busy || !form.residence || !form.notUsPerson || !form.riskAccepted || !form.termsAccepted}>
        {busy ? "Sending…" : "Apply for real money"}
      </button>
    </form>
  );
}
