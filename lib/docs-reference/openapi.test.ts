import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { ME_ROUTES } from "../public-api/me-routes";
import { openApiSpec, PUBLIC_READS } from "./openapi";

/** Every route folder under app/api/public/v1 except /me, as an OpenAPI path ([id] -> {id}). */
function routePaths(dir: string, prefix = ""): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (!statSync(full).isDirectory()) {
      if (entry === "route.ts" && prefix) found.push(prefix);
      continue;
    }
    if (entry === "me") continue;
    found.push(...routePaths(full, `${prefix}/${entry.replace(/^\[(.+)\]$/, "{$1}")}`));
  }
  return found;
}

describe("openApiSpec", () => {
  const spec = openApiSpec() as { openapi: string; paths: Record<string, Record<string, { operationId?: string; requestBody?: { content: { "application/json": { schema: { properties?: Record<string, unknown> } } } } }>> };

  it("lists every public route folder", () => {
    const listed = PUBLIC_READS.map((read) => read.path).sort();
    expect(routePaths(join(process.cwd(), "app/api/public/v1")).sort()).toEqual(listed);
  });

  it("has one operation per keyed action, with its input as the body", () => {
    for (const route of ME_ROUTES) {
      const path = `/me/${route.path.map((part) => (part === ":id" ? "{id}" : part)).join("/")}`;
      const operation = spec.paths[path]?.[route.method.toLowerCase()];
      expect(operation?.operationId).toBe(route.action);
    }
    const prereg = spec.paths["/me/preregistrations"].post;
    expect(Object.keys(prereg.requestBody!.content["application/json"].schema.properties ?? {})).toEqual(expect.arrayContaining(["label", "rules", "markets", "confirm"]));
    // agentId is in the path, not the body.
    expect(spec.paths["/me/agents/{id}/publish"].post.requestBody?.content["application/json"].schema.properties).not.toHaveProperty("agentId");
  });

  it("is OpenAPI 3.1", () => {
    expect(spec.openapi).toBe("3.1.0");
  });
});
