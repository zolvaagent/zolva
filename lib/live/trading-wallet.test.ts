import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SupabaseClient } from "@supabase/supabase-js";

const OWNER = "0x" + "a1".repeat(20);
const TRADING = "0x" + "b2".repeat(20);
const OTHER = "0x" + "c3".repeat(20);

type Account = { type: string; address?: string; chain_type?: string; wallet_client_type?: string; connector_type?: string };
const browser = (address: string): Account => ({ type: "wallet", chain_type: "ethereum", wallet_client_type: "metamask", connector_type: "injected", address });
const embedded = (address: string): Account => ({ type: "wallet", chain_type: "ethereum", wallet_client_type: "privy", connector_type: "embedded", address });

const privy = vi.hoisted(() => ({ accounts: [] as unknown[], validToken: true, signers: [] as unknown[], policies: [] as { rules: unknown }[] }));

vi.mock("server-only", () => ({}));
vi.mock("../env.ts", () => ({ env: { privy: { appId: "app", appSecret: "secret" }, privySignerId: "signer", privyAuthorizationKey: "key" } }));
vi.mock("./applications.ts", () => ({ isLiveApproved: async (_db: unknown, owner: string) => owner !== "0x" + "c3".repeat(20), applicationStatus: async () => "approved" }));
vi.mock("@privy-io/node", () => ({
  PrivyClient: class {
    utils = () => ({ auth: () => ({ verifyAccessToken: async () => (privy.validToken ? { user_id: "did:privy:1" } : Promise.reject(new Error("bad token"))) }) });
    users = () => ({ _get: async () => ({ linked_accounts: privy.accounts }) });
    wallets = () => ({ list: async ({ address }: { address: string }) => ({ data: [{ id: `id-${address.slice(2, 6)}`, additional_signers: privy.signers }] }) });
    policies = () => ({ create: async (policy: { rules: unknown }) => (privy.policies.push(policy), { id: "policy" }) });
  },
}));

import { confirmLiveWallet, linkTradingWallet, prepareLiveWallet } from "./onboard";
import { pickTradingWallet } from "./trading-wallet";

type Row = Record<string, unknown>;

/** Just enough of Supabase for these functions: equality filters, single reads, insert and upsert. */
function fakeDb(tables: Record<string, Row[]>) {
  const from = (name: string) => {
    const rows = (tables[name] ??= []);
    const filters: [string, unknown][] = [];
    const found = () => rows.filter((row) => filters.every(([key, value]) => row[key] === value));
    const query = {
      select: () => query,
      eq: (key: string, value: unknown) => (filters.push([key, value]), query),
      maybeSingle: async () => ({ data: found()[0] ?? null, error: null }),
      then: (resolve: (value: unknown) => unknown) => resolve({ data: found(), error: null }),
      insert: async (row: Row) => {
        if (rows.some((item) => item.owner === row.owner || item.address === row.address)) return { error: { code: "23505", message: "duplicate" } };
        rows.push(row);
        return { error: null };
      },
      upsert: async (row: Row) => (rows.push(row), { error: null }),
    };
    return query;
  };
  return { tables, client: { from } as unknown as SupabaseClient };
}

beforeEach(() => {
  privy.accounts = [browser(OWNER), embedded(TRADING)];
  privy.validToken = true;
  privy.signers = [];
  privy.policies = [];
});

describe("pickTradingWallet", () => {
  it("returns the embedded wallet of a user who holds the browser wallet, in any letter case", () => {
    expect(pickTradingWallet(OWNER, [browser(OWNER.toUpperCase().replace("0X", "0x")), embedded(TRADING)])).toBe(TRADING);
  });

  it("refuses a user who holds another browser wallet, or none", () => {
    expect(pickTradingWallet(OWNER, [browser(OTHER), embedded(TRADING)])).toBeNull();
    expect(pickTradingWallet(OWNER, [{ type: "email" }, embedded(TRADING)])).toBeNull();
  });

  it("does not take an embedded wallet as proof of the browser wallet", () => {
    expect(pickTradingWallet(OWNER, [embedded(OWNER), embedded(TRADING)])).toBeNull();
  });

  it("ignores wallets on other chains, and refuses none or several embedded wallets", () => {
    expect(pickTradingWallet(OWNER, [{ ...browser(OWNER), chain_type: "solana" }, embedded(TRADING)])).toBeNull();
    expect(pickTradingWallet(OWNER, [browser(OWNER)])).toBeNull();
    expect(pickTradingWallet(OWNER, [browser(OWNER), embedded(TRADING), embedded(OTHER)])).toBeNull();
  });
});

