/**
 * ERC-8004 validation answers (docs/erc8004-validation.md; owner's yes 2026-12-10).
 *
 * An agent's owner asks Zolva to validate a claim by calling validationRequest on the Validation Registry on
 * Robinhood Chain with Zolva's notary wallet as the validator. Zolva answers only claims it can check from its
 * own records. Claim 1, `zolva-prereg:1:<preregistration id>`: "this agent's rules were pre-registered on Zolva,
 * and their hash is on Robinhood Chain". 100 when the record is intact, its anchor transaction on chain holds
 * the hash, and the agent is linked to the Zolva account that made the pre-registration; 0 otherwise.
 *
 * Pure (no database, no network), so it is unit tested. lib/data/erc8004-validation.ts reads and sends.
 * Imports stay relative: lib/agents/anchor.ts (used by scripts) reads the registry address from here.
 */
import { keccak256, stringToBytes, type Hex } from "viem";

/**
 * The Validation Registry on Robinhood Chain (an upgradeable proxy). Not in the erc-8004-contracts README list;
 * found on chain 2026-12-10, where HEY Research's proof-of-ship uses it. Its standard reads were checked over RPC.
 */
export const VALIDATION_REGISTRY = "0x8004cc8439f36fd5f9f049d9ff86523df6daab58";
/** Identity Registry on Robinhood Chain (same address as lib/erc8004.ts, lowercase). */
export const IDENTITY_REGISTRY_ADDRESS = "0x8004a169fb4a3325136eb29fa0ceb6d2e539a432";

/** The claim kind and version; also the `tag` Zolva writes with each answer. */
export const PREREG_CLAIM = "zolva-prereg:1";
/** Answers the tick sends per run (each waits for its block): bounds the notary wallet's gas. */
export const ANSWERS_PER_TICK = 5;
/** New requests the tick reads per run (one log query and one transaction read each). */
export const NEW_REQUESTS_PER_TICK = 20;

export const validationRegistryAbi = [
  {
    type: "function",
    name: "validationResponse",
    stateMutability: "nonpayable",
    inputs: [
      { name: "requestHash", type: "bytes32" },
      { name: "response", type: "uint8" },
      { name: "responseURI", type: "string" },
      { name: "responseHash", type: "bytes32" },
      { name: "tag", type: "string" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "getValidatorRequests",
    stateMutability: "view",
    inputs: [{ name: "validatorAddress", type: "address" }],
    outputs: [{ name: "requestHashes", type: "bytes32[]" }],
  },
  {
    type: "event",
    name: "ValidationRequest",
    anonymous: false,
    inputs: [
      { name: "validatorAddress", type: "address", indexed: true },
      { name: "agentId", type: "uint256", indexed: true },
      { name: "requestURI", type: "string", indexed: false },
      { name: "requestHash", type: "bytes32", indexed: true },
    ],
  },
] as const;

export const identityRegistryAbi = [
  { type: "function", name: "ownerOf", stateMutability: "view", inputs: [{ name: "tokenId", type: "uint256" }], outputs: [{ name: "", type: "address" }] },
  { type: "function", name: "getAgentWallet", stateMutability: "view", inputs: [{ name: "agentId", type: "uint256" }], outputs: [{ name: "", type: "address" }] },
] as const;

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const PREREG_PATTERN = new RegExp(`^${PREREG_CLAIM}:(${UUID})$`);

/** The request text an agent owner sends for one pre-registration. */
export function preregClaim(preregistrationId: string): string {
  return `${PREREG_CLAIM}:${preregistrationId.toLowerCase()}`;
}

/** keccak256 of UTF-8 text. */
export function keccakText(text: string): Hex {
  return keccak256(stringToBytes(text));
}

/** The requestHash Zolva expects with a request text: its keccak256. */
export const requestHashOf = keccakText;

/** The pre-registration a request is about, or null when it is not a claim Zolva answers. */
export function parseClaim(requestUri: string, requestHash: string): { preregistrationId: string } | null {
  const match = PREREG_PATTERN.exec(requestUri);
  if (!match) return null;
  if (requestHashOf(requestUri) !== requestHash.toLowerCase()) return null;
  return { preregistrationId: match[1] };
}

export type PreregChecks = {
  /** SHA-256 of the stored settings text still equals the stored rules hash. */
  hashMatches: boolean;
  /** The anchor transaction succeeded, went from the notary wallet to itself, and its input holds the hash. */
  anchorOnChain: boolean;
  /** The agent's owner, its agentWallet or the requester is the account that made the pre-registration. */
  linked: boolean;
};

export type Verdict = { response: 0 | 100; reason: "ok" | "hash_mismatch" | "anchor_mismatch" | "not_linked" };

/** 100 only when every check passes; otherwise 0 with the first failed check. */
export function verdict(checks: PreregChecks): Verdict {
  if (!checks.hashMatches) return { response: 0, reason: "hash_mismatch" };
  if (!checks.anchorOnChain) return { response: 0, reason: "anchor_mismatch" };
  if (!checks.linked) return { response: 0, reason: "not_linked" };
  return { response: 100, reason: "ok" };
}

const DEFINITION =
  "Zolva answers 100 when all three hold: the pre-registration's settings text still hashes (SHA-256) to its rulesHash; " +
  "Zolva's notary transaction (from the notary wallet to itself, input zolva:zr1: then rulesHash) succeeded on Robinhood Chain; " +
  "and the agent's owner, its agentWallet or the address that sent the request is the Zolva account that made the pre-registration. " +
  "Otherwise 0, with the first check that failed. It says which rules were recorded and when, not that the agent traded by them.";

/**
 * The response document: its exact text is served at responseUri and its keccak256 is the responseHash
 * written on chain, so the text must not change after it is sent.
 */
export function responseDocument(input: {
  requestHash: string;
  requestUri: string;
  agentId: string;
  preregistrationId: string;
  rulesHash: string;
  anchorTx: string;
  checks: PreregChecks;
  verdict: Verdict;
  checkedAt: string;
  site: string;
}): string {
  return JSON.stringify({
    claim: input.requestUri,
    tag: PREREG_CLAIM,
    requestHash: input.requestHash,
    agentId: input.agentId,
    agentRegistry: `eip155:4663:${IDENTITY_REGISTRY_ADDRESS}`,
    response: input.verdict.response,
    reason: input.verdict.reason,
    checks: input.checks,
    preregistration: `${input.site}/api/public/v1/preregistrations/${input.preregistrationId}`,
    rulesHash: input.rulesHash,
    anchorTx: input.anchorTx,
    checkedAt: input.checkedAt,
    definition: DEFINITION,
  });
}

/** Where the response document is served. */
export function responseUri(site: string, requestHash: string): string {
  return `${site}/api/public/v1/validations/${requestHash.toLowerCase()}`;
}
