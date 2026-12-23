/**
 * Real money sign-up. Open to everyone since 2026-12-23 (owner decision): a wallet that declares its
 * country, is not a US person and accepts the terms and risks is switched on at once. Before that
 * (from 2026-12-10) the owner approved each wallet by hand.
 *
 * Without an approved row the wallet can add no Zolva signer, launch no live or DCA agent
 * (live_agent_guard checks it too) and create no trench agent. `npm run live:reject` blocks a wallet,
 * and the form can never undo that. Validation is pure so it is unit tested; the database calls take
 * a client.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { isLiveBlockedCountry } from "../auth/geo.ts";

export type ApplicationStatus = "none" | "pending" | "approved" | "rejected";
export type ApplicationVenue = "spot" | "perps" | "trench" | "any";

export const APPLICATION_VENUES: readonly ApplicationVenue[] = ["spot", "perps", "trench", "any"];

export type ApplicationInput = {
  residence: string;
  notUsPerson: boolean;
  venue: ApplicationVenue;
  capitalUsd: number;
  contact: string | null;
  note: string | null;
  termsAccepted: boolean;
  riskAccepted: boolean;
};

export type ParsedApplication = { ok: true; value: ApplicationInput } | { ok: false; error: string };

const clean = (value: unknown, max: number): string | null => {
  if (typeof value !== "string") return null;
  // Control characters out, so a contact or note can never break a Telegram message or a log line.
  const text = value.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  return text ? text.slice(0, max) : null;
};

/** Checks what the Studio form sent. The country rule matches LIVE_BLOCKED_COUNTRIES. */
export function parseApplication(body: unknown): ParsedApplication {
  const input = (body ?? {}) as Record<string, unknown>;
  const residence = typeof input.residence === "string" ? input.residence.trim().toUpperCase() : "";
  if (!/^[A-Z]{2}$/.test(residence)) return { ok: false, error: "Pick the country you live in." };
  if (isLiveBlockedCountry(residence)) return { ok: false, error: "Real money trading is not available in your country. Paper trading stays open." };
  if (input.notUsPerson !== true) return { ok: false, error: "Real money is not available to US persons." };
  const venue = input.venue as ApplicationVenue;
  if (!APPLICATION_VENUES.includes(venue)) return { ok: false, error: "Pick what you want to trade." };
  const capitalUsd = Number(input.capitalUsd);
  if (!Number.isFinite(capitalUsd) || capitalUsd < 10 || capitalUsd > 1_000_000) return { ok: false, error: "Enter how much you plan to put in, from $10." };
  if (input.termsAccepted !== true || input.riskAccepted !== true) return { ok: false, error: "Accept the terms and the risks to continue." };
  return {
    ok: true,
    value: { residence, notUsPerson: true, venue, capitalUsd: Math.round(capitalUsd * 100) / 100, contact: clean(input.contact, 100), note: clean(input.note, 500), termsAccepted: true, riskAccepted: true },
  };
}

/** The wallet's sign-up status ("none" when it never filled in the form). */
export async function applicationStatus(db: SupabaseClient, owner: string): Promise<ApplicationStatus> {
  const { data, error } = await db.from("live_applications").select("status").eq("address", owner.toLowerCase()).maybeSingle();
  if (error) throw new Error(`Loading the application failed: ${error.message}`);
  return (data?.status as ApplicationStatus | undefined) ?? "none";
}

export async function isLiveApproved(db: SupabaseClient, owner: string): Promise<boolean> {
  return (await applicationStatus(db, owner)) === "approved";
}

export class ApplicationError extends Error {}

/**
 * Stores the declarations and switches real money on for the wallet. An approved or rejected row is
 * never overwritten from the form: only the owner changes those, with the script.
 */
export async function submitApplication(db: SupabaseClient, owner: string, input: ApplicationInput, ipCountry: string | null): Promise<void> {
  const address = owner.toLowerCase();
  const current = await applicationStatus(db, address);
  if (current === "approved") throw new ApplicationError("Real money is already on for your wallet.");
  if (current === "rejected") throw new ApplicationError("Real money is blocked for this wallet. Contact us on X (@zolva_agent) if you think that is wrong.");
  const now = new Date().toISOString();
  const { error } = await db.from("live_applications").upsert(
    {
      address,
      status: "approved",
      residence: input.residence,
      not_us_person: input.notUsPerson,
      ip_country: ipCountry,
      venue: input.venue,
      capital_usd: input.capitalUsd,
      contact: input.contact,
      note: input.note,
      terms_accepted_at: now,
      risk_accepted_at: now,
      decided_at: now,
      decision_note: "automatic, real money open to everyone",
    },
    { onConflict: "address" },
  );
  if (error) throw new Error(`Saving the sign-up failed: ${error.message}`);
  // The site-wide terms record as well, so the wallet row says when this wallet accepted them.
  await db.from("wallets").update({ terms_accepted_at: now }).eq("address", address).is("terms_accepted_at", null);
}

/** Where a wallet finishes its setup after the form: trench goes to the new trench agent page, everything else to the Studio's real money steps. */
export const nextStepPath = (venue: ApplicationVenue): string => (venue === "trench" ? "/trenches/new" : "/studio?mode=live");

/** The Telegram text for the owner about a wallet that turned real money on. Plain text, no links to click blindly. */
export function applicationMessage(address: string, input: ApplicationInput, ipCountry: string | null): string {
  return [
    "Real money turned on by a new wallet",
    `Wallet: ${address}`,
    `Lives in: ${input.residence}${ipCountry && ipCountry !== input.residence ? ` (IP says ${ipCountry})` : ""}`,
    `Wants: ${input.venue}, about $${input.capitalUsd}`,
    input.contact ? `Contact: ${input.contact}` : null,
    input.note ? `Note: ${input.note}` : null,
    `Block: npm run live:reject -- ${address}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Linked Telegram chats of the admin wallets (live_settings.admin_wallets). */
export async function adminChats(db: SupabaseClient): Promise<number[]> {
  const { data: settings } = await db.from("live_settings").select("admin_wallets").eq("id", 1).maybeSingle();
  const wallets = ((settings?.admin_wallets as string[] | null) ?? []).map((wallet) => wallet.toLowerCase());
  if (!wallets.length) return [];
  const { data } = await db.from("telegram_links").select("chat_id").in("owner", wallets).not("chat_id", "is", null);
  return ((data ?? []) as { chat_id: number }[]).map((row) => Number(row.chat_id));
}
