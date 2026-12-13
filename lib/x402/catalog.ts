/**
 * The premium API's endpoints and prices, shared by the routes, the free index at
 * /api/x402/v1 and the docs page, so a price is written once.
 *
 * Two payment rails (lib/x402/server.ts paidCall): `price` is paid per call over x402 in USDG,
 * settled on chain; `prepaid` is taken from the account's paid credits when the call carries an
 * API key with the premium scope (no settle gas per call, so it is lower).
 */
export const PREMIUM_ENDPOINTS = {
  scan: {
    method: "GET",
    path: "/api/x402/v1/scan",
    price: "0.02",
    prepaid: "0.01",
    description: "Every Zolva market at the latest hourly close: change, 48 hour z-score, 14 hour RSI and trend, deepest dip first.",
  },
  backtest: {
    method: "POST",
    path: "/api/x402/v1/backtest",
    price: "0.03",
    prepaid: "0.015",
    description: "Replay a strategy on up to 3 Zolva markets over the last 1 to 30 days with Zolva's engine, compared with holding.",
  },
  signal: {
    method: "GET",
    path: "/api/x402/v1/signals/vol-trend",
    price: "0.02",
    prepaid: "0.01",
    description:
      "The Vol Trend signal on 6 Lighter perps: long, short or none, the rule's price levels, the paper twin's position and size, the size the rule opens and the 7 day funding filter, with proof page links.",
    proof: "https://zolvaagent.app/agents/5ae87c74-4d8e-4f6d-86ab-25bdde995dea/proof",
  },
  portfolio: {
    method: "GET",
    path: "/api/x402/v1/signals/vol-trend/portfolio",
    price: "0.03",
    prepaid: "0.015",
    description: "The Vol Trend paper twin's open positions scaled to your capital (?capital=100 to 1000000 USD, default 10000): side, notional, value, entry and move since entry.",
    proof: "https://zolvaagent.app/agents/5ae87c74-4d8e-4f6d-86ab-25bdde995dea/proof",
  },
} as const;
