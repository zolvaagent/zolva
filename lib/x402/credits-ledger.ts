import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { ChargeResult, CreditsLedger } from "./credits";

/**
 * The real CreditsLedger: api_call_charge / api_call_refund (migration 20261213000100_prepaid_api_calls).
 * Until that migration is applied the functions do not exist, and every prepaid call answers 503
 * ("closed") without charging.
 */
const MISSING_FUNCTION = new Set(["PGRST202", "42883"]);

export function supabaseCreditsLedger(client: SupabaseClient): CreditsLedger {
  return {
    async charge({ owner, keyId, endpoint, priceMicro }): Promise<ChargeResult> {
      const { data, error } = await client.rpc("api_call_charge", { p_owner: owner, p_key_id: keyId, p_endpoint: endpoint, p_price_micro: priceMicro });
      if (error) {
        if (error.code && MISSING_FUNCTION.has(error.code)) return { ok: false, reason: "closed" };
        throw new Error(`Charging credits failed: ${error.message}`);
      }
      const row = (Array.isArray(data) ? data[0] : data) as { call_id: number | null; paid_left: number | string | null } | undefined;
      const leftMicro = Number(row?.paid_left ?? 0);
      if (!row || row.call_id === null) return { ok: false, reason: "insufficient", leftMicro };
      return { ok: true, callId: Number(row.call_id), leftMicro };
    },
    async refund(callId, note) {
      const { error } = await client.rpc("api_call_refund", { p_id: callId, p_note: note });
      if (error) throw new Error(`Refunding credits failed: ${error.message}`);
    },
  };
}
