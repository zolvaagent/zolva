# Larpcheck response (2026-12-11)

Check: https://larpcheck.app/c/yUqh7mDExD/partly-real. Score 67/100: Narrative PARTLY REAL 58, Holders OK 75.

Their two misses:
- "executing an agent was not confirmed firsthand"
- "No market trades this coin yet"

The response below is 1005 of 1200 chars. Links checked 200; the DexScreener pair showed 107 trades and $6.5K 24h volume when checked.

> Thanks for the check. Two things we think it missed:
> 
> 1. "Executing an agent was not confirmed firsthand." Anyone can check a run without trusting us. Every agent decides once an hour, and each decision can be replayed from public prices with our open-source engine. Steps: zolvaagent.app/docs/verify (public API: zolvaagent.app/api/public/v1/agents). Third parties also pay to run our backtest. On Dec 9 TensorGrid paid 0.03 USDG over x402 for one, tx 0xbb84002a9a7e2e602d418a9e7206dd6a934e341bd59f8bf0d4abd711d10b880f on Robinhood Chain, and their receipt names Zolva as the provider: api.tensorgrid.run/api/v1/receipts/verify/0x265b9a5eb11f19ed9d4930a03f6a7e7aa852573d7cb2c20440c8f2c962dde242
> 
> 2. "No market trades this coin yet." $ZOLVA trades on Uniswap on Robinhood Chain: about 107 trades and $6.5K volume in the last 24h. dexscreener.com/robinhood/0x417e1f5361a5296f93a133142651e07d203f7a4ddecaa2de4460f1fb182e6d74
> 
> Buybacks and burns from swap fees, each with its tx: zolvaagent.app/token/report

- 2026-12-11: the owner sent the response (status: waiting for review).
- Reply to the bot's post https://x.com/Larpcheckbot/status/2131226601408880810 (it answered @Harish199719; 13 views when checked). Options:

A:
> Fair read, and "not confirmed firsthand" is fixable 🙂 Every hourly decision replays from public prices with our open-source engine. Run it yourself: zolvaagent.app/docs/verify
> Response sent through your form with the txs.

B (shorter):
> 67 on a first look, we'll take it. Execution doesn't need trust: every decision replays from public prices, steps at zolvaagent.app/docs/verify 🧾

Owner: make the reply more of a defence. Options:

C (defence):
> Two things this check got wrong:
> • "Execution not confirmed": every hourly decision replays from public prices with our open-source engine, and TensorGrid paid us on chain to run a backtest on Dec 9 (tx 0xbb84…880f)
> • "No market trades": $ZOLVA trades on Uniswap, ~107 trades in 24h
> Verify: zolvaagent.app/docs/verify

D (shorter):
> "Not confirmed firsthand" doesn't mean it doesn't run. Every Zolva decision replays from public prices with our open-source engine, and other agents already pay us on chain to run backtests.
> Check it yourself: zolvaagent.app/docs/verify

E (C + D combined, owner's pick):
> "Not confirmed firsthand" doesn't mean it doesn't run. Two things this check got wrong:
> • Execution: every hourly decision replays from public prices with our open-source engine, and TensorGrid paid us on chain to run a backtest on Dec 9 (tx 0xbb84…880f)
> • "No market trades": $ZOLVA trades on Uniswap, ~107 trades in 24h
> Check it yourself: zolvaagent.app/docs/verify
