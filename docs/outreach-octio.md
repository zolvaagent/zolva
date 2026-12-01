# Outreach: Octio (octio.xyz), 2026-11-30

An API market for trading agents (pay per call in CREDIT, tied to the Orbio exchange on Robinhood Chain). It offered a log-only pilot like QProof. We proposed logging their premium beside our hourly stock-token closes instead of beside orders. They agreed and are covering the calls.

## Pilot terms (from Octio's DM, 2026-11-30)
- Endpoint: GET https://www.octio.xyz/v1/robinhood/premium?symbol=NVDA. Header: `Authorization: Bearer <key>`. Price 0.003 CREDIT per call, one symbol per call.
- Covers 12 tokens: NVDA, TSLA, AAPL, GOOGL, MSFT, AMZN, META, AMD, COIN, MSTR, PLTR, MU. Our other 8 stock tokens are not covered.
- Each answer gives the premium vs Chainlink and vs the Hyperliquid perp, the block number, timestamps, and flags for partial or stale reads. Partial and failed answers are not charged.
- Budget: 1 call per token per hour ≈ 4,000 calls over two weeks ≈ 12 CREDIT. The key is funded just for this pilot and capped at 500 calls a day; calls over the cap are refused and not charged.
- **The key is a secret.** It was sent in the DM and spends Octio's CREDIT. It must go only into a Worker secret (for example OCTIO_API_KEY) through Development, never into the repo, docs, logs or chat.
- Tell Octio when the two weeks start; after that, share the comparison together.

## Plan for Development (only with the owner's yes in the Development session)
- In the hourly tick, after storing closes: for each of the 12 covered symbols, call Octio in the background (a short timeout, never blocking or failing the tick) and store the reading next to our close (its own table: symbol, hour, premium vs Chainlink, vs perp, block, flags, raw JSON).
- No effect on prices, decisions or trading. 12 calls/hour = 288/day, under the 500 cap.
- After 14 days: a comparison of our close vs their premium and how often they disagree, shared with Octio (like QProof).

## Status
- 2026-11-30: terms and key received. Next: the owner gives the key to Development as a secret and says yes; the pilot starts; tell Octio the start date.
- 2026-12-01: pilot LIVE since 2026-11-30 15:00 UTC (commit d8922e3, on main). By 12-01 01:00 UTC: 99 readings, 0 failed, about 0.8 s average. **9 symbols logged** (AAPL AMZN GOOGL META MSTR MU NVDA PLTR TSLA). MSFT, AMD and COIN are not in our token list, so 9 calls/hour (216/day, under the 500 cap). The two weeks end about 2026-12-14 15:00 UTC. Next: tell Octio the start time; compare after day 14.
- 2026-12-01: the owner wants to post now, not wait for Dec 14 (the goal is mutual posting). First-12h snapshot from octio_premium (to 02:00 UTC 12-01): 108 readings, 9 tokens, 0 failed. Stock-token gap vs Chainlink averaged 21.1 bps (0.21%); the biggest was 95.7 bps (MSTR); 7 readings were over 50 bps. All during the overnight session.

## Reply to Octio (draft): post now
> Quick update: the pilot is live since Nov 30, 15:00 UTC. One reading per token per hour, and every call has come back clean so far. We're logging 9 of your 12 tokens, since MSFT, AMD and COIN aren't on our list.
>
> First 12 hours already tell a story: the average gap between the stock tokens and Chainlink was about 0.21%, the biggest 0.96% on MSTR, all overnight. We'd like to post that now, tagging you, and you quote it. Then a fuller comparison once the two weeks are in. Does that work?

## Reply to Octio v2 (owner: they post, we quote; we are the bigger account here). Use this one.
> Quick update: the pilot is live since Nov 30, 15:00 UTC. One reading per token per hour, and every call has come back clean so far. We're logging 9 of your 12 tokens, since MSFT, AMD and COIN aren't on our list.
>
> First 12 hours already tell a story: the average gap between the stock tokens and Chainlink was about 0.21%, the biggest 0.96% on MSTR, all overnight.
>
> Feel free to announce the pilot with those numbers and tag us, we'll quote it. Then a fuller comparison once the two weeks are in.
