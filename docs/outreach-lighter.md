# Lighter outreach

Two routes, both sent by the owner: the Accelerate form (main route) and a DM to @Lighter_xyz (133K followers, DMs open) about Zolva Terminal.

## Facts checked 2026-12-23
- Terminal is live: zolvaagent.app/trade (trade.zolvaagent.app redirects there). Launch post: x.com/zolva_agent/status/2135748513472635364
- Users trade on their own Lighter account on Robinhood Chain. Orders go from the browser straight to Lighter, and the trading key stays in the browser. BTC, ETH, SOL, XRP, NEAR, ZEC. $2,000 cap per order.
- The owner's first real run on 2026-12-15 worked end to end: deposit, market and limit orders, TP/SL, close, cancel, withdraw.
- Partner attribution is NOT built (docs/tasks.md, v1 phase 2). So Lighter cannot see volume from Terminal yet. Zero-fee attribution works on Standard accounts.
- [Accelerate](https://lit-hub.org/accelerate) is named in Lighter's own Robinhood Chain docs. It offers a direct line to core team members, a Lit Hub listing, a builders chat, and perks such as 50% off Privy for the first year for eligible teams. Whether existing Privy customers qualify is not stated.
- Zolva does not appear on the Lit Hub home page or the Accelerate page. Insilico Terminal is listed, so terminals fit.

## DM to @Lighter_xyz
> hey Lighter team 👋 we're Zolva, no-code trading agents on Robinhood Chain

> we just launched Zolva Terminal, built on Lighter. our agents' trades show up right on the chart with the reason for each one, and you can place your own trade on the same screen

> everyone trades from their own Lighter account, and orders go straight from the browser to you: https://x.com/zolva_agent/status/2135748513472635364

> we just applied to Accelerate too. if anyone on the team has a minute to try it, we'd love to hear what you'd improve

## Accelerate form (forms.gle/No8ZwKZputXU5Cvg8)
The owner fills in email, Telegram, team size and funding.
- **Project name:** Zolva
- **Website:** https://zolvaagent.app
- **Deck:** leave empty (optional)
- **What are you building:** Zolva is a no-code platform for trading agents on Robinhood Chain. Zolva Terminal is our perps terminal on Lighter: published agents' trades appear on the chart with the reason for each one, and users can trade from their own Lighter account on the same screen. Orders are signed in the browser and sent straight to Lighter. It covers BTC, ETH, SOL, XRP, NEAR and ZEC today, with market and limit orders, leverage, take profit and stop loss.
- **Focus:** DeFi, Agentic Workflows
- **Stage:** Mainnet Live / Early Traction
- **How can Lighter help:** Feedback on the Terminal from people who know Lighter well, a contact for integration questions, and advice on partner attribution. We plan to add it with a zero fee.
- **Infrastructure support:** Wallets (we use Privy), historical market data for backtests, and security reviews.
- **Partners to add:** Cloudflare and Supabase, which we run on.
- **Main bottleneck:** User acquisition & growth

## Status
- 2026-12-23: DM and form answers drafted. Nothing sent.
- 2026-12-23: the owner approved building zero-fee partner attribution ([plan](lighter-attribution-plan.md)). Development builds it on a branch; deploy and real orders need a separate yes. The owner creates a Lighter account on a new dedicated wallet with a sub-account "Zolva Terminal" and sends the index. After that, ask Lighter to show the index as "Zolva".
- 2026-12-23: the owner submitted the Accelerate form. The review time is not stated. DM to @Lighter_xyz is next, not sent yet.
- 2026-12-23: the owner sent the DM to @Lighter_xyz. If there is no reply, one light follow-up around 2026-12-30, ideally with news (attribution live).
- 2026-12-23: attribution built on wip/lighter-attribution (795cd23), switched off until the index exists. Outreach read the diff and sent Development four fixes (removal undone by Enable trading, nonce race, early notice, silent failed removal). Waiting on: the fixes, the owner's index, the owner's OK on the terms and privacy wording.
- 2026-12-23: the review fixes are done (30bf002) and the owner approved the terms and privacy wording. Only the sub-account index is missing, then the owner's yes for the deploy and the small real-money test.
