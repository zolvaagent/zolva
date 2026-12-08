import "server-only";

import { createHash } from "node:crypto";

import { FINGERPRINT_VERSION } from "@/lib/agents/fingerprint";
import { EXPLORER_URL } from "@/lib/chain";
import { db } from "@/lib/supabase";

import { cleanUserText } from "./format";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * GET /api/public/v1/preregistrations/{id}: one pre-registered set of rules (preregister_rules), as anyone may
 * read it: the settings, the exact text hashed, the hash, when Zolva recorded it and the Robinhood Chain
 * transaction. The account that made it is never shown. null for an unknown id.
 */
export async function preregistrationBody(id: string): Promise<Record<string, unknown> | null> {
  if (!UUID.test(id)) return null;
  const client = db();
  const { data, error } = await client
    .from("preregistrations")
    .select("id, label, strategy, params, token_addresses, rules_hash, input, created_at, anchor_tx, anchor_at")
    .eq("id", id.toLowerCase())
    .maybeSingle();
  if (error) throw new Error(`Loading the pre-registration failed: ${error.message}`);
  if (!data) return null;
  const { data: tokens, error: tokensError } = await client.from("tokens").select("address, symbol").in("address", data.token_addresses as string[]);
  if (tokensError) throw new Error(`Loading the markets failed: ${tokensError.message}`);
  const symbols = new Map((tokens ?? []).map((token) => [token.address as string, token.symbol as string]));
  const params = data.params as Record<string, unknown>;
  return {
    id: data.id,
    userText: { label: cleanUserText(data.label as string, 80) },
    strategy: data.strategy,
    venue: params.venue === "perps" ? "perps" : "spot",
    markets: (data.token_addresses as string[]).map((address) => ({ symbol: symbols.get(address) ?? null, address })),
    settings: params,
    rulesHash: data.rules_hash,
    fingerprintVersion: FINGERPRINT_VERSION,
    hashedText: data.input,
    // Checked on every read, so a record that was changed by hand would show it.
    hashMatches: createHash("sha256").update(data.input as string, "utf8").digest("hex") === data.rules_hash,
    recordedAt: data.created_at,
    anchorTx: data.anchor_tx,
    anchoredAt: data.anchor_at,
    explorerUrl: data.anchor_tx ? `${EXPLORER_URL}/tx/${data.anchor_tx}` : null,
    howToCheck: "SHA-256 of hashedText (UTF-8) equals rulesHash. The notary transaction's input is the text zolva:zr1: followed by rulesHash; its block time is the proof of when.",
    note: "A pre-registration proves which settings were recorded and when. Zolva does not run or replay this agent's trades yet.",
  };
}
