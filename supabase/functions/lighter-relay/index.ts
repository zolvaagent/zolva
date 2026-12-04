// lighter-relay: forwards an already-signed Lighter transaction to Lighter's sendTx from a fixed region.
//
// Why: Lighter refuses orders from restricted jurisdictions (the US among them) by the caller's IP.
// zolva-lighter runs on Cloudflare, which may run it on any machine, and on 2026-12-03 the live agent's
// stop-loss orders were refused as coming from a restricted jurisdiction. This function runs in a Supabase
// region the caller picks from ALLOWED_REGIONS, so the order leaves from a fixed place that Lighter allows.
//
// It holds no keys and cannot sign: it only passes on a transaction zolva-lighter signed. It sends to one
// fixed Lighter URL, accepts only order and leverage transactions, and only for callers holding the relay
// token (zolva-lighter's LIGHTER_RELAY_TOKEN secret). The token's SHA-256 is below; the token itself is never
// stored in the repository. Deployed with verify_jwt off, since the token is the check.
//
// Callers must send `x-region: <region>` so Supabase runs it there; a region not in ALLOWED_REGIONS refuses
// (503) rather than send from a place Lighter may block.

const LIGHTER_SEND_TX = "https://api.rh.lighter.xyz/api/v1/sendTx";
/**
 * Supabase regions the relay may send from. Each was tested on 2026-12-04 with an invalid transaction and got
 * Lighter's "invalid tx info" answer, not a location refusal. Singapore (ap-southeast-1) got "restricted
 * jurisdiction", so it is not listed; US, Canada and UK regions are restricted by Lighter's terms and are never
 * listed. zolva-lighter uses Tokyo (ap-northeast-1).
 */
const ALLOWED_REGIONS = new Set(["ap-northeast-1", "ap-northeast-2", "ap-south-1", "ap-southeast-2", "eu-central-1", "eu-west-3", "sa-east-1"]);
/** SHA-256 (hex) of the relay token. Rotate: new token, new hash here, redeploy, update the Worker secret. */
const TOKEN_SHA256 = "b41ff0bf0c04096267e118293352f6e6af3f19badf98801a1a8f1b8258504c94";
/** Lighter transaction types this relay passes on: create order (14) and update leverage (20). */
const ALLOWED_TX_TYPES = new Set([14, 20]);
const USER_AGENT = "zolva-lighter-relay/1.0";

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Compares two equal-length hex strings without stopping at the first difference. */
function sameHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status });
}

Deno.serve(async (request) => {
  const region = Deno.env.get("SB_REGION") ?? "unknown";
  if (request.method !== "POST") return json({ error: "POST only" }, 405);

  const token = request.headers.get("x-relay-token") ?? "";
  if (!token || !sameHex(await sha256Hex(token), TOKEN_SHA256)) return json({ error: "unauthorized" }, 401);
  if (!ALLOWED_REGIONS.has(region)) return json({ error: `relay ran in ${region}, which is not an allowed region; nothing sent`, region }, 503);

  const body = (await request.json().catch(() => null)) as { tx_type?: unknown; tx_info?: unknown } | null;
  const txType = Number(body?.tx_type);
  const txInfo = body?.tx_info;
  if (!ALLOWED_TX_TYPES.has(txType) || typeof txInfo !== "string" || txInfo.length === 0 || txInfo.length > 10_000) {
    return json({ error: "expected { tx_type: 14 | 20, tx_info: string }" }, 400);
  }

  const upstream = await fetch(LIGHTER_SEND_TX, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": USER_AGENT },
    body: new URLSearchParams({ tx_type: String(txType), tx_info: txInfo, price_protection: "true" }).toString(),
  });
  const lighter = await upstream.json().catch(() => ({}));
  // Lighter's own answer, unchanged, plus where it was sent from.
  return json({ status: upstream.status, lighter, region });
});
