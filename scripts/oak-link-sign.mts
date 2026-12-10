/**
 * Signs Oak Agent Kit's EIP-712 identity request for Zolva's ERC-8004 #25650, with the wallet that
 * owns #25650: the swap-fee wallet (SWAP_FEE_WALLET_KEY in .dev.vars, never printed). Owner only,
 * run by hand while `oak setup link 25650` waits for the signature in another terminal:
 *
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/oak-link-sign.mts
 *
 * Paste the one-line JSON that Oak printed, press Enter, and copy the printed signature into Oak's
 * hidden prompt. The request expires 5 minutes after Oak prints it.
 *
 * It signs only an Oak identity request for #25650 on the Robinhood Chain IdentityRegistry, bound
 * to Oak's local wallet below, and refuses anything else. Signing sends no transaction and moves no
 * funds. Background: docs/outreach-oak.md.
 */
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";

import { getAddress, type Hex, type TypedDataDefinition } from "viem";
import { privateKeyToAccount } from "viem/accounts";

import { ERC8004_AGENT_ID, IDENTITY_REGISTRY, ROBINHOOD_CHAIN_ID } from "../lib/erc8004.ts";

// Oak's local wallet on the owner's machine (created by Oak in ~/.oak on 2026-11-13).
const OAK_AGENT_WALLET = "0x6209EFCE5815A26aEd3a1982CCC9274B9eA4158a";

const text = readFileSync(new URL("../.dev.vars", import.meta.url), "utf8");
const key = text.match(/^SWAP_FEE_WALLET_KEY=(0x[0-9a-f]{64})\s*$/m)?.[1] as Hex | undefined;
if (!key) throw new Error("SWAP_FEE_WALLET_KEY must be set in .dev.vars");
const account = privateKeyToAccount(key);

const prompt = createInterface({ input: process.stdin, output: process.stdout });
const pasted = (await prompt.question("Paste Oak's JSON request, then Enter:\n")).trim();
prompt.close();

const request = JSON.parse(pasted) as {
  domain: { name: string; version: string; chainId: number; verifyingContract: string };
  primaryType: string;
  types: Record<string, { name: string; type: string }[]>;
  message: Record<string, string>;
};
const { domain, message } = request;

// Oak 0.4.6 prints the request through its log sanitizer, which turns every URL into
// "[redacted URL]", including the audience it signs over. On mainnet the audience is Oak's server
// origin (OAK_SERVER_URL default in Oak's code); put it back so the signature matches what Oak checks.
const OAK_SERVER_ORIGIN = "https://api.oakagentkit.org";
if (ERC8004_AGENT_ID === null) throw new Error("ERC8004_AGENT_ID is not set in lib/erc8004.ts");
message.audience = message.audience.split("[redacted URL]").join(OAK_SERVER_ORIGIN);

// Refuse anything that is not exactly the identity request we expect.
const checks: [string, boolean][] = [
  ["domain name is Oak Identity Link", domain.name === "Oak Identity Link"],
  ["primaryType is OakIdentityLink", request.primaryType === "OakIdentityLink"],
  ["chain is Robinhood Chain", Number(domain.chainId) === ROBINHOOD_CHAIN_ID && Number(message.chainId) === ROBINHOOD_CHAIN_ID],
  ["registry is the ERC-8004 IdentityRegistry", getAddress(domain.verifyingContract) === getAddress(IDENTITY_REGISTRY) && getAddress(message.registry) === getAddress(IDENTITY_REGISTRY)],
  [`agentId is #${ERC8004_AGENT_ID}`, BigInt(message.agentId) === BigInt(ERC8004_AGENT_ID)],
  ["agentWallet is Oak's local wallet", getAddress(message.agentWallet) === getAddress(OAK_AGENT_WALLET)],
  ["audience is Oak's server", message.audience === OAK_SERVER_ORIGIN || message.audience.startsWith(`["${OAK_SERVER_ORIGIN}",`)],
  ["request has not expired", Number(message.expiresAt) > Date.now() / 1000],
];
for (const [label, ok] of checks) console.log(`${ok ? "ok  " : "FAIL"} ${label}`);
if (checks.some(([, ok]) => !ok)) throw new Error("Refusing to sign: the request does not match.");

console.log(`Audience: ${message.audience}`);
console.log(`Signer (owner of #${ERC8004_AGENT_ID}): ${account.address}`);

// Oak prints uint fields as decimal strings; viem needs bigints for them.
const fields = request.types[request.primaryType];
const typedMessage = Object.fromEntries(
  fields.map(({ name, type }) => [name, type.startsWith("uint") ? BigInt(message[name]) : message[name]]),
);
const signature = await account.signTypedData({
  domain: { ...domain, chainId: Number(domain.chainId), verifyingContract: getAddress(domain.verifyingContract) },
  types: request.types,
  primaryType: request.primaryType,
  message: typedMessage,
} as unknown as TypedDataDefinition);
console.log(`\nSignature (paste into Oak):\n${signature}`);
