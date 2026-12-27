import { describe, expect, it } from "vitest";

import { agentAlertMessage, hourAlert, tradeAlertsOn, type AgentHourAlert } from "./telegram-alerts";

const TSLA = "0x1111111111111111111111111111111111111111";
const NVDA = "0x2222222222222222222222222222222222222222";
const symbols = { [TSLA]: "TSLA", [NVDA]: "NVDA" };
const agent = { id: "a1", name: "Dip Hunter" };

describe("tradeAlertsOn", () => {
  it("defaults to on for real money and off for paper", () => {
    expect(tradeAlertsOn({ mode: "live", telegram_alerts: null })).toBe(true);
    expect(tradeAlertsOn({ mode: "paper", telegram_alerts: null })).toBe(false);
  });

  it("follows the owner's choice either way", () => {
    expect(tradeAlertsOn({ mode: "live", telegram_alerts: false })).toBe(false);
    expect(tradeAlertsOn({ mode: "paper", telegram_alerts: true })).toBe(true);
  });
});

describe("hourAlert", () => {
  it("takes the hour's trades with their reasons, and the co-pilot's vetoes", () => {
    const alert = hourAlert(
      "a1",
      {
        trades: [{ token_address: TSLA, side: "buy", quantity: 2, price: 400, cost_usd: 0.8, reason: "signal" }],
        decisions: [
          { token: TSLA, action: "buy", reasoning: "RSI 28, below 30. Buying." },
          { token: NVDA, action: "hold", reasoning: "Signal, but passed.", ai: { model: "m", verdict: "passed", reasoning: "Earnings tomorrow." } },
          { token: TSLA, action: "buy", reasoning: "ignored, first decision wins" },
        ],
      },
      symbols,
    );
    expect(alert).toEqual({
      agentId: "a1",
      venue: null,
      trades: [{ symbol: "TSLA", side: "buy", quantity: 2, price: 400, reason: "signal", reasoning: "RSI 28, below 30. Buying." }],
      vetoes: [{ symbol: "NVDA", reasoning: "Earnings tomorrow." }],
    });
  });

  it("does not count an approved review as a veto", () => {
    const alert = hourAlert("a1", { trades: [], decisions: [{ token: TSLA, action: "buy", reasoning: "x", ai: { model: "m", verdict: "approved", reasoning: "fine" } }] }, symbols);
    expect(alert.vetoes).toEqual([]);
  });
});

describe("agentAlertMessage", () => {
  const paper: AgentHourAlert = {
    agentId: "a1",
    venue: null,
    trades: [{ symbol: "TSLA", side: "sell", quantity: 2, price: 412.5, reason: "take_profit", reasoning: "Take profit hit: +3.1% from entry. Selling everything." }],
    vetoes: [{ symbol: "NVDA", reasoning: "Earnings tomorrow." }],
  };

  it("writes a paper hour in virtual dollars, with the reason and the agent link", () => {
    expect(agentAlertMessage(agent, paper, { trades: true, vetoes: true }, "https://example.test")).toBe(
      [
        "🤖 Dip Hunter (virtual dollars, real prices)",
        "Sold 2 TSLA at $412.50 ($825.00), take profit.",
        "Why: Take profit hit: +3.1% from entry. Selling everything.",
        "AI co-pilot passed on a NVDA trade: Earnings tomorrow.",
        "Open the agent: https://example.test/agents/a1",
      ].join("\n"),
    );
  });

  it("leaves out what is switched off, and sends nothing when nothing is left", () => {
    expect(agentAlertMessage(agent, paper, { trades: false, vetoes: true })).not.toContain("Sold");
    expect(agentAlertMessage(agent, paper, { trades: true, vetoes: false })).not.toContain("co-pilot");
    expect(agentAlertMessage(agent, paper, { trades: false, vetoes: false })).toBeNull();
    expect(agentAlertMessage(agent, { ...paper, vetoes: [] }, { trades: false, vetoes: true })).toBeNull();
  });

  it("says real money, about the planned price, and links the chain transaction", () => {
    const text = agentAlertMessage(
      agent,
      { agentId: "a1", venue: "chain", vetoes: [], trades: [{ symbol: "TSLA", side: "buy", quantity: 0.25, price: 400, reason: "signal", reasoning: null, txHash: "0xabc" }] },
      { trades: true, vetoes: false },
    )!;
    expect(text).toContain("(real money)");
    expect(text).toContain("Bought 0.25 TSLA at about $400.00 ($100.00).");
    expect(text).toContain("Transaction: https://robinhoodchain.blockscout.com/tx/0xabc");
    expect(text).not.toContain("Why:");
  });

  it("names Lighter for real money perps", () => {
    const text = agentAlertMessage(agent, { agentId: "a1", venue: "lighter", vetoes: [], trades: [{ symbol: "SOL", side: "short", quantity: 1.5, price: 61.08, reason: "signal", reasoning: "Bounce into resistance." }] }, { trades: true, vetoes: false })!;
    expect(text).toContain("Shorted 1.5 SOL at about $61.08 ($91.62).");
    expect(text).toContain("Filled on Lighter.");
  });

  it("clips a long reason", () => {
    const long = "a".repeat(500);
    const text = agentAlertMessage(agent, { ...paper, trades: [{ ...paper.trades[0], reasoning: long }] }, { trades: true, vetoes: false })!;
    const why = text.split("\n").find((line) => line.startsWith("Why: "))!;
    expect(why.length).toBeLessThanOrEqual("Why: ".length + 280);
    expect(why.endsWith("…")).toBe(true);
  });
});
