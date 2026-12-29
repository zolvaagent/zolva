import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const trenches = vi.hoisted(() => ({ open: true }));
vi.mock("../trench/open.ts", () => ({
  get TRENCHES_OPEN() {
    return trenches.open;
  },
}));

import { realMoneyNextStep } from "./next-step";

const OWNER = "0x00000000000000000000000000000000000000aa";

/** Answers each table with fixed data and records which tables were read. */
function fakeDb(tables: Record<string, unknown>) {
  const read: string[] = [];
  const from = (table: string) => {
    read.push(table);
    const answer = { data: tables[table] ?? null, error: null };
    const query: Record<string, unknown> = { maybeSingle: async () => answer, limit: async () => answer };
    for (const method of ["select", "eq", "is"]) query[method] = () => query;
    return query;
  };
  return { db: { from } as unknown as SupabaseClient, read };
}

describe("realMoneyNextStep", () => {
  it("reads nothing more for a wallet that never turned real money on", async () => {
    const { db, read } = fakeDb({});
    expect(await realMoneyNextStep(db, OWNER)).toBeNull();
    expect(read).toEqual(["live_applications"]);
  });

  it("sends a spot wallet to the Studio, unless real money is paused", async () => {
    expect(await realMoneyNextStep(fakeDb({ live_applications: { venue: "spot" }, live_settings: { enabled: true } }).db, OWNER)).toBe("/studio?mode=live");
    expect(await realMoneyNextStep(fakeDb({ live_applications: { venue: "spot" }, live_settings: { enabled: false } }).db, OWNER)).toBeNull();
  });

  it("sends a trench wallet to a new trench agent, until they have one or while it is closed", async () => {
    const live_applications = { venue: "trench" };
    const open = { new_agents_open: true, test_owners: [] };
    expect(await realMoneyNextStep(fakeDb({ live_applications, trench_settings: open, trench_agents: [] }).db, OWNER)).toBe("/trenches/new");
    expect(await realMoneyNextStep(fakeDb({ live_applications, trench_settings: open, trench_agents: [{ id: "1" }] }).db, OWNER)).toBeNull();
    expect(await realMoneyNextStep(fakeDb({ live_applications, trench_settings: { ...open, new_agents_open: false }, trench_agents: [] }).db, OWNER)).toBeNull();
  });

  it("never links a trench wallet to the hidden pages", async () => {
    trenches.open = false;
    const { db, read } = fakeDb({ live_applications: { venue: "trench" } });
    expect(await realMoneyNextStep(db, OWNER)).toBeNull();
    expect(read).toEqual(["live_applications"]);
    trenches.open = true;
  });
});
