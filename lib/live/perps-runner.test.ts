import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Rules } from "../engine/rules";

vi.mock("server-only", () => ({}));
// Five hours of SOL-PERP closes (the rule needs 3 hours of look-back); the newest is above its 2 hour average, so a "price above sma" rule buys.
vi.mock("../data/market.ts", () => ({
  RUNNER_MARKET_HOURS: 5,
  getMarket: async () => ({
    startTs: 998 * 3600,
    hours: 5,
    tokens: [{ address: "lighter:3", symbol: "SOL-PERP", closes: [100, 100, 100, 100, 110], funding: [0, 0, 0, 0, 0], venue: "lighter" }],
  }),
}));

const { runLighterAgents } = await import("./perps-runner");

const BUY_ABOVE_AVERAGE: Rules = {
  entry: { join: "all", conditions: [{ left: { kind: "price" }, op: "above", right: { kind: "sma", hours: 2 } }] },
  exit: { join: "any", conditions: [{ left: { kind: "price" }, op: "below", right: { kind: "sma", hours: 2 } }] },
  takeProfitPct: null,
  maxHoldHours: null,
};
const AGENT = {
  id: "agent-1",
  owner: "0xlab",
  strategy: "custom",
  params: { venue: "perps", rules: BUY_ABOVE_AVERAGE, max_position_pct: 50, stop_loss_pct: 15, start_prices: { "lighter:3": 100 } },
  token_addresses: ["lighter:3"],
  start_capital: 50,
  cash: 50,
  last_run_ts: new Date(1_001 * 3600 * 1000).toISOString(),
  lighter_account_index: 77,
};

type Call = { table?: string; op: string; payload?: unknown; filters: string[]; rpc?: string; args?: unknown };

/** A tiny stand-in for the Supabase client: answers by table and records every write. */
function fakeDb(options: { enabled?: boolean; positions?: unknown[]; hourClaimed?: boolean; fillError?: string; snapshotFails?: "error" | "throw" } = {}) {
  const calls: Call[] = [];
  const answer = (call: Call): { data: unknown; error: { message: string } | null } => {
    if (call.table === "agent_runs" && call.op === "update" && options.snapshotFails === "error") return { data: null, error: { message: "column start_state does not exist" } };
    if (call.table === "live_settings") return { data: { enabled: options.enabled ?? true, daily_volume_usd: 300, max_slippage_bps: 50 }, error: null };
    if (call.table === "agents" && call.op === "select") return { data: [AGENT], error: null };
    if (call.table === "tokens") return { data: [{ address: "lighter:3", symbol: "SOL-PERP", lighter_market_id: 3 }], error: null };
    if (call.table === "positions") return { data: options.positions ?? [], error: null };
    if (call.table === "executions" && call.op === "upsert") return { data: [{ id: "exec-1" }], error: null };
    return { data: [], error: null };
  };
  const query = (table: string) => {
    const call: Call = { table, op: "select", filters: [] };
    const builder = {
      select: () => builder,
      eq: (column: string, value: unknown) => (call.filters.push(`${column}=${value}`), builder),
      not: (column: string) => (call.filters.push(`${column} not null`), builder),
      in: () => builder,
      gte: () => builder,
      order: () => builder,
      limit: () => builder,
      single: () => (calls.push(call), Promise.resolve(answer(call))),
      upsert: (payload: unknown) => ((call.op = "upsert"), (call.payload = payload), builder),
      update: (payload: unknown) => ((call.op = "update"), (call.payload = payload), builder),
      then: (resolve: (value: unknown) => void, reject: (reason: unknown) => void) => {
        calls.push(call);
        if (call.table === "agent_runs" && call.op === "update" && options.snapshotFails === "throw") return reject(new Error("network down"));
        return resolve(answer(call));
      },
    };
    return builder;
  };
  const db = {
    from: query,
    rpc: (name: string, args: unknown) => {
      calls.push({ op: "rpc", rpc: name, args, filters: [] });
      // apply_agent_hour answers false when another tick already owns the hour.
      if (name === "apply_lighter_fill" && options.fillError) return Promise.resolve({ data: null, error: { message: options.fillError } });
      return Promise.resolve({ data: name === "apply_agent_hour" ? !options.hourClaimed : true, error: null });
    },
  };
  return { db: db as never, calls };
}

