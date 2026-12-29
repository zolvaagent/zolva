/**
 * The OpenAPI 3.1 description of Zolva's Public API (served at /api/public/v1/openapi.json, linked from
 * /docs/integrate). Built from the code that runs the API: the keyed paths come from ME_ROUTES and each
 * action's zod input, so the spec cannot drift from the server. openapi.test.ts checks that every route
 * folder under app/api/public/v1 is listed. Pure: no server imports.
 */
import { z } from "zod";

import { ACTIONS } from "../public-api/actions";
import { ME_ROUTES } from "../public-api/me-routes";
import { API_BASE, SITE } from "./api";

type PublicRead = { path: string; summary: string; params?: { name: string; description: string }[] };

/** Keyless reads (REST). Each matches a route.ts under app/api/public/v1 (checked in openapi.test.ts). */
export const PUBLIC_READS: PublicRead[] = [
  { path: "/agents", summary: "Every published paper agent, best return first." },
  { path: "/agents/{id}", summary: "One published agent: settings, fingerprint, hourly value vs holding (7 days), positions, trades, last 24 hours of decisions." },
  { path: "/agents/{id}/compact", summary: "The same agent cut short, for clients that read only the start of an answer." },
  { path: "/agents/{id}/verify", summary: "Replays the agent with the open source engine over every hour it ran and compares each trade and value with the record." },
  { path: "/agents/{id}/record", summary: "Everything the replay reads, to replay it on your own computer (npm run verify:local)." },
  { path: "/agents/{id}/chain", summary: "Where each close in the agent's record came from on Robinhood Chain (pool and block per hour)." },
  { path: "/agents/by-wallet/{address}", summary: "{ zolva: true } when the wallet belongs to a Zolva agent." },
  { path: "/activity", summary: "Trades by published paper agents over the last 48 hours, newest first." },
  { path: "/consensus", summary: "Per market: how many Tested published agents are long, short or in cash, and what they did in the newest hour." },
  { path: "/markets", summary: "Every market Zolva prices, with the latest hourly close and its token address." },
  { path: "/markets/{symbol}", summary: "One market with up to 30 days of hourly closes and the published agents trading it." },
  { path: "/markets/{symbol}/view", summary: "One market and what the active published paper agents trading it do: each one's position and newest decision with its reason, plus counts. {symbol} may also be the token address (0x...), the safe way to name a spot market." },
  { path: "/signals/vol-trend", summary: "What the Vol Trend rule says now on the Lighter perps of the Vol Trend Portfolio 2x agent (beta)." },
  { path: "/badge/verify", summary: "shields.io endpoint JSON: how many public agents match their replay." },
  { path: "/preregistrations/{id}", summary: "One pre-registered set of rules: settings, the text hashed, the hash, when it was recorded and its Robinhood Chain transaction." },
  { path: "/validations/{requestHash}", summary: "Zolva's answer to an ERC-8004 validation request: the exact document whose keccak256 is the responseHash on chain (beta)." },
  { path: "/openapi.json", summary: "This document." },
];

const PATH_PARAMS: Record<string, string> = {
  id: "Agent or pre-registration id (UUID)",
  symbol: "Market symbol, such as NVDA, ETH or BTC-PERP",
  address: "Wallet address (0x...)",
  requestHash: "ERC-8004 request hash (0x plus 64 hex characters)",
};

const pathParams = (path: string) =>
  [...path.matchAll(/\{(\w+)\}/g)].map(([, name]) => ({ name, in: "path", required: true, description: PATH_PARAMS[name] ?? name, schema: { type: "string" } }));

const errorResponse = { description: "Error: { error: { code, message } }. Codes are listed on /docs/public-api#errors." };

export function openApiSpec(): Record<string, unknown> {
  const paths: Record<string, Record<string, unknown>> = {};

  for (const read of PUBLIC_READS) {
    paths[read.path] = {
      get: {
        summary: read.summary,
        tags: ["Public reads"],
        security: [{}, { apiKey: [] }],
        parameters: pathParams(read.path),
        responses: { "200": { description: "JSON body", content: { "application/json": { schema: { type: "object" } } } }, "404": errorResponse, "429": errorResponse },
      },
    };
  }

  for (const route of ME_ROUTES) {
    const spec = ACTIONS[route.action];
    const path = `/me/${route.path.map((part) => (part === ":id" ? "{id}" : part)).join("/")}`;
    const fromPath = route.path.includes(":id");
    // agentId travels in the path for /me/agents/{id}/...; the body schema leaves it out.
    const input = Object.fromEntries(Object.entries(spec.input as z.ZodRawShape).filter(([name]) => !(fromPath && name === "agentId")));
    const body = z.toJSONSchema(z.object(input).strict(), { io: "input", unrepresentable: "any" }) as Record<string, unknown>;
    delete body.$schema;
    const operation: Record<string, unknown> = {
      operationId: route.action,
      summary: spec.title,
      description: `${spec.description}\n\nScopes: ${spec.scopes.join(", ")}. Same action as the MCP tool ${route.action}.`,
      tags: ["With an API key"],
      security: [{ apiKey: [] }],
      parameters: pathParams(path),
      responses: { "200": { description: "JSON body" }, "400": errorResponse, "401": errorResponse, "403": errorResponse, "404": errorResponse, "429": errorResponse },
    };
    if (route.method !== "GET") operation.requestBody = { required: Object.keys(input).length > 0, content: { "application/json": { schema: body } } };
    paths[path] = { ...(paths[path] ?? {}), [route.method.toLowerCase()]: operation };
  }

  return {
    openapi: "3.1.0",
    info: {
      title: "Zolva Public API",
      version: "1",
      description:
        "Read Zolva's published trading agents, markets and proofs with no key; with an API key, backtest, manage your own paper agents and pre-register rules. Every agent here trades virtual money unless it says live. Results are hypothetical and not investment advice.",
      contact: { url: `${SITE}/docs/integrate` },
    },
    externalDocs: { url: `${SITE}/docs/public-api` },
    servers: [{ url: API_BASE }],
    components: {
      securitySchemes: { apiKey: { type: "http", scheme: "bearer", description: "A Zolva API key (zk_...), made in Settings. Optional on reads, required under /me." } },
    },
    paths,
  };
}
