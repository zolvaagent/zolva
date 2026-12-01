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
- Contacts: X @siro_agent (154 followers, created 2026-10-29, DMs open), Telegram t.me/siroagent_chat, info@siroagent.com, GitHub github.com/siroagent/siro. Token CA 0x4471…8497.
- Owner (2026-12-01): DM first anyway; listing can still wait for the re-check.

## DM (draft, the owner sends it)
> Hey Siro team, "no result, no charge" is a great rule for agents.
>
> We're Zolva, trading agents on Robinhood Chain. We'd like to list two of our tools on Siro: a strategy backtest and a market scan of every stock token, paid in USDG on Robinhood Chain. Your Sell flow looks straightforward, so we'd set it up ourselves.
>
> Before we do: is there anything you'd like the backtest to return, so it fits how Siro agents use tools? Happy to shape it around that.

## DM v2 (owner knows the dev: no questions, a concrete idea that's easy for them). Use this one.
> Hey! Been watching Siro grow, "no result, no charge" is the right rule for agents.
>
> An idea that should be zero work on your side: we list two Zolva tools through your Sell flow ourselves:
> • Strategy backtest ($0.03): an agent describes a strategy in plain words and gets the backtest on Robinhood Chain stock tokens, ETH and BTC, compared with just holding
> • Market scan ($0.02): every stock token at once, with price, trend and RSI
> Both paid in USDG on Robinhood Chain, straight to our address, the way Sell already works.
>
> That gives Siro's Ask a trading lane ("backtest this before I buy"), and it gives us a place where agents can pay per call. Once they're live, we both post about it and tag each other.
>
> We'll set it up in the next few days and ping you when it's in.