/**
 * zolva-lighter, faked: a flat account until an order fills, then the filled position. With wait: false
 * it answers "sent" like the real one; `fills: false` is an order Lighter accepts but never fills, and
 * `orderFails` is a run that dies while sending.
 */
function fakeLighter(position: { size: number; avgEntryPrice: number } | null = null, options: { fills?: boolean; orderFails?: boolean } = {}) {
  const requests: { path: string; body?: Record<string, unknown> }[] = [];
  let current = position;
  const binding = {
    async fetch(input: Request | string, init?: RequestInit) {
      const url = new URL(String(input));
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({ path: url.pathname, body });
      if (url.pathname === "/account") {
        return Response.json({ index: 77, collateral: 50, available: 50, totalValue: 50, positions: current ? [{ marketId: 3, symbol: "SOL", size: current.size, avgEntryPrice: current.avgEntryPrice, unrealizedPnl: 0, marginMode: 1 }] : [] });
      }
      if (url.pathname === "/order") {
        if (options.orderFails) throw new Error("the invocation ended");
        if (options.fills !== false) current = { size: (body!.side === "buy" ? 1 : -1) * Number(body!.base), avgEntryPrice: 110 };
        const txHash = "ABCDEF0123456789abcdef0123456789abcdef01";
        if (body!.wait === false) return Response.json({ status: "sent", plannedBase: body!.base, txHash });
        return Response.json({ status: "filled", filledBase: body!.base, plannedBase: body!.base, txHash });
      }
      return Response.json({ error: "not found" }, { status: 404 });
    },
  };
  return { binding, requests };
}

/** No real waiting in tests: count the settle waits instead. Lighter's trade list is empty unless given. */
const noSleep = (readTrades: (accountIndex: number) => Promise<unknown> = async () => ({ trades: [] })) => {
  const waits: number[] = [];
  return { waits, options: { sleep: async (ms: number) => void waits.push(ms), readTrades } };
};
const TX = "abcdef0123456789abcdef0123456789abcdef01";

