import "server-only";

import { db } from "@/lib/supabase";

const HASH = /^0x[0-9a-f]{64}$/i;

/**
 * GET /api/public/v1/validations/{requestHash}. Once answered, the body is the stored response document
 * itself (lib/erc8004-validation.ts responseDocument): parsed and re-serialized, it is byte for byte the text
 * whose keccak256 is the responseHash on chain. Before that, the request's status. null for an unknown hash.
 */
export async function validationBody(requestHash: string): Promise<Record<string, unknown> | null> {
  if (!HASH.test(requestHash)) return null;
  const { data, error } = await db()
    .from("erc8004_validations")
    .select("request_hash, agent_id, status, reason, response_json")
    .eq("request_hash", requestHash.toLowerCase())
    .maybeSingle();
  if (error) throw new Error(`Loading the validation failed: ${error.message}`);
  if (!data) return null;
  if (data.status === "answered" && data.response_json) return JSON.parse(data.response_json as string) as Record<string, unknown>;
  return {
    requestHash: data.request_hash,
    agentId: data.agent_id,
    status: data.status,
    // Ignored requests say why; pending ones are answered within a few hourly ticks.
    reason: data.status === "ignored" ? data.reason : null,
    note: "Zolva answers zolva-prereg:1:<pre-registration id> requests once the pre-registration is on chain. See https://zolvaagent.app/docs/integrate#validation.",
  };
}
