import "server-only";

import { createHash } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";
import { encodeFunctionData, type Hex } from "viem";

import { readAnchor } from "@/lib/agents/anchor";
import { reason, sendFromNotary, type NotaryContext } from "@/lib/agents/anchor-send";
import { SITE } from "@/lib/erc8004";
import {
  ANSWERS_PER_TICK,
  IDENTITY_REGISTRY_ADDRESS,
  NEW_REQUESTS_PER_TICK,
  PREREG_CLAIM,
  VALIDATION_REGISTRY,
  identityRegistryAbi,
  keccakText,
  parseClaim,
  responseDocument,
  responseUri,
  validationRegistryAbi,
  verdict,
  type PreregChecks,
} from "@/lib/erc8004-validation";

import { notaryContext } from "./anchor";

type Result = { found: number; ignored: number; answered: number; waiting: number; failed: string[] };

const lower = (value: string) => value.toLowerCase();

/**
 * Hourly tick step (after the anchors): ERC-8004 validation requests sent to the notary wallet
 * (docs/erc8004-validation.md). First records new requests from the chain (at most NEW_REQUESTS_PER_TICK),
 * then answers pending ones (at most ANSWERS_PER_TICK). A request that is not a Zolva claim, or names an
 * unknown pre-registration, is marked ignored and never answered, so it costs no gas. One transaction at a
 * time; stops at the first send failure (an empty wallet or a stuck nonce would fail the next ones too).
 * Database reads: one lookup of known request hashes and the pending rows, both tiny.
 */
export async function answerValidations(db: SupabaseClient): Promise<Result | { skipped: "no notary" }> {
  const ctx = notaryContext();
  if (!ctx) return { skipped: "no notary" };
  const result: Result = { found: 0, ignored: 0, answered: 0, waiting: 0, failed: [] };
  await recordNewRequests(db, ctx, result);
  await answerPending(db, ctx, result);
  return result;
}

async function recordNewRequests(db: SupabaseClient, ctx: NotaryContext, result: Result): Promise<void> {
  const hashes = (await ctx.chain.readContract({
    address: VALIDATION_REGISTRY,
    abi: validationRegistryAbi,
    functionName: "getValidatorRequests",
    args: [ctx.wallet],
  })) as readonly Hex[];
  if (hashes.length === 0) return;
  const all = hashes.map(lower);
  const { data: known, error } = await db.from("erc8004_validations").select("request_hash").in("request_hash", all);
  if (error) throw new Error(`Loading validation requests failed: ${error.message}`);
  const seen = new Set((known ?? []).map((row) => row.request_hash as string));
  const fresh = all.filter((hash) => !seen.has(hash)).slice(0, NEW_REQUESTS_PER_TICK);

  for (const requestHash of fresh) {
    // requestURI is only in the event, so read the request's log (indexed by validator and hash).
    const [log] = await ctx.chain.getContractEvents({
      address: VALIDATION_REGISTRY,
      abi: validationRegistryAbi,
      eventName: "ValidationRequest",
      args: { validatorAddress: ctx.wallet, requestHash: requestHash as Hex },
      fromBlock: 0n,
    });
    if (!log) continue;
    const [tx, block] = await Promise.all([ctx.chain.getTransaction({ hash: log.transactionHash }), ctx.chain.getBlock({ blockNumber: log.blockNumber })]);
    const requestUri = log.args.requestURI ?? "";
    const claim = parseClaim(requestUri, requestHash);
    let preregistrationId: string | null = null;
    let ignoredReason: string | null = claim ? null : "not_a_zolva_claim";
    if (claim) {
      const { data: prereg, error: preregError } = await db.from("preregistrations").select("id").eq("id", claim.preregistrationId).maybeSingle();
      if (preregError) throw new Error(`Loading the pre-registration failed: ${preregError.message}`);
      if (prereg) preregistrationId = claim.preregistrationId;
      else ignoredReason = "unknown_preregistration";
    }
    const { error: insertError } = await db.from("erc8004_validations").insert({
      request_hash: requestHash,
      agent_id: String(log.args.agentId ?? 0n),
      // Kept short: the text is attacker supplied and only shown back for ignored requests.
      request_uri: requestUri.slice(0, 300),
      requester: lower(tx.from),
      request_tx: lower(log.transactionHash),
      requested_at: new Date(Number(block.timestamp) * 1000).toISOString(),
      preregistration_id: preregistrationId,
      status: ignoredReason ? "ignored" : "pending",
      reason: ignoredReason,
    });
    if (insertError) throw new Error(`Recording a validation request failed: ${insertError.message}`);
    result.found += 1;
    if (ignoredReason) result.ignored += 1;
  }
}