describe("perps live runner (Lighter)", () => {
  beforeEach(() => vi.useRealTimers());

  it("does nothing while live trading is off or zolva-lighter is not bound", async () => {
    const { binding, requests } = fakeLighter();
    expect(await runLighterAgents(fakeDb({ enabled: false }).db, binding, "t")).toMatchObject({ enabled: false, note: "live trading is switched off" });
    expect(await runLighterAgents(fakeDb().db, null, "t")).toMatchObject({ enabled: false, note: expect.stringMatching(/not bound/) });
    expect(await runLighterAgents(fakeDb().db, binding, null)).toMatchObject({ enabled: false });
    expect(requests).toEqual([]);
  });

  it("syncs from Lighter, decides, sends the order without waiting, settles the fill from one read and syncs again", async () => {
    const { db, calls } = fakeDb();
    const { binding, requests } = fakeLighter();
    const { waits, options } = noSleep();
    const alerts: unknown[] = [];
    const result = await runLighterAgents(db, binding, "t", { ...options, onAlert: (alert) => alerts.push(alert) });
    expect(result).toMatchObject({ enabled: true, agents: 1, failed: [], paused: [], durationMs: expect.any(Number) });
    expect(result.orders).toEqual([{ agentId: "agent-1", token: "SOL-PERP", side: "buy", status: "filled", detail: expect.any(String) }]);
    // The recorded fill, at Lighter's fill price, is reported once for Telegram.
    expect(alerts).toEqual([{ agentId: "agent-1", venue: "lighter", vetoes: [], trades: [expect.objectContaining({ symbol: "SOL-PERP", side: "buy", price: 110, reasoning: expect.any(String) })] }]);

    // Lighter first, the order, then Lighter again (once: the fill is there on the first look).
    expect(requests.map((r) => r.path)).toEqual(["/account", "/order", "/account"]);
    expect(waits).toEqual([1500]);
    const order = requests[1].body!;
    expect(order).toMatchObject({ accountIndex: 77, marketId: 3, side: "buy", reduceOnly: false, maxSlippageBps: 50, wait: false });
    // Recorded as submitted (with Lighter's tx) before the fill is settled.
    const submitted = calls.find((c) => c.table === "executions" && c.op === "update")!.payload as Record<string, unknown>;
    expect(submitted).toMatchObject({ status: "submitted", lighter_tx_hash: "abcdef0123456789abcdef0123456789abcdef01" });
    // 50% of $50 at $110, less the 0.05% perps cost: about 0.227 SOL.
    expect(Number(order.base)).toBeCloseTo((25 * (1 - 0.0005)) / 110, 6);

    const rpcs = calls.filter((c) => c.op === "rpc").map((c) => c.rpc);
    expect(rpcs).toEqual(["sync_lighter_agent", "apply_agent_hour", "apply_lighter_fill", "sync_lighter_agent"]);
    const fill = calls.find((c) => c.rpc === "apply_lighter_fill")!.args as Record<string, unknown>;
    expect(fill).toMatchObject({ p_execution_id: "exec-1", p_side: "buy", p_price: 110, p_lighter_tx_hash: "abcdef0123456789abcdef0123456789abcdef01" });
    const execution = calls.find((c) => c.table === "executions" && c.op === "upsert")!.payload as Record<string, unknown>;
    expect(execution).toMatchObject({ venue: "lighter", side: "buy", reduce_only: false, decided_ts: new Date(1_002 * 3600 * 1000).toISOString() });
    // The hour's value is Lighter's own account value.
    expect((calls.find((c) => c.rpc === "apply_agent_hour")!.args as Record<string, unknown>).p_equity).toBe(50);
  });

  it("records the fill at Lighter's size-weighted average trade price for the order's transaction", async () => {
    const { db, calls } = fakeDb();
    const { binding } = fakeLighter();
    const asked: number[] = [];
    const trades = { trades: [
      { tx_hash: TX.toUpperCase(), size: "0.1", price: "111" },
      { tx_hash: TX, size: "0.3", price: "113" },
      { tx_hash: "someone-else", size: "5", price: "1" },
    ] };
    await runLighterAgents(db, binding, "t", noSleep(async (index) => (asked.push(index), trades)).options);
    expect(asked).toEqual([77]);
    const fill = calls.find((c) => c.rpc === "apply_lighter_fill")!.args as Record<string, unknown>;
    expect(fill.p_price).toBeCloseTo((0.1 * 111 + 0.3 * 113) / 0.4, 9);
  });

  it("falls back to the decision price when Lighter's trade list cannot be read", async () => {
    const { db, calls } = fakeDb();
    const { binding } = fakeLighter();
    const result = await runLighterAgents(db, binding, "t", noSleep(async () => { throw new Error("Lighter trades 503"); }).options);
    expect(result.failed).toEqual([]);
    expect((calls.find((c) => c.rpc === "apply_lighter_fill")!.args as Record<string, unknown>).p_price).toBe(110);
  });

  it("leaves an accepted order that never fills as submitted, records no fill, and stops looking after 4 reads", async () => {
    const { db, calls } = fakeDb();
    const { binding, requests } = fakeLighter(null, { fills: false });
    const { waits, options } = noSleep();
    const alerts: unknown[] = [];
    const result = await runLighterAgents(db, binding, "t", { ...options, onAlert: (alert) => alerts.push(alert) });
    expect(result.orders).toEqual([{ agentId: "agent-1", token: "SOL-PERP", side: "buy", status: "unconfirmed", detail: "accepted, fill not seen yet" }]);
    // No fill seen: nothing is reported to Telegram.
    expect(alerts).toEqual([]);
    expect(requests.map((r) => r.path)).toEqual(["/account", "/order", "/account", "/account", "/account", "/account"]);
    expect(waits).toEqual([1500, 1500, 1500, 1500]);
    expect(calls.filter((c) => c.op === "rpc").map((c) => c.rpc)).toEqual(["sync_lighter_agent", "apply_agent_hour", "sync_lighter_agent"]);
    // Only one order ever went out.
    expect(requests.filter((r) => r.path === "/order")).toHaveLength(1);
  });

  it("still syncs from Lighter when recording a fill fails, and reports it", async () => {
    const { db, calls } = fakeDb({ fillError: 'violates check constraint "executions_confirmed_has_fill"' });
    const { binding } = fakeLighter();
    const result = await runLighterAgents(db, binding, "t", noSleep().options);
    expect(result.failed).toEqual([{ agentId: "agent-1", error: expect.stringMatching(/executions_confirmed_has_fill/) }]);
    expect(result.orders[0]).toMatchObject({ status: "filled", detail: expect.stringMatching(/not recorded/) });
    expect(calls.filter((c) => c.op === "rpc").map((c) => c.rpc)).toEqual(["sync_lighter_agent", "apply_agent_hour", "apply_lighter_fill", "sync_lighter_agent"]);
  });

  it("never sends an hour's orders twice: a run that dies while sending leaves the order pending, and the next tick finds the hour claimed", async () => {
    const first = fakeDb();
    const dying = fakeLighter(null, { orderFails: true });
    const result = await runLighterAgents(first.db, dying.binding, "t", noSleep().options);
    expect(result.failed).toEqual([{ agentId: "agent-1", error: expect.stringMatching(/invocation ended/) }]);
    // The order was recorded as pending before it was sent, and nothing marked it otherwise.
    expect(first.calls.some((c) => c.table === "executions" && c.op === "upsert" && (c.payload as { status: string }).status === "pending")).toBe(true);
    expect(first.calls.some((c) => c.table === "executions" && c.op === "update")).toBe(false);

    const second = fakeDb({ hourClaimed: true });
    const retry = fakeLighter();
    expect((await runLighterAgents(second.db, retry.binding, "t", noSleep().options)).orders).toEqual([]);
    expect(retry.requests.map((r) => r.path)).toEqual(["/account"]);
  });

  it("pauses the agent instead of trading when Lighter shows a position Zolva did not record", async () => {
    const { db, calls } = fakeDb({ positions: [] });
    const { binding, requests } = fakeLighter({ size: -0.5, avgEntryPrice: 105 });
    const result = await runLighterAgents(db, binding, "t");
    expect(result.paused).toEqual([{ agentId: "agent-1", reason: expect.stringMatching(/SOL-PERP Zolva 0 vs Lighter -0.5/) }]);
    expect(requests.map((r) => r.path)).toEqual(["/account"]);
    expect(calls.some((c) => c.table === "agents" && c.op === "update" && (c.payload as { status: string }).status === "paused")).toBe(true);
    // Zolva's record still follows Lighter, so the owner sees the real state.
    expect(calls.filter((c) => c.op === "rpc").map((c) => c.rpc)).toEqual(["sync_lighter_agent"]);
  });

  it("skips an hour it already ran", async () => {
    const { db } = fakeDb();
    const { binding, requests } = fakeLighter();
    AGENT.last_run_ts = new Date(1_002 * 3600 * 1000).toISOString();
    try {
      expect((await runLighterAgents(db, binding, "t")).orders).toEqual([]);
      expect(requests).toEqual([]);
    } finally {
      AGENT.last_run_ts = new Date(1_001 * 3600 * 1000).toISOString();
    }
  });
});

