# Outreach: Siro (siroagent.com), 2026-12-01

- What it is: a marketplace of pay-per-call tools for AI agents over x402 (67 tools from $0.001). The price is quoted first, and payment settles only when a result comes back. Rails: USDG on Robinhood Chain, or USDC on Base, Arbitrum and Polygon. Public ledger at /api/ledger.
- **Baseline stats (2026-12-01, /api/stats): 174 paid calls, $18.06 volume, 14 payers.**
- Listing is self-serve (siroagent.com/sell), and Siro takes no cut:
  1. Publish `/.well-known/siro.json` with `{ "payTo": "0x..." }`.
  2. Fill in the form: endpoint, price, input fields. Siro sends a test call with the header `x-siro-test: 1`.
  3. Our API must reject calls without `x-siro-secret`, accept POST JSON, and answer with 2xx JSON within 60 s (1 MB max).
  4. Buyers pay our payout address directly.
- Work for us: Development builds a small wrapper endpoint (backtest and market scan), the well-known file, and stores the secret. The owner picks the payout wallet (never 0x235c).
- Decision (owner, 2026-12-01): OK in principle, but **wait about 2 days and re-check their traction first** (the project is young). Re-check about 2026-12-03 against the baseline above, and compare with Wafermap's reply.
