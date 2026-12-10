/**
 * Rules fingerprint on chain (docs/zolva-v2-plan.md, Pillar A item 1; owner's yes 2026-12-07).
 *
 * Each agent's fingerprint (lib/agents/fingerprint.ts) is written once on Robinhood Chain: a transaction
 * from Zolva's notary wallet to itself, value 0, whose calldata is the ASCII tag "zolva:zr1:" followed by
 * the 32 bytes of the SHA-256. No contract and no agent id or name, so a private agent reveals nothing.
 * Anyone can open the transaction on Blockscout, read the input data and compare it with the hash of the
 * settings text the proof page and the Public API show; the block time says when it was recorded.
 *
 * The notary wallet is a Privy server wallet owned by Zolva's signer, under a policy that only lets it
 * sign value 0 transactions on chain 4663 (notaryPolicyRules), so the signer cannot move funds: to itself
 * (anchors), and validationResponse calls on the ERC-8004 Validation Registry (lib/erc8004-validation.ts).
 * Pure, so it is unit tested; lib/data/anchor.ts sends and records.
 */
import { ROBINHOOD_CHAIN_ID } from "../chain.ts";
import { VALIDATION_REGISTRY, validationRegistryAbi } from "../erc8004-validation.ts";

/** Zolva's notary wallet (scripts/notary-setup.mts, 2026-12-07): public, shown on the methodology page. */
export const NOTARY_WALLET = "0x05e2df03f5de0bea4f955c76b580ad9907f8466f";

/** The calldata prefix, "zolva:" plus the fingerprint version. */
export const ANCHOR_TAG = "zolva:zr1:";

const hexOf = (text: string) => Array.from(new TextEncoder().encode(text), (byte) => byte.toString(16).padStart(2, "0")).join("");

/** Calldata for one fingerprint: the tag in ASCII, then the 32 byte hash. */
export function anchorCalldata(sha256: string): `0x${string}` {
  if (!/^[0-9a-f]{64}$/.test(sha256)) throw new Error("A fingerprint is 64 lowercase hex characters.");
  return `0x${hexOf(ANCHOR_TAG)}${sha256}`;
}

/** The fingerprint a transaction's input data records, or null when it is not an anchor. */
export function readAnchor(input: string): string | null {
  const data = input.toLowerCase().replace(/^0x/, "");
  const tag = hexOf(ANCHOR_TAG);
  if (!data.startsWith(tag)) return null;
  const hash = data.slice(tag.length);
  return /^[0-9a-f]{64}$/.test(hash) ? hash : null;
}

/**
 * True when the fingerprint reached the chain more than an hour after the agent was made (agents from before
 * 2026-12-07, or a retry): the chain then proves the settings only from that time on, and the page says so.
 */
export function anchoredAfterStart(createdAt: string, anchoredAt: string): boolean {
  return Date.parse(anchoredAt) - Date.parse(createdAt) > 3600 * 1000;
}

/**
 * The Privy policy of the notary wallet, on Robinhood Chain only, value 0 only:
 * 1. transactions to itself (anchors);
 * 2. validationResponse calls on the Validation Registry (ERC-8004 answers, owner's yes 2026-12-10). The
 *    calldata condition only decodes validationResponse, so no other function of the registry can be signed.
 */
export function notaryPolicyRules(wallet: string) {
  const onChain = { field_source: "ethereum_transaction", field: "chain_id", operator: "eq", value: String(ROBINHOOD_CHAIN_ID) };
  const noValue = { field_source: "ethereum_transaction", field: "value", operator: "eq", value: "0" };
  return [
    {
      name: "Value 0 transactions to itself only",
      method: "eth_signTransaction",
      action: "ALLOW",
      conditions: [onChain, { field_source: "ethereum_transaction", field: "to", operator: "eq", value: wallet.toLowerCase() }, noValue],
    },
    {
      name: "ERC-8004 validation answers only",
      method: "eth_signTransaction",
      action: "ALLOW",
      conditions: [
        onChain,
        { field_source: "ethereum_transaction", field: "to", operator: "eq", value: VALIDATION_REGISTRY },
        noValue,
        {
          field_source: "ethereum_calldata",
          field: "validationResponse.response",
          abi: validationRegistryAbi.filter((item) => item.type === "function" && item.name === "validationResponse"),
          operator: "lte",
          value: "100",
        },
      ],
    },
  ];
}
