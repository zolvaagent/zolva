# Outreach: QHooks (inbound DM, trading MCP + launchpad)

Checked 2026-11-18. Inbound X DM from @qHooks_ on 2026-11-17; owner thinks it is a good project and asked to continue it here. Draft only: the owner sends the reply.

Not the same as **Hookr** (@Hookrfun, 24-tool Uniswap v4 hooks MCP) in `docs/outreach-integration-candidates.md`.

## What QHooks is
- Site https://qhooks.com, X @qHooks_ (created 2026-10-07, 390 followers, blue check, "Texas, USA", changed username recently), GitHub github.com/qhooks/qhooks.com, Telegram @qhooks_bot.
- A launchpad (tokens with configurable Uniswap v4 hooks: anti-snipe, tax, buyback) plus a trading terminal, copy trading, OTC escrow, and agent tooling. Home chain is Robinhood Chain (id 4663, same as ours); also Base, Ethereum, Arbitrum, BNB, Elysium, Solana (launch + Jupiter), Monad listed but "unavailable" for trading. Perps = Hyperliquid with a 0.1% builder fee.
- MCP: `https://qhooks.com/mcp`, stateless HTTP POST, no API key. Tools prepare unsigned transactions (`prepare_trade`, `prepare_launch`, `prepare_perps_order`), plus `quote`, `token_info`, `qproof_check`, `wallet_portfolio`, `compete_*`, `otc_*`, `agreement_*`. The MCP never signs; the user's or agent's wallet does. Rate limits 20-60 reads/min/IP.
- Supported in Nomad 0.5.3 since 2026-11-17 (Nomad's test was a $QHOOKS buy through QHooks with Nomad's referral).
- Stock tokens: not on the site. A 2026-11-16 build log lists "pairs for 100+ stocks and 100+ tokens on Robinhood Chain" as in progress. Rushr / PONS tokens: not mentioned.

## QProof
- Public checker for a token, pool, or wallet address. Checks: upgradeable proxy, bytecode scan for 43 risky functions (mint, blacklist, pause, fee change, limits, admin), deepest-pool liquidity, LP burned or locked, buy-and-sell simulation (real tax, honeypot), holder concentration, Solana creator sells. Verdict Passed / Caution / Failed / Not checked. "Not an audit."
- Via MCP, `qproof_check` returns saved evidence; a fresh check is queued, not inline. Paid scans for agents over x402 are announced. Free use from a server is not stated.

## Fees and referral
- EVM terminal: 1% fee per trade, 0.3% back to the trader. Referrer gets 0.2% of trade value (the "20% of their fee"). Holders of 100K+ QHOOKS get 40% back. Payout token and duration are not stated; the token page says referrals are paid from the QHOOKS tax slice.
- For comparison: our live agents swap direct on Uniswap through our own SwapRouter02 executor and pay only the pool fee. Routing them through QHooks would add ~1% per trade for the user.

## Token and team
- QHOOKS on Robinhood Chain `0x20429af7ca3b0ce4d99edbaa0693f26c5df05195`, launched 2026-11-07, 1B supply, CoinGecko listed. 2% buy/sell tax (platform, buyback-burn, stakers, referrals), staking, 40% cashback for holders, weekly competition prizes in QHOOKS, airdrop to 82 wallets. 21% bought at launch by "early supporters"; 30% in 24-month locks behind a 2-of-2 Safe with 7-day notice.
- Team anonymous. Terms of use are thin (no entity, jurisdiction, or risk section). No completed audit; @HeyResearch started an independent review 2026-11-16 (found and got a real bug fixed the week before). That review is a good sign.

## Red flags / cautions
- 6 weeks old, anonymous, token-first marketing (cashback, staking, airdrop, CMC vote pushes by holders). The username change is not explained.
- The 20% referral is the bait: it pays us from a 1% fee our users would pay. Taking it means steering users to a costlier route for our cut, and payout ties to their token. Skip it (also our "no token tie-ins" rule).
- "Email/Google embedded wallet": who holds that key is not stated. Never connect our agent wallets (0x235c is agent-only) or approve their fee router.
- Shipping very fast (daily builds, many features). Claims like "31 tools", "8 chains", "Claude Code plugin" are partly unverified; the chain list is inconsistent on their own site.