async function answerPending(db: SupabaseClient, ctx: NotaryContext, result: Result): Promise<void> {
  const { data: pending, error } = await db
    .from("erc8004_validations")
    .select("request_hash, agent_id, request_uri, requester, preregistration_id")
    .eq("status", "pending")
    .order("created_at")
    .limit(ANSWERS_PER_TICK);
  if (error) throw new Error(`Loading pending validations failed: ${error.message}`);

  for (const row of (pending ?? []) as { request_hash: string; agent_id: string; request_uri: string; requester: string; preregistration_id: string }[]) {
    try {
      const { data: prereg, error: preregError } = await db
        .from("preregistrations")
        .select("owner, rules_hash, input, anchor_tx")
        .eq("id", row.preregistration_id)
        .single();
      if (preregError) throw new Error(preregError.message);
      // The anchor tick writes the hash within the hour; answer after that.
      if (!prereg.anchor_tx) {
        result.waiting += 1;
        continue;
      }
      const checks = await checkPreregistration(ctx, row, prereg as { owner: string; rules_hash: string; input: string; anchor_tx: string });
      const answer = verdict(checks);
      const json = responseDocument({
        requestHash: row.request_hash,
        requestUri: row.request_uri,
        agentId: row.agent_id,
        preregistrationId: row.preregistration_id,
        rulesHash: prereg.rules_hash as string,
        anchorTx: prereg.anchor_tx as string,
        checks,
        verdict: answer,
        checkedAt: new Date().toISOString(),
        site: SITE,
      });
      const responseHash = keccakText(json);
      // Stored before it is sent, so the document served always matches the hash on chain.
      const { error: saveError } = await db
        .from("erc8004_validations")
        .update({ response: answer.response, reason: answer.reason, response_json: json, response_hash: responseHash })
        .eq("request_hash", row.request_hash)
        .eq("status", "pending");
      if (saveError) throw new Error(saveError.message);

      const data = encodeFunctionData({
        abi: validationRegistryAbi,
        functionName: "validationResponse",
        args: [row.request_hash as Hex, answer.response, responseUri(SITE, row.request_hash), responseHash, PREREG_CLAIM],
      });
      const gas = await ctx.chain.estimateGas({ account: ctx.wallet, to: VALIDATION_REGISTRY, data });
      const sent = await sendFromNotary(ctx, { to: VALIDATION_REGISTRY, data, gasLimit: (gas * 3n) / 2n });
      if (!sent.ok) {
        result.failed.push(`validation ${row.request_hash}: ${sent.detail}`);
        return;
      }
      const { error: doneError } = await db
        .from("erc8004_validations")
        .update({ status: "answered", response_tx: lower(sent.tx), responded_at: sent.at })
        .eq("request_hash", row.request_hash);
      if (doneError) {
        result.failed.push(`validation ${row.request_hash}: sent ${sent.tx} but not recorded: ${doneError.message}`);
        return;
      }
      result.answered += 1;
    } catch (cause) {
      result.failed.push(`validation ${row.request_hash}: ${reason(cause)}`);
      return;
    }
  }
}

/** The three checks of claim 1 (lib/erc8004-validation.ts), read from the record and the chain. */
async function checkPreregistration(
  ctx: NotaryContext,
  row: { agent_id: string; requester: string },
  prereg: { owner: string; rules_hash: string; input: string; anchor_tx: string },
): Promise<PreregChecks> {
  const hashMatches = createHash("sha256").update(prereg.input, "utf8").digest("hex") === prereg.rules_hash;

  const anchorHash = prereg.anchor_tx as Hex;
  const [anchorTx, anchorReceipt] = await Promise.all([ctx.chain.getTransaction({ hash: anchorHash }), ctx.chain.getTransactionReceipt({ hash: anchorHash })]);
  const notary = lower(ctx.wallet);
  const anchorOnChain =
    anchorReceipt.status === "success" && lower(anchorTx.from) === notary && lower(anchorTx.to ?? "") === notary && readAnchor(anchorTx.input) === prereg.rules_hash;

  const agentId = BigInt(row.agent_id);
  const read = (functionName: "ownerOf" | "getAgentWallet") =>
    ctx.chain.readContract({ address: IDENTITY_REGISTRY_ADDRESS, abi: identityRegistryAbi, functionName, args: [agentId] }).then(
      (address) => lower(address as string),
      () => null,
    );
  const [owner, agentWallet] = await Promise.all([read("ownerOf"), read("getAgentWallet")]);
  const account = lower(prereg.owner);
  const linked = [owner, agentWallet, lower(row.requester)].includes(account);

  return { hashMatches, anchorOnChain, linked };
}
