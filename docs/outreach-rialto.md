# Outreach: Rialto (@rialto_xyz, rialto.xyz), 2026-11-25

The owner asked: "rialto baru saja mendapat funding. mari kita coba approach. ajukan ide yang cocok untuk kolaborasi". Draft only: the owner sends it. It is an integration ask, not a partnership.

## What Rialto is (tweet of 2026-11-24, docs.rialto.xyz llms.txt and the developer pages)
- An on-chain spot exchange on Robinhood Chain (and Arbitrum One) for crypto, equities, ETFs and commodities, 24/7. Every order is routed to best execution across "propAMMs" (professionally managed on-chain market makers) and other sources.
- **$5M seed, co-led by Robinhood and Offchain Labs** (2026-11-24, 57K views). About 12.6K followers, DMs open.
- **Developers:**
  - Quote API: request a firm quote and get an executable transaction back; Permit2 or allowance settlement; a gasless relayer.
  - Integrator keys: self-serve through a wallet-signed onboarding flow (apply, then Rialto approves). Keys are scoped and rate limited.
  - **Integrator fees**: an integrator can add its own fee (swap_fee_bps), paid to its wallet atomically in the same swap.
  - A supported-token list, with a way to report demand for tokens they don't support.
- Also referrals and a propAMM listing program.

## Fit: strong. They are an execution venue; we are where a strategy gets tested before it trades
Ideas, cheapest first:
1. **Paper fills at Rialto's real price (read only).** Price paper trades, or show a "what it would have cost on Rialto" line, from a Rialto quote instead of our single-pool close. Paper records get more realistic (spread and slippage), which answers the usual "backtest vs real execution" question. It needs an integrator key (self-serve, approved by Rialto). Development work; no money moves.
2. **"Best price on Rialto" on our market pages and in the API/MCP**, like the Longbow field: a link plus the quoted price. Cheap, and it sends traffic to Rialto.
3. **Execution venue for live agents, when live opens.** Route the agents' swaps through the Rialto Quote API instead of a single Uniswap pool, with a small integrator fee that could feed the ZOLVA buyback. This is the big one, but real money is not open in outreach yet ("paper only for now"), so pitch it as the path, not a launch.
4. Cross-check our token allowlist against Rialto's supported universe; report demand for stock tokens they lack.

## Cautions
- Say "paper trading only for now". Never promise live order flow or volume.
- No token tie-ins. Rialto has no token as far as seen.
- An integrator key needs an owner wallet that is also the fee-recipient wallet. Never use agent wallet 0x235c. That is the owner's call, with Development.
- House rule: don't ask what their docs answer (onboarding, fees, settlement are all documented).

## DM (draft, the owner sends it)
> Congrats on the raise, well deserved.
>
> We run Zolva: no-code trading agents on Robinhood Chain for stock tokens, ETH and BTC. People describe a strategy, backtest it, then run it on paper with a reason for every decision, and anyone can replay the record hour by hour. Paper trading only for now.
>
> The step after paper is execution, and that's where Rialto fits. A first piece we'd like to build: price our paper fills from Rialto quotes, so a strategy's record already reflects real best-execution prices before anyone trades, plus a "best price on Rialto" link on our market pages. Later, when live agents open, routing their swaps through you is the natural path.
>
> We'd apply for an integrator key through your onboarding flow. Does that sound useful on your side, or is there a setup you'd rather see first?

## Status
- 2026-11-25: researched (docs read) and DM drafted. Waiting for the owner to send it. Before ideas 1-2 are built: the owner says yes in the Development session, and an owner wallet is picked for the integrator key.

## DM v2: intro first (owner: "perkenalan dulu baik baik"; use this one, and keep the ideas above for the follow-up)
> Hey Rialto team, congrats on the raise, that's a big one for the whole chain.
>
> We're Zolva, also building on Robinhood Chain. People describe a trading strategy in plain words, backtest it, and run it as an agent on paper, with a reason for every decision and a record anyone can replay hour by hour. Paper trading only for now.
>
> We've been reading your docs and really like the best-execution approach. It feels close to what we care about on the testing side. Would love to stay in touch and swap notes as you roll out. Happy to share what we're seeing from agents too.

## DM v3: intro plus one concrete ask (owner: we are the ones asking, they are the big project; we propose, not ask them for ideas). Use this one.
> Hey Rialto team, congrats on the raise. Huge news for everyone building on Robinhood Chain.
>
> We're Zolva, a small team on the same chain. People describe a trading strategy in plain words, backtest it, and run it as an agent on paper, with a reason for every decision and a record anyone can replay hour by hour. Paper trading only for now.
>
> We have a small idea we'd love to build on top of Rialto, if you're open to it. Right now our paper trades are priced from a single pool's hourly close. We'd like to price them from your quotes instead, so a strategy's record already reflects real best-execution prices before anyone trades. Our market pages would then show "best price on Rialto" with a link to trade there. When live trading opens on our side, routing those trades through you would be the natural next step.
>
> It needs nothing from your team beyond an integrator key, which we'd apply for through your onboarding flow. Would you be okay with us building it? Happy to share it with you before it goes live.
