import { describe, expect, it } from "vitest";
import { decodeFunctionData, encodeFunctionData } from "viem";

import {
  PREREG_CLAIM,
  keccakText,
  parseClaim,
  preregClaim,
  requestHashOf,
  responseDocument,
  responseUri,
  validationRegistryAbi,
  verdict,
} from "./erc8004-validation";

const ID = "10bdf3c7-c48d-4972-bb83-ae2f7532c2a3";
const CLAIM = `zolva-prereg:1:${ID}`;
const pass = { hashMatches: true, anchorOnChain: true, linked: true };

describe("parseClaim", () => {
  it("reads a claim whose requestHash is the keccak256 of its text", () => {
    expect(preregClaim(ID.toUpperCase())).toBe(CLAIM);
    expect(parseClaim(CLAIM, requestHashOf(CLAIM))).toEqual({ preregistrationId: ID });
    expect(parseClaim(CLAIM, requestHashOf(CLAIM).toUpperCase().replace("0X", "0x"))).toEqual({ preregistrationId: ID });
  });

  it("ignores another hash, another format or extra text", () => {
    expect(parseClaim(CLAIM, requestHashOf(`${CLAIM} `))).toBeNull();
    expect(parseClaim(`zolva-prereg:2:${ID}`, requestHashOf(`zolva-prereg:2:${ID}`))).toBeNull();
    expect(parseClaim(`${CLAIM}x`, requestHashOf(`${CLAIM}x`))).toBeNull();
    expect(parseClaim(`hey-ship-claim:1:${ID}`, requestHashOf(`hey-ship-claim:1:${ID}`))).toBeNull();
    expect(parseClaim(CLAIM.toUpperCase(), requestHashOf(CLAIM.toUpperCase()))).toBeNull();
  });
});

describe("verdict", () => {
  it("answers 100 only when every check passes, else 0 with the first failure", () => {
    expect(verdict(pass)).toEqual({ response: 100, reason: "ok" });
    expect(verdict({ ...pass, hashMatches: false, linked: false })).toEqual({ response: 0, reason: "hash_mismatch" });
    expect(verdict({ ...pass, anchorOnChain: false })).toEqual({ response: 0, reason: "anchor_mismatch" });
    expect(verdict({ ...pass, linked: false })).toEqual({ response: 0, reason: "not_linked" });
  });
});

describe("responseDocument", () => {
  const input = {
    requestHash: requestHashOf(CLAIM),
    requestUri: CLAIM,
    agentId: "25650",
    preregistrationId: ID,
    rulesHash: "eca50df4e624c1d275d0a0a48a86c467edb3bc4a42a2826de26a9775250965af",
    anchorTx: "0x2923c17ca2372d3f59f11dd9746a5736b618ed588475764d653f8005f7ba1b51",
    checks: pass,
    verdict: verdict(pass),
    checkedAt: "2026-12-10T08:00:00.000Z",
    site: "https://zolvaagent.app",
  };

  it("survives the public route's parse and re-serialize byte for byte, so its hash still matches", () => {
    const text = responseDocument(input);
    expect(JSON.stringify(JSON.parse(text))).toBe(text);
    expect(keccakText(JSON.stringify(JSON.parse(text)))).toBe(keccakText(text));
  });

  it("names the claim, the verdict and where to check", () => {
    const doc = JSON.parse(responseDocument(input));
    expect(doc).toMatchObject({ claim: CLAIM, tag: PREREG_CLAIM, response: 100, reason: "ok", agentId: "25650" });
    expect(doc.preregistration).toBe(`https://zolvaagent.app/api/public/v1/preregistrations/${ID}`);
    expect(doc.agentRegistry).toBe("eip155:4663:0x8004a169fb4a3325136eb29fa0ceb6d2e539a432");
    expect(doc.definition).toContain("not that the agent traded by them");
  });
});

describe("validationResponse calldata", () => {
  it("encodes the answer the registry expects", () => {
    const hash = requestHashOf(CLAIM);
    const uri = responseUri("https://zolvaagent.app", hash.toUpperCase().replace("0X", "0x"));
    expect(uri).toBe(`https://zolvaagent.app/api/public/v1/validations/${hash}`);
    const data = encodeFunctionData({ abi: validationRegistryAbi, functionName: "validationResponse", args: [hash, 100, uri, keccakText("{}"), PREREG_CLAIM] });
    // validationResponse(bytes32,uint8,string,bytes32,string)
    expect(data.slice(0, 10)).toBe(keccakText("validationResponse(bytes32,uint8,string,bytes32,string)").slice(0, 10));
    const decoded = decodeFunctionData({ abi: validationRegistryAbi, data });
    expect(decoded.args).toEqual([hash, 100, uri, keccakText("{}"), PREREG_CLAIM]);
  });
});
