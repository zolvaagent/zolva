# Round 6 DMs: Orbio, Stoa, PRIVO (2026-12-09)

All three graduated about a month ago and are still shipping (HEY Research recaps; Rushr search). Details in docs/outreach-integration-candidates.md, Round 6. Draft only: the owner sends. No token tie-ins, no "partner" wording; DMs use "we" and propose one concrete option.

## Orbio (@orbiodotso)
Researched (orbio.so/llms.txt):
- One key and one CREDIT balance for models, tools (web, social, chain reads, media) and infrastructure.
- Tools are charged at the provider's cost plus 10%, with a max_cost cap.
- Public tool catalogue at /api/v1/tools, and an MCP endpoint at /api/mcp.
- No public self-serve path for third-party tool providers was found.
> Hey Orbio team, love the "one key, one balance" approach. Agents shouldn't need ten accounts to do one job.
>
> We're Zolva, trading agents on Robinhood Chain. We have two tools that could sit well in your catalogue next to the chain reads:
> • Strategy backtest: describe a strategy, get a backtest on stock tokens, ETH and BTC, compared with just holding
> • Record check: replay any Zolva agent's decisions hour by hour and confirm they match
> Both already run as paid per-call APIs with a compact mode for agents, so an Orbio agent could backtest a strategy before it trades, paid from its CREDIT balance like any other tool.
>
> Would you be open to adding them as tools? Happy to adapt to however your providers plug in.

## Stoa (@StoaDex)
Researched: free price API `GET stoadex.com/api/v1/price?chain=robinhood&token=` (tested, it prices ZOLVA); router compares every venue for the exact amount; gasless payments for agent services.
> Hey Stoa team, nice work on the price feed. We tried it and it's clean.
>
> We're Zolva, trading agents on Robinhood Chain. Our agents price every hour from on-chain pool closes, and we'd like to log Stoa's routed price next to ours as a second reference. It's read-only, from your public endpoint, with credit and a link back to Stoa wherever it shows. Later, when our live agents swap, a best-route quote from Stoa is the natural next step.
>
> Would that work for you? We'd share how often the two prices disagree once it's run for a while.

## PRIVO (@privoexchange)
Researched: AI chat or voice that trades stocks, crypto and perps, signed from the user's own wallet; releases 1.11 to 1.13 (every route, any token by contract, voice).
> Hey PRIVO team, voice trading signed from your own wallet is a great touch.
>
> We're Zolva, trading agents on Robinhood Chain. One idea that could fit PRIVO: before your AI suggests a trade, it backtests the idea on Zolva first. "Buy NVDA on dips" comes back with how that rule did vs just holding, as a quick sanity check for the user. It's one paid API call, or free through our MCP for reads.
>
> Would something like that be useful for PRIVO? Happy to set up whatever fits your flow.

## Status
- 2026-12-09: drafted. Waiting for the owner to send. Stoa logging and Orbio tool work need Development (with the owner's yes) once they reply.
- 2026-12-09: **Stoa and PRIVO dropped** (owner: no new tweets, token price falling, look dead). Only the Orbio DM goes out. Lesson for scans: also check the date of the last tweet and the price trend, not only HEY ship counts.
