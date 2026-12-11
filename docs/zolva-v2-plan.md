# Zolva v2 plan: checklist (updated 2026-12-08)

Owner picked ideas 2, 3 and 4 from Research's v2 proposal ("idea 2,3,4 itu bagus"); the Lighter vault (idea 1) is
not in this plan. Research drafted it (2026-11-26), HQ splits it across sessions, the owner approves each step.
Ticks are checked against the live code; each done item names its commit or date.

**Thesis: Zolva is where trading agents prove themselves.** The AI trading agent space is full of profit claims
nobody can check. Zolva's asset is honest proof: rules fixed before a test, 6 year backtests, live records against
the backtest, failures published too. v2 turns that into the product.

## Foundations (needed by all three pillars)
- [x] House agent with real money: Vol Trend Portfolio 2x live on Lighter since 2026-11-30, $500
- [x] Position size doubled as an experiment (2026-12-08, sizing target 20% to 40%, now labelled Experiment)
- [ ] House agent to $1,000 capital
- [x] /agents redesign, list first (2026-11-23, df4899c)
- [x] Backtest without logging in: the Studio asks for a login only at launch
- [ ] Research upgrades, Phase 2: more markets, multi-speed trend, stocks + crypto (docs/research-roadmap.md)
- [ ] 90 day review of the house agent (about 2026-02-28)

## Pillar A: Proof layer
Any trading agent, Zolva's or an outside one, can get a verified record.

1. Pre-registration on chain
   - [x] Rules fingerprint (SHA-256 of the trading settings), recorded when an agent is made (2026-11-27, 20cc750)
   - [x] Written on Robinhood Chain from a notary wallet that can only send value 0 to itself; 106 of 106 agents
     (2026-12-07, e3bbbab)
   - [x] New agents written as they are made; the hourly job retries a failed send (2026-12-08, 42381c0)
   - [x] Settings versions: every later change recorded by the database, hashed and written on chain
     (2026-12-08, 1e2c3a4; first one: 5367c640 v2, tx 0x4555…0d32)
   - [x] Trench agents: out of scope, reasons on /docs/methodology (owner, 2026-12-08, option 1)
2. Live record check
   - [x] Paper replay: two published agents an hour in rotation, match or differs (2026-11-18)
   - [x] Real money replay: decisions and orders, every hour (2026-12-03)
   - [x] Replays use the settings in force each hour (2026-12-08, 1e2c3a4)
   - [x] Proof page lists the hours that differ, up to 20 (2026-12-08, 42381c0)
3. Badges with fixed meanings
   - [x] Tested, Experiment, Verified live (2026-12-03, 6a45dca)
4. Proof page per agent
   - [x] Every agent: fingerprint and versions, badges, replay, record against holding, latest trades; backtest
     and pause limit where Research stored one (2026-12-07, a8d361b)
   - [x] Private agents say the replay covers published agents only (2026-12-08, 42381c0)
   - [x] Paper and live twin on one page (backtest, paper, live side by side) (2026-12-08, 4b9b90f)
5. Outside agents
   - [x] Pre-register rules: `preregister_rules` (API + MCP), hash on chain, public record; free beta, 50 a day
     (2026-12-08, 4b9b90f)
   - [ ] Trade feed from outside agents, replayed against their pre-registered rules
   - [ ] Verification fee over x402, ZOLVA discount (needs the owner's prices)
   - [ ] Build, after a first outside integrator asks for it
- [x] Methodology page /docs/methodology (2026-12-07)
- [ ] Proof layer announcement (all parts for Zolva's own agents are live now)

## Pillar B: Strategy marketplace
- [ ] Spec and fee model
- [ ] Apply: a Studio strategy applies; Research's 6 year test and the unseen-coin check run automatically
- [ ] Listed as Tested on a pass; others can copy it on paper
- [ ] Real money copy in the user's own wallet with the house agent's hard limits (owner decides: v2 or later)
- [ ] Creator share of the copy fees; Zolva cut; ZOLVA holders get lower fees or early access
- [ ] Guardrails: no listing without a pass; auto pause when the live drop passes the backtest's worst plus 5 points
- [ ] Every listing links its proof page

## Pillar C: Signal API for other agents
- [x] Free Vol Trend regime endpoint `GET /api/public/v1/signals/vol-trend` and MCP tool `get_signal` (2026-11-30)
- [x] Prices per call over x402 (USDG): signal 0.02, portfolio 0.03, no ZOLVA discount for now (owner, 2026-12-11)
- [x] Paid endpoints: regime, suggested size (volatility target), funding filter, portfolio view (2026-12-11, not deployed yet: /api/x402/v1/signals/vol-trend and /portfolio)
- [x] Public price list; every signal links its proof page (2026-12-11: /api/x402/v1, /docs/premium-api)
- [ ] More markets as Research's portfolio grows (stocks, more perps)

## Integration (owner, 2026-12-08: make Zolva easy for other products to adopt)
- [x] Pick a first integrator to build with: Oak (owner, 2026-12-10); recipe on our side, /docs/integrate/oak (8e4ddd2)
- [x] Developer hub `/docs/integrate` (MCP, REST, pre-register) and an OpenAPI spec (2026-12-10, 8e4ddd2); embed comes with the card below
- [ ] Embeddable agent or proof card (measure database egress first)
- [ ] Webhooks for trade events

## Owner decisions
- [ ] Fee levels: verification, copy fee, creator share, ZOLVA discount size (API prices set 2026-12-11: signal 0.02, portfolio 0.03, no discount for now)
- [ ] Real money copy (Pillar B) in v2 or later
- [x] Pillar order when capacity is short: A first (Research suggests A, then C, then B)
- [x] Private agents are not replayed; the proof page says so (2026-12-08, option A)

## Timeline (proposal, 2026-11-26)
- December: house agent live (done), /agents redesign (done), login-free backtest (done), proof page v1 (done),
  pre-registration hash on chain (done), marketplace spec and fee model, signal API prices
- January: house agent to $1,000, research Phase 2, live-record check public (done early), methodology page (done
  early), marketplace apply + automatic test + paper copy, paid MCP tools (regime, size)
- February: 90 day review, outside agents can submit, real money copy and creator share, portfolio endpoint,
  ZOLVA discount
- March: scale the house agent (owner's call), proof layer announcement, marketplace launch, signal bundles, v2 launch

## Why now (data, 2026-11-22)
- 52 wallets signed in and 25 built an agent, but sign-ups nearly stopped after launch week.
- 3 of 4 people who open Studio close the login prompt.
- Revenue is 0, and nobody uses a ZOLVA tier yet.
- Only one strategy family passed the 6 year test (Vol Trend).
