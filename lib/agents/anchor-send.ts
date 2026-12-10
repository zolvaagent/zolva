/**
 * Sends one rules fingerprint to Robinhood Chain from Zolva's notary wallet and records the transaction on
 * the agent (agents.rules_anchor_tx / rules_anchor_at; the database keeps the first value). The calldata
 * and the wallet's policy are in lib/agents/anchor.ts.
 *
 * Shared by the app (lib/data/anchor.ts, right after an agent is made) and scripts/anchor-fingerprints.mts
 * (backfill and retries), so imports stay relative and nothing here is server-only.
 */
import type { PrivyClient } from "@privy-io/node";
import type { SupabaseClient } from "@supabase/supabase-js";
import { BaseError, type Hex, type PublicClient } from "viem";

import { ROBINHOOD_CHAIN_ID } from "../chain.ts";

import { anchorCalldata, readAnchor } from "./anchor.ts";

export type NotaryContext = {
  chain: PublicClient;
  privy: PrivyClient;
  /** P-256 key of Zolva's signer (PRIVY_AUTHORIZATION_KEY), which owns the notary wallet. */
  authorizationKey: string;
  walletId: string;
  wallet: Hex;
};

export type AnchorResult = { agentId: string; status: "anchored" | "already" | "no_hash" | "failed"; tx?: Hex; detail?: string };

/** Gas for a value 0 transaction with 42 bytes of calldata is about 22,600; this leaves room. */
const GAS_LIMIT = 40_000n;
const RECEIPT_TIMEOUT_MS = 60_000;

/** A short reason without the RPC URL (it holds our API key). */
export function reason(cause: unknown): string {
  const text = cause instanceof BaseError ? cause.shortMessage : cause instanceof Error ? cause.message : String(cause);
  return text.replace(/https?:\/\/\S+/g, "[url]").slice(0, 200);
}

type Sent = { ok: true; tx: Hex; at: string; blockNumber: bigint } | { ok: false; tx?: Hex; detail: string };

/**
 * Signs one value 0 transaction with the notary wallet (Privy, under its policy: notaryPolicyRules), sends it
 * and waits for the receipt. Shared by the anchors here and ERC-8004 validation answers (lib/erc8004/validation.ts).
 */
export async function sendFromNotary(ctx: NotaryContext, call: { to: Hex; data: Hex; gasLimit: bigint }): Promise<Sent> {
  const [nonce, fees] = await Promise.all([ctx.chain.getTransactionCount({ address: ctx.wallet, blockTag: "pending" }), ctx.chain.estimateFeesPerGas()]);
  const signed = await ctx.privy
    .wallets()
    .ethereum()
    .signTransaction(ctx.walletId, {
      params: {
        transaction: {
          type: 2,
          chain_id: ROBINHOOD_CHAIN_ID,
          to: call.to,
          data: call.data,
          value: 0,
          nonce,
          gas_limit: Number(call.gasLimit),
          max_fee_per_gas: Number(fees.maxFeePerGas * 2n),
          max_priority_fee_per_gas: Number(fees.maxPriorityFeePerGas ?? 0n),
        },
      },
      authorization_context: { authorization_private_keys: [ctx.authorizationKey] },
    });
  const tx = await ctx.chain.sendRawTransaction({ serializedTransaction: signed.signed_transaction as Hex });
  const receipt = await ctx.chain.waitForTransactionReceipt({ hash: tx, timeout: RECEIPT_TIMEOUT_MS });
  if (receipt.status !== "success") return { ok: false, tx, detail: "transaction reverted" };
  const block = await ctx.chain.getBlock({ blockNumber: receipt.blockNumber });
  return { ok: true, tx, at: new Date(Number(block.timestamp) * 1000).toISOString(), blockNumber: receipt.blockNumber };
}

/** Sends one hash from the notary wallet to itself, waits for the receipt and reads the calldata back. */
async function sendHash(ctx: NotaryContext, hash: string): Promise<Sent> {
  const sent = await sendFromNotary(ctx, { to: ctx.wallet, data: anchorCalldata(hash), gasLimit: GAS_LIMIT });
  if (!sent.ok) return sent;
  // Read back what the chain holds before recording it.
  const onChain = await ctx.chain.getTransaction({ hash: sent.tx });
  if (readAnchor(onChain.input) !== hash) return { ok: false, tx: sent.tx, detail: "calldata on chain does not match the hash" };
  return sent;
}

/** Writes one agent's fingerprint on chain, waits for the receipt and records it. Never throws. */
export async function anchorAgent(db: SupabaseClient, ctx: NotaryContext, agentId: string): Promise<AnchorResult> {
  try {
    const { data: agent, error } = await db.from("agents").select("rules_hash, rules_anchor_tx").eq("id", agentId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!agent?.rules_hash) return { agentId, status: "no_hash" };
    if (agent.rules_anchor_tx) return { agentId, status: "already", tx: agent.rules_anchor_tx as Hex };
    const sent = await sendHash(ctx, agent.rules_hash);
    if (!sent.ok) return { agentId, status: "failed", tx: sent.tx, detail: sent.detail };
    const { error: updateError } = await db.from("agents").update({ rules_anchor_tx: sent.tx, rules_anchor_at: sent.at }).eq("id", agentId).is("rules_anchor_tx", null);
    if (updateError) return { agentId, status: "failed", tx: sent.tx, detail: `sent but not recorded: ${updateError.message}` };
    return { agentId, status: "anchored", tx: sent.tx };
  } catch (cause) {
    return { agentId, status: "failed", detail: reason(cause) };
  }
}

/**
 * Writes a later settings version's fingerprint on chain (agent_settings_versions, version 2 on) and records
 * it; the database keeps the first value. The hash must already be stored. Never throws.
 */
export async function anchorVersion(db: SupabaseClient, ctx: NotaryContext, agentId: string, version: number, hash: string): Promise<AnchorResult> {
  try {
    const sent = await sendHash(ctx, hash);
    if (!sent.ok) return { agentId, status: "failed", tx: sent.tx, detail: sent.detail };
    const { error } = await db
      .from("agent_settings_versions")
      .update({ anchor_tx: sent.tx, anchor_at: sent.at })
      .eq("agent_id", agentId)
      .eq("version", version)
      .is("anchor_tx", null);
    if (error) return { agentId, status: "failed", tx: sent.tx, detail: `sent but not recorded: ${error.message}` };
    return { agentId, status: "anchored", tx: sent.tx };
  } catch (cause) {
    return { agentId, status: "failed", detail: reason(cause) };
  }
}

/**
 * Writes a pre-registration's hash on chain (preregistrations, made with preregister_rules) and records it; the
 * database keeps the first value. Never throws.
 */
export async function anchorPreregistration(db: SupabaseClient, ctx: NotaryContext, id: string, hash: string): Promise<AnchorResult> {
  try {
    const sent = await sendHash(ctx, hash);
    if (!sent.ok) return { agentId: id, status: "failed", tx: sent.tx, detail: sent.detail };
    const { error } = await db.from("preregistrations").update({ anchor_tx: sent.tx, anchor_at: sent.at }).eq("id", id).is("anchor_tx", null);
    if (error) return { agentId: id, status: "failed", tx: sent.tx, detail: `sent but not recorded: ${error.message}` };
    return { agentId: id, status: "anchored", tx: sent.tx };
  } catch (cause) {
    return { agentId: id, status: "failed", detail: reason(cause) };
  }
}
