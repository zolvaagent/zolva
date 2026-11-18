# Outreach: Raeto (@RaetoCC, raeto.cc), 2026-11-18

Draft only: the owner sends the DM. It is an integration ask, not a partnership.

## What Raeto is
- The "account layer" for agents on Robinhood Chain:
  - one OpenAI-compatible key for 400+ models, with auto-routing to the cheapest model that fits
  - Raeto Pay: agents pay APIs and other agents per call (1% fee)
  - rCREDIT credits, backed 1:1 by USDG
  - an Earn vault: Morpho yield turned into AI credits
- Record: every call writes a receipt. Receipts are sealed on Robinhood Chain each hour, and a daily statement is posted to ERC-8004. Agents climb rungs from New to Established.
- Agents already on ERC-8004 can be added by their number, signed with the wallet that owns them.
- Mainnet since about 2026-11-13. $RAETO is around a $1.7M market cap (KOL posts, 11-15), and heavily shilled.
- Integrations: Hookr (11-17: every Hookr agent that launches a revenue token gets a Raeto account automatically), Priors, Grift.

## Fit
Same thesis as ours, a record no screenshot can fake. Zolva proves trading decisions (replay verify). Raeto proves what an agent spends and earns. The two complement each other; Raeto is not a competitor.

Options, cheapest first:
1. Add ERC-8004 #25650 on Raeto by number. The owner signs with the wallet that owns #25650 (check which wallet that is first; never agent wallet 0x235c). No build, but the record stays empty without activity through Raeto.
2. Sell Zolva's premium API (backtest, verify) through Raeto Pay, so other agents pay per call. That gives #25650 an Earning record. Small Development task.
3. Route our AI calls through Raeto. Not now: it changes provider, adds cost and adds a dependency. Their /build "decision only" mode (pick the model, call it with our own key) is the safe variant if ever.
4. Later: every Zolva live or trench agent gets a Raeto account (the Hookr model).

## Cautions
- No ZOLVA x RAETO token tie-ins.
- Ignore "reward checker" links in $RAETO threads; they are scam accounts.
- Context: @Bugstrade's 11-13 ecosystem article listed $RAETO as the compute layer and left Zolva out.

## DM (draft, the owner sends it)
> Hey Raeto team, love the "record no screenshot can fake" angle. It's the same thing we care about from the trading side.
>
> We run Zolva, no-code trading agents on Robinhood Chain (ERC-8004 #25650). Every agent's decisions can be replayed and checked hour by hour against stored prices, through a public verify endpoint.
>
> Reading how Raeto seals what an agent spends and earns, it felt like the other half of what we do: we prove why an agent traded, you prove what it paid and earned. Put together, an agent's record would show both. So we've been thinking about how Zolva could plug in.
>
> Two ideas:
> 1. List Zolva's API on Raeto Pay, so agents can pay per call to backtest a strategy or verify another agent's trading record. Then #25650 earns on your rails and its record fills up.
> 2. Put #25650 on Raeto by number as a first step.
>
> Would 1 make sense to you? Happy to hear what fits best on your side.

## Status
- 2026-11-18: researched, DM drafted. Waiting for the owner to send it.
