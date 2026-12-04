import { describe, expect, it } from "vitest";

import { handle, type Deps, type LighterEnv, type Signer } from "./handler";

const API = "https://lighter.test";
const ENV: LighterEnv = {
  LIGHTER_API: API,
  LIGHTER_CHAIN_ID: "300",
  LIGHTER_ENABLED: "true",
  INTERNAL_TOKEN: "t0ken",
  LIGHTER_KEYS: JSON.stringify({ "77": { apiKeyIndex: 4, privateKey: "ab".repeat(40) } }),
};
const SOL = { code: 200, order_book_details: [{ symbol: "SOL", market_id: 3, status: "active", min_base_amount: "0.050", min_quote_amount: "10.000000", size_decimals: 3, price_decimals: 3, last_trade_price: 71.009 }] };
const account = (size: number, sign = 1) => ({ code: 200, accounts: [{ index: 77, collateral: "50.000000", available_balance: "40.000000", positions: size ? [{ market_id: 3, symbol: "SOL", sign, position: String(size), avg_entry_price: "71.0", unrealized_pnl: "0", margin_mode: 1 }] : [] }] });

/** A fake Lighter: answers by path, records every call, and moves the position after an accepted order. */
function fakeLighter(options: { fillTo?: { size: number; sign: number }; sendCode?: number; afterChecks?: number } = {}) {
  const calls: { path: string; body?: string; userAgent?: string }[] = [];
  let sent = false;
  let checksAfterSend = 0;
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({ path: url.pathname + url.search, body: typeof init?.body === "string" ? init.body : undefined, userAgent: new Headers(init?.headers).get("user-agent") ?? undefined });
    const reply = (body: unknown) => Response.json(body);
    if (url.pathname === "/api/v1/orderBookDetails") return reply(SOL);
    if (url.pathname === "/api/v1/nextNonce") return reply({ code: 200, nonce: 12 });
    if (url.pathname === "/api/v1/sendTx") {
      sent = true;
      return reply({ code: options.sendCode ?? 200, message: options.sendCode ? "price protection" : undefined, tx_hash: "abc123" });
    }
    if (url.pathname === "/api/v1/account") {
      if (sent) checksAfterSend++;
      const filled = sent && options.fillTo && checksAfterSend > (options.afterChecks ?? 0);
      return reply(filled ? account(options.fillTo!.size, options.fillTo!.sign) : account(0));
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
  const signed: unknown[] = [];
  const signer: Signer = {
    async signOrder(_key, accountIndex, order) {
      signed.push({ accountIndex, ...order });
      return { txHash: "local", txInfo: JSON.stringify({ Nonce: order.nonce, Sig: "x" }) };
    },
    async signLeverage(_key, accountIndex, change) {
      signed.push({ accountIndex, ...change });
      return { txHash: "lev", txInfo: "{}" };
    },
  };
  const deps: Deps = { fetch: fetchImpl, signer, sleep: async () => {}, now: () => 1_794_722_181_770 };
  return { deps, calls, signed };
}

const post = (path: string, body: unknown, token = "t0ken") =>
  new Request(`https://zolva-lighter.internal${path}`, { method: "POST", headers: { "content-type": "application/json", "x-internal-token": token }, body: JSON.stringify(body) });

describe("zolva-lighter handler", () => {
  it("refuses calls without the internal token", async () => {
    const { deps } = fakeLighter();
    expect((await handle(post("/order", {}, "wrong"), ENV, deps)).status).toBe(401);
    expect((await handle(post("/order", {}), { ...ENV, INTERNAL_TOKEN: undefined }, deps)).status).toBe(401);
  });

  it("sends nothing while the kill switch is off", async () => {
    const { deps, calls } = fakeLighter();
    const response = await handle(post("/order", { accountIndex: 77, marketId: 3, side: "buy", usd: 20, reduceOnly: false, maxSlippageBps: 50 }), { ...ENV, LIGHTER_ENABLED: "false" }, deps);
    expect(response.status).toBe(503);
    expect(calls).toEqual([]);
  });

  it("refuses an account it has no key for", async () => {
    const { deps } = fakeLighter();
    expect((await handle(post("/order", { accountIndex: 5, marketId: 3, side: "buy", usd: 20, reduceOnly: false, maxSlippageBps: 50 }), ENV, deps)).status).toBe(403);
  });

  it("buys $20 of SOL: signs the scaled order with the fetched nonce, sends it and confirms the fill", async () => {
    const { deps, calls, signed } = fakeLighter({ fillTo: { size: 0.281, sign: 1 } });
    const response = await handle(post("/order", { accountIndex: 77, marketId: 3, side: "buy", usd: 20, reduceOnly: false, maxSlippageBps: 50 }), ENV, deps);
    const body = await response.json();
    expect(body).toMatchObject({ status: "filled", filledBase: 0.281, plannedBase: 0.281, txHash: "abc123" });
    // 20 / 71.009 = 0.28165 -> 281 at 3 decimals; worst price 71.009 x 1.005 = 71.364045, rounded up -> 71365.
    expect(signed).toEqual([{ accountIndex: 77, marketId: 3, clientOrderIndex: 1_794_722_181_770, baseAmount: 281, price: 71365, isAsk: false, reduceOnly: false, nonce: 12 }]);
    const send = calls.find((call) => call.path === "/api/v1/sendTx")!;
    expect(new URLSearchParams(send.body).get("tx_type")).toBe("14");
    expect(new URLSearchParams(send.body).get("price_protection")).toBe("true");
    // Lighter's testnet answers 403 without a User-Agent.
    expect(calls.every((call) => call.userAgent?.startsWith("zolva-lighter/"))).toBe(true);
  });

  it("opens a short with a sell and reports it from the signed position", async () => {
    const { deps, signed } = fakeLighter({ fillTo: { size: 0.281, sign: -1 } });
    const body = await (await handle(post("/order", { accountIndex: 77, marketId: 3, side: "sell", usd: 20, reduceOnly: false, maxSlippageBps: 50 }), ENV, deps)).json();
    expect(body).toMatchObject({ status: "filled", position: { size: -0.281 } });
    expect(signed[0]).toMatchObject({ isAsk: true, price: 70653 });
  });

  it("skips orders under Lighter's $10 minimum without signing anything", async () => {
    const { deps, signed, calls } = fakeLighter();
    const body = await (await handle(post("/order", { accountIndex: 77, marketId: 3, side: "buy", usd: 6, reduceOnly: false, maxSlippageBps: 50 }), ENV, deps)).json();
    expect(body).toMatchObject({ status: "skipped", detail: expect.stringMatching(/minimum/) });
    expect(signed).toEqual([]);
    expect(calls.some((call) => call.path === "/api/v1/sendTx")).toBe(false);
  });

  it("reports a rejected send, and an accepted order that never filled as unconfirmed (no blind retry)", async () => {
    const rejected = fakeLighter({ sendCode: 21100 });
    expect(await (await handle(post("/order", { accountIndex: 77, marketId: 3, side: "buy", usd: 20, reduceOnly: false, maxSlippageBps: 50 }), ENV, rejected.deps)).json()).toMatchObject({ status: "rejected", detail: "price protection" });
    const silent = fakeLighter();
    expect(await (await handle(post("/order", { accountIndex: 77, marketId: 3, side: "buy", usd: 20, reduceOnly: false, maxSlippageBps: 50 }), ENV, silent.deps)).json()).toMatchObject({ status: "unconfirmed", txHash: "abc123" });
    expect(silent.calls.filter((call) => call.path === "/api/v1/sendTx")).toHaveLength(1);
  });

  it("with wait: false, answers 'sent' once Lighter accepts the order, without reading the account or sleeping", async () => {
    const { deps, calls, signed } = fakeLighter({ fillTo: { size: 0.281, sign: -1 } });
    let slept = 0;
    const body = await (await handle(post("/order", { accountIndex: 77, marketId: 3, side: "sell", usd: 20, reduceOnly: false, maxSlippageBps: 50, wait: false }), ENV, { ...deps, sleep: async () => void slept++ })).json();
    expect(body).toMatchObject({ status: "sent", plannedBase: 0.281, txHash: "abc123" });
    expect(signed).toHaveLength(1);
    expect(slept).toBe(0);
    expect(calls.some((call) => call.path.startsWith("/api/v1/account"))).toBe(false);
    // A rejected send is still reported as rejected.
    const rejected = fakeLighter({ sendCode: 21100 });
    expect(await (await handle(post("/order", { accountIndex: 77, marketId: 3, side: "sell", usd: 20, reduceOnly: false, maxSlippageBps: 50, wait: false }), ENV, rejected.deps)).json()).toMatchObject({ status: "rejected" });
  });

  describe("through the lighter-relay function", () => {
    const RELAY = "https://relay.test/functions/v1/lighter-relay";
    const RELAY_ENV: LighterEnv = { ...ENV, LIGHTER_RELAY_URL: RELAY, LIGHTER_RELAY_TOKEN: "r3lay\n" };

    /** Wraps a fake Lighter with a fake relay: records what reaches the relay and passes it to Lighter's sendTx. */
    function withRelay(lighter: ReturnType<typeof fakeLighter>, refuse?: { status: number; error: string }) {
      const relayed: { headers: Headers; body: { tx_type: number; tx_info: string } }[] = [];
      const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input) !== RELAY) return lighter.deps.fetch(input, init);
        relayed.push({ headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)) });
        if (refuse) return Response.json({ error: refuse.error }, { status: refuse.status });
        const { tx_type, tx_info } = relayed.at(-1)!.body;
        const sent = await lighter.deps.fetch(`${API}/api/v1/sendTx`, { method: "POST", body: new URLSearchParams({ tx_type: String(tx_type), tx_info }).toString() });
        return Response.json({ status: sent.status, lighter: await sent.json(), region: "ap-northeast-1" });
      }) as typeof fetch;
      return { deps: { ...lighter.deps, fetch: fetchImpl }, relayed };
    }

    it("sends the signed order through the relay, with the token and the Tokyo region, and still confirms the fill", async () => {
      const lighter = fakeLighter({ fillTo: { size: 0.281, sign: -1 } });
      const { deps, relayed } = withRelay(lighter);
      const body = await (await handle(post("/order", { accountIndex: 77, marketId: 3, side: "sell", usd: 20, reduceOnly: false, maxSlippageBps: 50 }), RELAY_ENV, deps)).json();
      expect(body).toMatchObject({ status: "filled", filledBase: 0.281, txHash: "abc123" });
      expect(relayed).toHaveLength(1);
      expect(relayed[0].headers.get("x-relay-token")).toBe("r3lay");
      expect(relayed[0].headers.get("x-region")).toBe("ap-northeast-1");
      expect(relayed[0].body).toEqual({ tx_type: 14, tx_info: JSON.stringify({ Nonce: 12, Sig: "x" }) });
      // Only the relay's own forward reached sendTx; reads still go straight to Lighter.
      expect(lighter.calls.filter((call) => call.path === "/api/v1/sendTx")).toHaveLength(1);
      expect(lighter.calls.some((call) => call.path.startsWith("/api/v1/nextNonce"))).toBe(true);
    });

    it("passes on Lighter's rejection unchanged", async () => {
      const { deps } = withRelay(fakeLighter({ sendCode: 21100 }));
      expect(await (await handle(post("/order", { accountIndex: 77, marketId: 3, side: "buy", usd: 20, reduceOnly: false, maxSlippageBps: 50 }), RELAY_ENV, deps)).json()).toMatchObject({ status: "rejected", detail: "price protection" });
    });

    it("never falls back to a direct send when the relay refuses, or when its token is missing", async () => {
      const lighter = fakeLighter({ fillTo: { size: 0.281, sign: 1 } });
      const { deps } = withRelay(lighter, { status: 503, error: "relay ran in us-east-1, which is not an allowed region; nothing sent" });
      const refused = await (await handle(post("/order", { accountIndex: 77, marketId: 3, side: "buy", usd: 20, reduceOnly: false, maxSlippageBps: 50 }), RELAY_ENV, deps)).json();
      expect(refused).toMatchObject({ status: "rejected", detail: "relay: relay ran in us-east-1, which is not an allowed region; nothing sent" });

      const noToken = await (await handle(post("/order", { accountIndex: 77, marketId: 3, side: "buy", usd: 20, reduceOnly: false, maxSlippageBps: 50 }), { ...RELAY_ENV, LIGHTER_RELAY_TOKEN: undefined }, deps)).json();
      expect(noToken).toMatchObject({ status: "rejected" });
      expect(lighter.calls.some((call) => call.path === "/api/v1/sendTx")).toBe(false);
    });

    it("sends leverage changes through the relay too", async () => {
      const lighter = fakeLighter();
      const { deps, relayed } = withRelay(lighter);
      expect((await handle(post("/leverage", { accountIndex: 77, marketId: 3, leverage: 1 }), RELAY_ENV, deps)).status).toBe(200);
      expect(relayed.map((r) => r.body.tx_type)).toEqual([20]);
    });
  });

  it("waits for a slow fill", async () => {
    const { deps } = fakeLighter({ fillTo: { size: 0.281, sign: 1 }, afterChecks: 3 });
    expect(await (await handle(post("/order", { accountIndex: 77, marketId: 3, side: "buy", usd: 20, reduceOnly: false, maxSlippageBps: 50 }), ENV, deps)).json()).toMatchObject({ status: "filled" });
  });

  it("sets isolated 1x leverage, and refuses more than 3x", async () => {
    const { deps, signed, calls } = fakeLighter();
    expect(await (await handle(post("/leverage", { accountIndex: 77, marketId: 3, leverage: 1 }), ENV, deps)).json()).toMatchObject({ status: "accepted" });
    expect(signed).toEqual([{ accountIndex: 77, marketId: 3, fraction: 10000, marginMode: 1, nonce: 12 }]);
    expect(new URLSearchParams(calls.find((call) => call.path === "/api/v1/sendTx")!.body).get("tx_type")).toBe("20");
    expect((await handle(post("/leverage", { accountIndex: 77, marketId: 3, leverage: 10 }), ENV, deps)).status).toBe(400);
  });

  it("reads the account even with the kill switch off, and never returns keys", async () => {
    const { deps } = fakeLighter({ fillTo: { size: 1, sign: 1 } });
    const response = await handle(new Request("https://zolva-lighter.internal/account?index=77", { headers: { "x-internal-token": "t0ken" } }), { ...ENV, LIGHTER_ENABLED: "false" }, deps);
    const text = await response.text();
    expect(response.status).toBe(200);
    expect(JSON.parse(text)).toMatchObject({ index: 77, collateral: 50 });
    expect(text).not.toContain("abab");
  });
});