describe("perps live runner: the hour's start state for the replay check", () => {
  it("saves the state the hour was decided from on that hour's run, after claiming the hour and before the orders", async () => {
    const { db, calls } = fakeDb();
    const { binding } = fakeLighter();
    await runLighterAgents(db, binding, "t", noSleep().options);
    const index = calls.findIndex((c) => c.table === "agent_runs" && c.op === "update");
    expect(index).toBeGreaterThan(calls.findIndex((c) => c.rpc === "apply_agent_hour"));
    expect(index).toBeLessThan(calls.findIndex((c) => c.table === "executions" && c.op === "upsert"));
    const snapshot = calls[index];
    expect(snapshot.filters).toEqual(["agent_id=agent-1", `ts=${new Date(1_002 * 3600 * 1000).toISOString()}`]);
    expect(snapshot.payload).toEqual({ start_state: { cash: 50, positions: [] } });
  });

  it("still sends the hour's orders, and reports no failure, when saving the start state fails or throws", async () => {
    for (const snapshotFails of ["error", "throw"] as const) {
      const { db } = fakeDb({ snapshotFails });
      const { binding, requests } = fakeLighter();
      const result = await runLighterAgents(db, binding, "t", noSleep().options);
      expect(result.failed).toEqual([]);
      expect(result.orders).toEqual([{ agentId: "agent-1", token: "SOL-PERP", side: "buy", status: "filled", detail: expect.any(String) }]);
      expect(requests.filter((r) => r.path === "/order")).toHaveLength(1);
    }
  });
});