describe("linkTradingWallet", () => {
  it("stores the wallet once, and doing it again changes nothing", async () => {
    const db = fakeDb({});
    expect(await linkTradingWallet(db.client, OWNER, "token")).toBe(TRADING);
    expect(await linkTradingWallet(db.client, OWNER, "token")).toBe(TRADING);
    expect(db.tables.trading_wallets).toEqual([{ owner: OWNER, address: TRADING, privy_user_id: "did:privy:1", privy_wallet_id: "id-b2b2" }]);
  });

  it("refuses a bad token, another person's Privy user and an account without the sign-up", async () => {
    const db = fakeDb({});
    privy.validToken = false;
    await expect(linkTradingWallet(db.client, OWNER, "token")).rejects.toThrow("could not be verified");
    privy.validToken = true;
    privy.accounts = [browser(OTHER), embedded(TRADING)];
    await expect(linkTradingWallet(db.client, OWNER, "token")).rejects.toThrow("not the wallet you logged in");
    await expect(linkTradingWallet(db.client, OTHER, "token")).rejects.toThrow("Turn on real money");
    expect(db.tables.trading_wallets ?? []).toEqual([]);
  });

  it("refuses a wallet that is an account of its own, or trades for someone else, or differs from the first link", async () => {
    await expect(linkTradingWallet(fakeDb({ wallets: [{ address: TRADING }] }).client, OWNER, "token")).rejects.toThrow("already has its own Zolva account");
    await expect(linkTradingWallet(fakeDb({ trading_wallets: [{ owner: OTHER, address: TRADING }] }).client, OWNER, "token")).rejects.toThrow("another account");
    await expect(linkTradingWallet(fakeDb({ trading_wallets: [{ owner: OWNER, address: OTHER }] }).client, OWNER, "token")).rejects.toThrow("already has a trading wallet");
  });
});

describe("prepare and confirm with a trading wallet", () => {
  const linked = () => fakeDb({ trading_wallets: [{ owner: OWNER, address: TRADING, privy_wallet_id: "id-b2b2" }], tokens: [] });

  it("makes a policy that pays out to the trading wallet, not to the login wallet", async () => {
    expect(await prepareLiveWallet(linked().client, OWNER)).toEqual({ signerId: "signer", policyId: "policy", tradingWallet: TRADING });
    const rules = JSON.stringify(privy.policies[0].rules);
    expect(rules).toContain(TRADING);
    expect(rules).not.toContain(OWNER);
  });

  it("allowlists the trading wallet for its owner, only once the signer is on it", async () => {
    const db = linked();
    await expect(confirmLiveWallet(db.client, OWNER, "policy")).rejects.toThrow("not on your wallet yet");
    privy.signers = [{ signer_id: "signer", override_policy_ids: ["policy"] }];
    await confirmLiveWallet(db.client, OWNER, "policy");
    expect(db.tables.live_wallets).toEqual([{ address: TRADING, owner: OWNER, privy_wallet_id: "id-b2b2", policy_id: "policy", note: "self-serve" }]);
  });

  it("keeps email accounts on their own wallet, and refuses a login with someone's trading wallet", async () => {
    expect((await prepareLiveWallet(fakeDb({}).client, OWNER)).tradingWallet).toBe(OWNER);
    await expect(prepareLiveWallet(linked().client, TRADING)).rejects.toThrow("already trades for another Zolva account");
  });
});
