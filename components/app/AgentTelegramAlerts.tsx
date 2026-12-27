"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { useToast } from "@/components/ui/Providers";

/** The owner's Telegram alerts for one agent (app/(app)/agents/[id]/page.tsx reads them). */
export type TelegramAlerts = { connected: boolean; trades: boolean; vetoes: boolean };

type Props = {
  agentId: string;
  live: boolean;
  /** Vetoes exist only for paper agents with an AI co-pilot. */
  hasCopilot: boolean;
  telegram: TelegramAlerts;
};

/**
 * Telegram alerts on the agent page, for its owner: Connect Telegram when the account has no chat linked
 * (the same one-time link as Wallet Guardian), then a switch for trades and, with a co-pilot, for vetoes.
 */
export function AgentTelegramAlerts({ agentId, live, hasCopilot, telegram }: Props) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);

  // Back from Telegram: refresh so the switches show.
  useEffect(() => {
    if (!waiting) return;
    const onFocus = () => router.refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [waiting, router]);

  const save = async (changes: { telegramAlerts?: boolean; telegramVetoes?: boolean }) => {
    const response = await fetch(`/api/agents/${agentId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(changes) }).catch(() => null);
    return Boolean(response?.ok);
  };

  const connect = async () => {
    setBusy(true);
    // Asking to connect from this page means wanting this agent's trades: switch them on first.
    if (!telegram.trades && !(await save({ telegramAlerts: true }))) {
      setBusy(false);
      return toast("Saving failed. Please try again.");
    }
    const response = await fetch("/api/guardian/telegram", { method: "POST" }).catch(() => null);
    const body = (await response?.json().catch(() => null)) as { url?: string; error?: string } | null;
    setBusy(false);
    if (!response?.ok || !body?.url) return toast(body?.error ?? "Could not create a link. Please try again.");
    setWaiting(true);
    window.open(body.url, "_blank", "noopener,noreferrer");
  };

  const toggle = async (changes: { telegramAlerts?: boolean; telegramVetoes?: boolean }) => {
    setBusy(true);
    const ok = await save(changes);
    setBusy(false);
    if (!ok) toast("Saving failed. Please try again.");
    router.refresh();
  };

  return (
    <section className="card guardian-telegram agent-telegram" aria-label="Telegram alerts">
      <i className="ph ph-telegram-logo" aria-hidden="true" />
      <span className="guardian-telegram__text">
        <strong>{telegram.connected ? "Telegram alerts" : "Get this agent's trades on Telegram"}</strong>
        <span className="muted">
          {telegram.connected
            ? "One message an hour at most, only when something happens. /stop in the chat turns every alert off."
            : waiting
              ? "Press Start in Telegram, then come back here."
              : `A message when ${live ? "it trades with real money" : "it buys or sells"}, with its reason, even when Zolva is closed.`}
        </span>
      </span>
      {telegram.connected ? (
        <span className="agent-telegram__switches">
          <label className="agent-telegram__switch">
            <input type="checkbox" checked={telegram.trades} disabled={busy} onChange={(event) => void toggle({ telegramAlerts: event.target.checked })} />
            Trades
          </label>
          {hasCopilot && (
            <label className="agent-telegram__switch">
              <input type="checkbox" checked={telegram.vetoes} disabled={busy} onChange={(event) => void toggle({ telegramVetoes: event.target.checked })} />
              AI co-pilot vetoes
            </label>
          )}
        </span>
      ) : (
        <span className="guardian-telegram__actions">
          {waiting && (
            <button className="button button--ghost" type="button" onClick={() => router.refresh()}>
              I pressed Start
            </button>
          )}
          <button className="button button--primary" type="button" disabled={busy} onClick={() => void connect()}>
            Connect Telegram
          </button>
        </span>
      )}
    </section>
  );
}