## Fit with Zolva
- **Execution: no.** Hourly agents use our own executor (`runHour`); trench agents may buy only through Rushr's list and checks (`runMinute`, CLAUDE.md rule). QHooks cannot replace either without the owner changing that rule, and it costs users ~1% more.
- **Referral fee: no** (see above).
- **QProof as an extra safety signal: maybe, later.** A second opinion (honeypot sim, mint/blacklist functions, LP lock) next to Rushr's safety check could only make trench buys stricter, never looser. Blockers: MCP returns saved evidence (not inline), x402 pricing unknown, and trench agents are paused (11 of 11 closed trades lost; see the research commit 4976ea3). Worth one question now; build nothing yet.
- **MCP-to-MCP cross-link: low value.** Both are in Nomad and on Robinhood Chain; a docs line "test a strategy on Zolva paper, trade it on QHooks" would send users to a 1% fee venue with a token. Not now.

## Own route vs switching to QHooks (owner asked 2026-11-18)
Own route = hourly agents swap direct on Robinhood Chain Uniswap pools via our SwapRouter02 executor; trench agents buy through Rushr's builds.

Own route, pros:
- Cost: pool fee only. QHooks adds 1% per trade (0.7% net after the 0.3% rebate), ~1.4% per round trip, which wipes out most of an hourly agent's edge.
- Proof: we record every fill ourselves (balances at fixed blocks) and replay-verify agents. A third party in the middle adds a step we can't verify.
- No dependency on a 6-week-old anonymous service with 20-60 calls/min per IP (our Workers share Cloudflare IPs) and contracts still under review.
- No token approval to their fee router; supports stock tokens today (they don't yet).
- Trench rule stays intact (Rushr list + checks only).

Own route, cons:
- We maintain the executor ourselves; only Robinhood Chain Uniswap pools.
- No other chains, no Solana, no live perps (Lighter is research only); QHooks has these ready (Hyperliquid perps restrict US persons).
- No general token scanner; QProof covers that.

Conclusion: switching buys reach (chains, perps) at a 1% fee and a new trust dependency. Not worth it while our agents trade Robinhood Chain only.

## Other collaboration angles (no money, no token)
1. **QProof as an extra veto** for trench buys (above). Question in the draft.
2. **"Paper-test first" cross-link.** Their agents/skill.md tell agents to backtest a strategy on Zolva (MCP `backtest`, `validate_rules`, free paper agents) before trading live on QHooks; we link QProof (the free checker) in our developer docs as a token safety tool. Both MCPs, both in Nomad. Low effort, docs only.
3. **Later, when their stock-token pairs ship:** our public agents' decisions shown as calls on their Community board (timestamped, with a track record). Revisit then; don't pitch yet.

## Verdict
Interesting builder, not a fit today. Reply friendly, say no to routing/referral for now, and ask one useful question: can QProof be called inline per token address from a server (free or x402 price)? That's the only piece we might use. Revisit when their stock-token pairs ship and the HEY review is public.

## DM draft (owner sends)
> Hey, thanks for reaching out! Nice pace, and good to see HEY reviewing your contracts. Zolva agents already execute on their own route (stock tokens/ETH/BTC direct on Uniswap, memecoins through Rushr), so we're not switching execution or doing referrals for now.
>
> Two things we'd like to explore though:
> 1. QProof: could our backend call it inline for a fresh token address and get a verdict back (honeypot sim, mint/blacklist, LP lock)? Free or x402, and what's the price? We'd use it as an extra veto only.
> 2. A docs cross-link: agents paper-test a strategy on Zolva first (our MCP has backtest + free paper agents, zolvaagent.app/mcp), then trade it on QHooks; we point to QProof in our dev docs as a token safety check. Open to that?

Shorter:
> Thanks! Our agents keep their own execution for now, so no routing/referral on our side. Two ideas: can a backend call QProof inline per token address (free or x402)? And a docs cross-link: paper-test on Zolva's MCP first, trade on QHooks, we point to QProof in our docs?

## Their reply (2026-11-18 10:16)
> "We're gonna go ahead on both with you - mind if we work this out tomorrow? I need to sleep."

X shows "Username changed recently" on the DM. Identity checked: the DM account is @qHooks_ (id 2107671543488585728), its profile links qhooks.com and qhooks.com links x.com/qHooks_. Same project.

Our answer (owner sends):
> Sounds good, sleep well! Let's pick it up tomorrow.

## Prep for tomorrow (read from their public docs, don't ask these)
- QProof HTTP: `GET https://qhooks.com/api/qproof/subject?kind=token&chainId=4663&address=0x…` reads the cache only (never scans; miss = `not_checked`). `POST` the same path starts a check but is same-origin only. Fields: subject, state, report, cached, stale, checkedAt, retryAt, reason. Report schema not published.
- Limits: new checks 20 globally and 5 per client per hour, one in flight; reports fresh 2 min, cached up to 1 h. "Partner capacity needs a separate integration agreement." No price, no x402 on the docs. MCP `qproof_check` reads saved evidence; `request:true` only queues.
- Chain 4663 is supported for token subjects. The buy/sell test uses the deepest pool; bonding-curve tokens (Rushr/PONS) with no pool are not clearly covered and may come back "Not checked".
- Disclaimers to show: not an audit, not financial advice.

Questions that are still open (only these):
1. Partner access: a key or allowlist so our backend can start a check (POST) per fresh token, what limit (trench may see tens of tokens per hour), and any cost.
2. Do checks work on PONS bonding-curve tokens on Robinhood Chain before they graduate (honeypot sim, risky functions, holders), or only after a Uniswap pool exists? A real example: a token address from Rushr's list.
3. Report schema (fields per check) and how we should credit QProof when we show a result.
For the cross-link: offer our wording; ask where they'd put it (skill.md / agent guides) and that they keep "paper trading" wording for Zolva. Our side: one line in developer docs pointing to qhooks.com/qproof, no fee/referral links.

## Their answer (2026-11-19 08:22): yes to both
- QProof veto: "inline fresh scans over x402 are live", $0.25 per fresh scan, $0.02 per stored read (USDG on Robinhood Chain, USDC on Base). Free pilot offered for Zolva; they ask which tokens to start with.
- Docs: they'll point builders to Zolva to paper-test and backtest before trading on QHooks; we link QProof as the safety check. They ask for our line to mirror. Then "Who should we coordinate with?"

Checked against their docs (skill.md 8.1.0): `GET /api/x402/v1/qproof/scan?chain=<id>&address=<0x>` $0.25 and `GET /api/x402/v1/qproof?chain=…` $0.02 (cached only), "RH USDG/Base USDC". Not documented: whether the verdict comes back in the same call ("Scan after settlement"), the response schema, PONS curve coverage. Failed scans: "manual refund review, no automatic refund".

### Pilot plan (proposal, nothing built)
1. Batch first (no code): the 7 PONS curve tokens our trench agents actually bought 2026-11-17 (all closed at a loss): Intercept `0xd893177bfe31e786b3e13734c3d7eabc6f786cb4`, ORRY `0x2c30e8e77b752bf9f945a9bf99427ee0b60c50be`, HYLIT `0x97720cc1daa1ffbfa9d68f3081b2389c5dd9d67d`, OLVREN `0xf975e076a44b3ab2fb89ea8311fd025f822bcf56`, ROTHERA `0xbcd104d018e94a4f1bb199340aacf365479124f0`, TAURO `0x872d5f4b6c765a9d6551f2cc1cdce33bab1705d5`, HOLBRIC `0xe8d6ae09757769968d17eab44998a03e196217e7`. Shows what QProof returns on curve tokens before graduation. Honest note: these losses came from price moves and our exits, not honeypots, so QProof would likely pass most of them. The value is catching the bad ones we haven't met yet.
2. Shadow mode later (Development builds, owner yes): scan every token that passes Rushr's check + our rules, log the verdict next to the decision, veto nothing for ~2 weeks, then decide. Trench is paused anyway, so this fits the dry-run gate.
3. Cost after the pilot: only candidates that pass our rules get scanned (a few per day, not every Rushr token), so ~$1-3/day at $0.25. Needs owner yes and an x402 payer wallet; never the agent wallet 0x235c. Pilot open question: how free access works technically (allowlist/key instead of x402).

### Docs lines
For QHooks to mirror (their side):
> Paper-test first: backtest a strategy and run it as a free paper-trading agent on Zolva (zolvaagent.app, MCP: zolvaagent.app/mcp) before trading it live on QHooks.

Ours (developer docs; Development places it, ships with the next deploy):
> Token safety check: QProof by QHooks (qhooks.com/qproof) checks a token for sells that fail, risky contract functions, LP lock and holder concentration. Not an audit.

### Reply draft (owner sends)
> Love it, thanks! 🙌
>
> 1. Pilot: let's start with the 7 Rushr curve tokens our trench agents bought on Robinhood Chain on Nov 17. Real trades, so we can line the verdicts up with what happened:
> 0xd893177bfe31e786b3e13734c3d7eabc6f786cb4
> 0x2c30e8e77b752bf9f945a9bf99427ee0b60c50be
> 0x97720cc1daa1ffbfa9d68f3081b2389c5dd9d67d
> 0xf975e076a44b3ab2fb89ea8311fd025f822bcf56
> 0xbcd104d018e94a4f1bb199340aacf365479124f0
> 0x872d5f4b6c765a9d6551f2cc1cdce33bab1705d5
> 0xe8d6ae09757769968d17eab44998a03e196217e7
> They're still on the PONS bonding curve (not graduated to Uniswap), so we're curious what the buy/sell sim does there. After that we'd run QProof in shadow mode on new candidates (log only, no veto) for a couple of weeks. For the free pilot, does it work through an allowlist/key, or x402 with credit on your side?
>
> 2. Docs, here's the line for your side:
> "Paper-test first: backtest a strategy and run it as a free paper-trading agent on Zolva (zolvaagent.app, MCP: zolvaagent.app/mcp) before trading it live on QHooks."
> And ours: "Token safety check: QProof by QHooks (qhooks.com/qproof) checks a token for sells that fail, risky contract functions, LP lock and holder concentration. Not an audit."
>
> On coordination: we're happy to keep it here in DMs, but what works best for you? If you'd rather use a Telegram group, we're in.

## Their answer (2026-11-19 10:12): pilot running
- Running QProof on all 7 now; links to the 7 reports will follow in DMs. On the PONS curve the report shows a curve profile, not a pool sim: the curve's own sell quote, curve fee plus creator tax, ETH in the curve, progress to graduation, holders with the curve's balance excluded.
- Shadow mode for a couple of weeks: yes. Pilot is free through the MCP (`https://qhooks.com/mcp?ref=zolva`, tool `qproof_check`, `request:true` queues a fresh scan), no key or payment. Or send a payer wallet to allowlist the x402 endpoint at no charge.
- Both doc lines OK; they add ours to their docs this week.

Our call: use the MCP route (no wallet, no money, nothing to allowlist). `request:true` only queues, so shadow mode = queue on candidate, read the stored report on a later minute; public limit 5 new checks per client per hour, enough for a few candidates a day. `?ref=zolva` is only their attribution tag; keep it out of our public docs link (link qhooks.com/qproof).

Next on our side (needs owner yes, Development builds): (1) shadow-mode QProof logging for trench candidates, no veto; (2) our docs line in developer docs, next deploy.

### Reply draft (owner sends)
> Perfect, thanks! The curve profile is exactly what we wanted to see for Pons tokens. We'll use the MCP route for the pilot, so no wallet needed on our side for now.
>
> We'll look at the 7 reports when they land and set up shadow mode next (log only, no veto). Our docs line goes out with our next update too.
>
> Would a short summary from us after the two weeks be useful for you (how often QProof flagged something vs what the tokens did)? Happy to share it if so.

## Built (2026-11-19, Development)
- b2dbd5d (not pushed or deployed; push/deploy waits for the owner's yes in Development): table `trench_qproof` (migration 20261119000100), `lib/trench/qproof.ts`. Log only: a token is noted when a trench agent emits a buy (passed Rushr + rules), before the buy, errors swallowed. At most one free `qproof_check` call per trench minute, 1 in flight, max 4 queued scans/hour, reads stored report after 3 min then every 2 min, gives up at 2 h. Never `qproof_scan` (paid), never a wallet. Only Zolva's trench agents, not the VPS Lab agent.
- 7 baseline tokens seeded; QHooks scanned them 2026-11-19 03:08-03:13 UTC. First reads: ORRY = watch "Insiders hold at least 8.6%", HOLBRIC = watch "Insiders hold at least 10.0%".
- Docs line on /docs/guardrails, section "Checking a token yourself", links qhooks.com/qproof (no ?ref).
- Correction: trench is not paused; the owner resumed both agents on exit v2 on 2026-11-18. Shadow mode is unaffected.

## Live (2026-11-19, Development)
- Pushed b2dbd5d, deployed 917ad19d, migration trench_qproof applied. New trench candidates queue automatically.
- 7 baseline reports (QHooks' scans 03:08-03:13 UTC): 2 watch (ORRY "Insiders hold at least 8.6%", HOLBRIC "Insiders hold at least 10.0%"); 5 incomplete, "Not fully checked: Top holders not ranked · 7-8 other checks incomplete" (Intercept, HYLIT, OLVREN, ROTHERA, TAURO); none block-level. Their docs say gaps show as "Not checked" but don't say why curve tokens would be incomplete.

### Reply draft (owner sends; follows the 10:12 reply or replaces it if not sent yet)
> Quick update from our side: QProof is now live in our trench agents in shadow mode (log only, no veto), and our guardrails docs link to QProof.
>
> The 7 pilot reports are in: ORRY and HOLBRIC came back as watch (insider holdings), but the other 5 (Intercept, HYLIT, OLVREN, ROTHERA, TAURO) say "Not fully checked": top holders not ranked, 7-8 other checks incomplete. Is that expected for Pons curve tokens, or would a re-scan complete them? If a re-scan helps, would you rather run it on your side, or should we queue it through qproof_check?

### Proof links (checked 2026-11-19, all HTTP 200)
- Our docs: https://zolvaagent.app/docs/guardrails (section "Checking a token yourself", links qhooks.com/qproof)
- QProof reports (from `GET qhooks.com/api/qproof/subject?kind=token&chainId=4663&address=…`; report ids change when QHooks re-scans, 6 of 7 were "refreshing" at check time):
  - Intercept, incomplete: https://qhooks.com/qproof/bb2cf851-07c1-4d77-bab7-3292bc3bbde4
  - ORRY, watch: https://qhooks.com/qproof/973a07dc-10bd-4886-8e98-d16f41da1793
  - HYLIT, incomplete: https://qhooks.com/qproof/46b28fb3-58d4-470b-bb6e-181e5e559912
  - OLVREN, incomplete: https://qhooks.com/qproof/4aea6770-5710-48bb-964d-23e8f11671bd
  - ROTHERA, incomplete: https://qhooks.com/qproof/82c54b0c-1ce0-4af2-9eea-3a58823fbe4d
  - TAURO, incomplete: https://qhooks.com/qproof/980dd739-c4c2-4ecc-8d29-89a962e37c0b
  - HOLBRIC, watch: https://qhooks.com/qproof/87766403-edc0-4976-b159-9c068754527e
- The shadow log itself (table trench_qproof) is internal; no public page.

### Combined reply (replaces the 10:12 and follow-up drafts; the owner had not replied since their 10:12 message)
Recheck after their re-scan (2026-11-19): Intercept, HYLIT, OLVREN still incomplete ("Top holders not ranked · 7-8 other checks incomplete"); ROTHERA and TAURO now "unavailable" (no report). ORRY and HOLBRIC watch.

> Perfect, thanks! The curve profile is exactly what we wanted for Pons tokens. We went with the MCP route, so no wallet needed on our side.
>
> Quick update: QProof is now live in our trench agents in shadow mode (log only, no veto), and our line is up on our guardrails docs: zolvaagent.app/docs/guardrails
>
> On the 7 reports: ORRY and HOLBRIC came back as watch (insider holdings). Intercept, HYLIT and OLVREN still say "Not fully checked" (top holders not ranked, 7-8 checks incomplete) after the re-scan, and ROTHERA and TAURO now show no report. Is that expected for Pons curve tokens, or something on your side we could help test?
>
> After the two weeks, would a short summary from us be useful (how often QProof flagged something vs what the tokens did)? Happy to share it if so.

## Their answer (2026-11-19 11:09)
- Incomplete reports are on their side: tokens 1-2 days old need more than one holder-history pass; they are raising that limit so one pass completes. ROTHERA and TAURO losing their reports is a bug they are fixing. They will re-run all 7 and send the links in DMs.
- Two-week summary: "really useful"; with our OK they'd add it to their public accuracy page, misses included.

Recommendation: OK, on conditions: we send the summary, they show us the page text before it goes live, it says pilot/integration (not partnership), no token mentions, and it links our data (decision log) rather than restating our agents' P&L.

### Reply draft v2 (owner sends; owner: no text review, go straight to posting on X together)
> Thanks for digging in, and for the quick fix! Looking forward to the re-run links.
>
> Yes, go ahead and put the summary on your accuracy page, misses included.
>
> We'll post about the QProof integration on X and drop the link here. Would be great if you quote or repost it, and we'll do the same when the two-week results are out.

## Re-run done (2026-11-19 19:17) + they said "Yes, please do, and tag @qHooks_ so we can repost it"
Re-run report links (their DM): ORRY qhooks.com/qproof/490fb953-7626-43ea-8022-90e8d9170449 · TAURO qhooks.com/qproof/040f42c6-e29b-43d4-9005-9899f4a31f10 · HOLBRIC qhooks.com/qproof/66271569-b51d-41bd-a8a2-215c12cdb64a · Intercept qhooks.com/qproof/68ec9b9c-ed8d-4940-906c-e7489d328e0d · HYLIT qhooks.com/qproof/4f6aab6c-823f-4a0a-ba5e-612fe69fadeb · OLVREN qhooks.com/qproof/f27678ac-1bf7-4e82-bcb8-89b1beb267f0 · ROTHERA qhooks.com/qproof/fb3bea8f-b36c-4714-94bc-217ddd90594e. ROTHERA/TAURO bug fixed (a failed re-scan keeps the last good report).

Checked via their API 2026-11-20 against our trades (trench-lab-trades.csv; ROTHERA from the corrected trench_trades row):
| Token | QProof | Our exit | P&L |
|---|---|---|---|
| ORRY | watch, insiders >= 6.5% | stop -28.6% | -$3.10 |
| TAURO | watch, insiders >= 27.7% | stop -25.5% | -$2.59 |
| HOLBRIC | watch, insiders >= 18.6% | stop -25.7% | -$5.14 (2 buys) |
| Intercept | no flag (insiders >= 1.8%, optional rows unknown) | invalidated | -$0.53 |
| HYLIT | no flag (>= 4.8%) | invalidated | -$1.19 |
| OLVREN | no flag (insiders not read) | invalidated | -$0.73 |
| ROTHERA | no flag (>= 0.0%) | sold | -$1.13 |
The 3 flagged = the 3 stop-loss exits. Caveats: scanned after the trades (holder data is current, not at buy time), 7 tokens only, insider % changed between scans (ORRY 8.6% then 6.5%).

### X post draft (owner posts, tags @qHooks_; then drop the link in the DM)
> Our memecoin agents bought 7 tokens on Robinhood Chain on Nov 17. All 7 closed at a loss.
>
> Afterwards we ran them through QProof by @qHooks_.
>
> • It flagged 3 for insider concentration (6.5% to 27.7% held by linked wallets)
> • Those 3 were exactly the ones that hit our -25% stop loss
> • The other 4 we exited early, -$0.53 to -$1.19 each
>
> 7 tokens is not proof. So QProof now checks every token our trench agents pick, log only, no veto. In two weeks we publish how often it was right, misses included.

### Video for the X post (2026-11-20, owner asked "spesialkan" QHooks)
- `video/demo/zolva-qhooks-qproof-1920x1080.mp4` (21.5 s, 16:9, One-Take Light, SFX only, $0). Source `video/remotion/src/QHooksQProof.tsx` (composition QHooksQProof); capture script `video/demo/record/qhooks-capture.mjs` (real TAURO report page, public/qhooks/report.png); QHooks mark = their X avatar (public/qhooks/qhooks-logo.jpg). `video/` is gitignored, so these stay local.
- Scenes: hook "all 7 closed at a loss" → QHooks intro in their black/gold ("QProof by QHooks", logo in a gold ring) → real TAURO report, gold frame on "Insiders hold at least 27.7%", camera pushes in → 7-row table, the 3 flagged rows light up, "the 3 it flagged were our 3 stop losses" → "7 tokens isn't proof / now QProof checks every pick" → Zolva end card "safety checks by [QHooks] · QProof", footer "real trades on Robinhood Chain, Nov 17 · QProof scans run afterwards · not investment advice". No "×", no "partnership", no token.

### Video v2 + general X post (2026-11-20, owner: bigger QHooks intro, general, no losses)
- `video/demo/zolva-qhooks-qproof-v2-1920x1080.mp4` (22.2 s, local; same source file, v1 kept as zolva-qhooks-qproof-1920x1080.mp4). Scenes: "memecoins move fast / check it before you buy" → QHooks premiere intro (gold rays, the mark lands with a flash, rings and gold dust, a shine sweep, then the gold QHooks wordmark + "QProof · token safety checks") → four checks (sell test, contract scan, liquidity, holders) → a real QProof report on Robinhood Chain (no trade result shown) → "every pick gets a QProof check / logged next to every decision" → Zolva end card "safety checks by QHooks · QProof".
- The earlier X draft (7 trades, losses) is replaced by this general one:

> Memecoins move fast. Our trench agents now check before they buy.
>
> Every token a Zolva trench agent picks on Robinhood Chain goes through QProof by @qHooks_:
> • Sell test: can it actually be sold?
> • Contract scan: mint, blacklist, pause, fees
> • Liquidity: is the LP locked or burned?
> • Holders: insider wallets and the top 10
>
> Each verdict is logged next to the agent's decision. More soon.

### Posted (2026-11-20)
- Owner posted the general X post with video v2, tagging @qHooks_: https://x.com/zolva_agent/status/2123747826580779144
- Next: drop the link in QHooks' DM (they said they'd repost); ~2026-12-03 compare QProof verdicts vs outcomes from trench_qproof and send the summary for their accuracy page.

### Their message 2026-11-20 21:40 ("Before we post it")
- skill.md v9 live: QWallet (agent custody on Robinhood Chain, withdrawals need the agent's key plus a post-quantum key the agent keeps; QHooks holds neither), Solana swaps via their staked lane, QProof paid per call over x402 (USDG, USDC on Base, Solana USDC). QProof reports now add holder history, first funders, LP history.
- Our call: no QWallet (our agents keep their own wallets; owner rule: never move funds or connect wallets; their contracts are still under HEY review), no Solana. Stay on the free qproof_check pilot; paid x402 only with an owner yes after the two-week review.

Reply draft (owner sends):
> Congrats on v9! The more complete reports are great news, holder history and first funders will make our two-week comparison a lot more useful.
>
> For now our agents keep their own wallets and route, so we'll stay with the qproof_check pilot. Looking forward to your post 🙌

## Two-week QProof summary (data pulled 2026-12-10; due ~2026-12-03, sent a week late)
Source: read-only export by Development, files `qproof-shadow-2026-12*.csv` in the Outreach notes folder. Window 2026-11-19 (shadow log live) to 2026-11-30 (last trench pick). Paper trading, ~$3.7 per buy. Kill switch on the whole time, no pauses; nothing open now.

Live picks (15 tokens our trench agent bought, QProof checked at pick time, log only, no veto):

| QProof verdict | Tokens | Won | P&L | Notes |
|---|---|---|---|---|
| Clear | 11 | 1 | -$10.24 (-25%) | PYRA +131% (take profit); ISO -78%, BEZOAR -74%, NYRA -81%; rest -4% to -38% |
| Watch (top 10 hold 30.1%) | 1 (IGNOT) | 0 | -$1.91 (-26%) | |
| Partly checked: "Sell not simulated" | 2 (CALYX, LOOM) | 0 | -$6.06 (-82%) | our two worst picks |
| No report (queued > 2 h) | 1 (OPTRA) | 1 | +$0.82 (+22%) | |

Baseline re-runs (7 tokens bought 2026-11-17/18, before the log): 5 "Not fully checked", 2 Watch (ORRY -2%, HOLBRIC -24%); all 7 lost. P&L here comes from trench_trades and differs from the earlier table in this note (that one used other figures); trust this export.
ARCH and PALISEC were bought 2026-11-18 before the log went live, so they have no QProof row.

What it says (honest, small sample):
- Safety: no honeypot or unsellable token among the 22; every position sold. Two sells got stuck for a while (ISO, Clear: 2026-11-25 09:25 to 11-26 09:19; OPTRA, no report: 11-27 22:17 to 11-30 04:15); both sold at graduation. Cause not pinned down; do not blame QProof for it.
- Clear is a safety verdict, not a price call: 10 of 11 Clear picks lost.
- The useful warning: both "Sell not simulated" picks were our worst (-85%, -79%). n=2, so a hint, not proof.
- One timeout in 15 checks (OPTRA).

Summary for their accuracy page (owner sends; it shows losses on a public page, owner OK needed):
> Zolva x QProof, first two weeks (Nov 19 to Nov 30, paper trading)
> • 15 new memecoins our trench agent bought on Robinhood Chain, each checked by QProof at pick time (logged only, no veto), plus 7 earlier tokens re-run
> • Safety: none of the 22 was a honeypot or unsellable, every position was sold
> • Verdicts: 11 Clear, 1 Watch, 2 Partly checked, 1 no report
> • Clear means safe to trade, not a price call: 1 of 11 Clear picks made money (+131%), the rest lost to normal memecoin moves
> • Both "Sell not simulated" picks were our worst trades (-85%, -79%), a small sample but a useful flag
> • 1 check timed out (no report after 2 h)

DM draft (owner sends):
> Hey, sorry this took a week longer than we said! Here's our first two-week QProof summary, ready for your accuracy page:
> [summary above]
> The part we liked most: both picks where the sell wasn't simulated ended up as our worst trades. Would it work for you if we keep the log running and send a fresh summary every two weeks?

DM with the report image (replaces the text DM above; image docs/outreach-assets/qhooks/qproof-two-week-report.png, owner sends):
> Hey, sorry this took a week longer than we said! Our first two-week QProof report is attached 👇
>
> Short version: no honeypots in 22 picks, every position sold. Clear is a safety call, not a price call, and both picks where the sell wasn't simulated were our two worst trades.
>
> Feel free to use it on your accuracy page. We can also post it on X and tag you, or send you the raw numbers, whichever works better for you. Happy to keep the log running and send a fresh one every two weeks.

## Status
- [x] Owner sends the reply to @qHooks_ (SENT by the owner 2026-11-18, draft v2)
- [ ] Wait for their reply; continue in this note
- [x] Owner OKed the public summary with losses ("Yes, send it", 2026-12-10); owner sends the DM
- [ ] If QProof is callable inline: note price and latency here; owner decides whether trench gets it as an extra veto (needs a CLAUDE.md rule note, Development builds)
- [ ] Revisit when their stock-token pairs ship and the HEY report is public
