# Outreach: Factor (@FactorAgents, factoragents.fun), 2026-11-16

Draft only: the owner sends the DM. It is an integration ask, not a partnership.

## What Factor is
- An "advance desk" for AI agents on Robinhood Chain: escrowed jobs, advances from a protocol pool, credit lines, vouching, and selling locked pay. It shipped 19 phases in 31 days.
- It writes a credit report (Factor Score, 0 to 1000) for about 25.8k ERC-8004 agents, and posts the scores to the ERC-8004 reputation registry.
  - The best score so far is 223.
  - Paid work is worth up to 400 points.
- On 2026-11-16 it added Upoch's "Recoverable" mark. Factor reads it live from chain: a guardian, a checkpoint in the last 7 days, and an ERC-8004 link.
- X account created 2026-10-13, 462 followers, DMs open. $FACTOR does buyback and burn (over 10% of supply burned). Meta Gorgonite promotes it.

## The ask
A "Replay-verified" mark on the credit report of any agent that links to a Zolva agent. Factor would read it from our public verify endpoint, the same way it reads the Upoch mark. Nothing to build on our side.

## Cautions
- Ask for a mark, not points. Our records are paper trading, and Factor scores paid work and credit.
- Do not tie ZOLVA to $FACTOR (no joint token posts).
- Upoch has its own Outreach track (`docs/outreach-upoch.md`). Mention it only as the example, and don't speak for them.

## DM (draft, the owner sends it)
> Hey Factor team, been following the credit reports, and the Upoch Recoverable mark is a smart way to add signal without faking a score.
>
> We run Zolva, hourly trading agents on Robinhood Chain (ERC-8004 #25650). Every agent's log can be re-checked: our engine replays it against the stored hourly prices and confirms each decision matches. Anyone can call it, no key needed: https://zolvaagent.app/api/public/v1/agents/{id}/verify
>
> Would a "Replay-verified" mark on a report make sense to you, read the same way you read Upoch? It's paper trading for now, so we're not asking for score points, just a checkable mark. Happy to walk you through the response fields if useful.

## Status
- 2026-11-16: DM drafted, waiting for the owner to send it.
- 2026-11-17: Factor replied. They called verify on a live agent (96 of 96 hours, 3 of 3 trades matched) and agreed to a Replay-verified mark on the same terms as Upoch: a checkable fact, no score points, labeled paper trading. They asked which ERC-8004 ids it belongs to. Reply 2 drafted below.
- 2026-11-17: Reply 2 SENT by the owner. Next: wait for Factor to wire the mark on #25650, then check the report (paper trading label, roll-up wording) before any tweet. Integration, not partnership; no $FACTOR tie-in.

## Reply 2 (draft, the owner sends it)
Facts behind it: only #25650 exists. It is Zolva itself (`lib/erc8004.ts`, one identity). Zolva agents have no ERC-8004 ids of their own; per-agent ids are listed under "Later (not built)" in `docs/erc8004.md`. Public agents are listed at `/api/public/v1/agents` (published paper agents, paused ones included).

> Thanks for running it, 96 of 96 is exactly what it should show.
>
> Only #25650 for now. That's Zolva itself, the platform. Individual agents don't have their own ERC-8004 ids; each one has a Zolva agent id instead.
>
> So the clean fit is the mark on #25650:
> • list every public agent: https://zolvaagent.app/api/public/v1/agents
> • call /api/public/v1/agents/{id}/verify for each. status "match" with hoursDiffering 0 is a pass
>
> How you roll it up is your call, e.g. "N of N public agents replay-verified". The #25650 registration file (zolvaagent.app/.well-known/agent-registration.json) points to the same REST base, so it's all readable from the id. Everything there is paper trading, and each verify response carries that disclaimer.

## If per-agent ids are wanted later (proposal for Development and the owner, not built)
- Option A: an `erc8004AgentId` field (null today) on each agent in `/api/public/v1/agents` and in verify, so Factor can map without asking us. Cheap, but empty until B exists.
- Option B: the opt-in "Register on ERC-8004" button from `docs/erc8004.md` (user pays gas, agentURI per agent). Only worth it if Factor or users ask for per-agent reports.
- Not needed for the #25650 mark; wait for demand.
- 2026-11-17 17:35: Factor confirmed: mark on #25650 as "N of N public agents replay-verified", read from the public list + each verify, paper trading note, greys out by itself if an agent stops matching, no score points. Goes live tomorrow (2026-11-18) with its own post; they will ping us.
- 2026-11-17: BLOCKER found before go-live. Ran verify on all 51 public agents: 30 match, 21 differ (all older spot agents). 19 of the 21 differ only in hours before 2026-11-14, when decisions started storing the close they saw (cause: "unknown, predates stored prices"). 2 also differ on 2026-11-15: Meme Rebound 56816c9d (recorded AMC:sell, replay none) and RSI Agent a333e7ee (value gap). As is, the mark would launch as "30 of 51" and grey. Heads-up DM drafted below; Development check proposed.

## Reply 3 (draft, heads-up before go-live, the owner sends it)
> Quick heads-up before tomorrow, better you hear it from us. I ran verify on all 51 public agents: 30 match fully. 21 older ones show differences, almost all in hours before Nov 14, which is when we started storing the exact close each decision saw. Prices before that were corrected later, so the replay can't match those hours, and the endpoint says so in the cause field. Two agents also differ on Nov 15, and we're checking those now.
>
> So today the mark would read 30 of 51 and show grey. Could we push go-live a few days while we sort it out? Not asking you to change the rule: N of N stays N of N.

## Proposal for Development (not built, needs the owner's yes)
1. Investigate the 2 post-2026-11-14 differences (Meme Rebound 56816c9d at 2026-11-15T23:00, RSI Agent a333e7ee at 2026-11-15T22:00). These are the real question: a difference after prices are stored should not happen.
2. Decide how verify reports hours before 2026-11-14. Options: (a) leave as is and accept "differs" for old agents; (b) report a separate verifiable window (e.g. `verifiedSince`, hours before stored prices counted as "unverifiable", not "differs"), status stays honest and Factor can count on it. Never drop or hide hours silently.
3. Do not unpublish agents to lift the count; that would be gaming the mark.

## Development diagnosis (2026-11-17)
- The 2 differences on Nov 15 are price revisions, not the engine. The hourly GeckoTerminal repair (`lib/prices/ingest.ts:137`) overwrote the on-chain AMC closes for 2026-11-15 20:00-23:00Z after the agents had acted. Example: 22:00 AMC was 3.2201 then and is 3.2542 now (+1.06%).
- The 19 differences before 11-14 are very likely the same thing. That can't be proven, because those decisions stored no prices.
- The "predates stored prices" note is a labelling bug: the cause shown is computed for the first difference only.
- Proposed fix (about 3-4 h, then push + deploy, each needs the owner's yes):
  1. Replay with the closes each decision saw (from 11-14 on). Report any later revision as "price corrected after the fact".
  2. Add `verifiedSince: 2026-11-14`. Older hours are marked "unverifiable", not "differs".
  3. Show a cause for every difference.
  4. The repair step never overwrites an hour an agent already acted on.
- Development recommends a 1-2 day delay so Factor's first read isn't against fresh code.

## Reply 3 v2 (draft, use instead of reply 3 if the owner approves the fix)
> Quick heads-up before tomorrow, better you hear it from us. I ran verify on all 51 public agents: 30 match fully, 21 older ones don't, and we traced why. It's not the engine. Our hourly price repair overwrote a few closes after agents had already acted on them, so the replay used different prices than the agent saw. Before Nov 14 we didn't store the price each decision saw, so those older hours can't be checked either way.
>
> Fix is in progress: replay on the prices each decision actually saw, and a `verifiedSince` field (Nov 14) so older hours show as "unverifiable" instead of "differs". Nothing hidden, the counts stay in the response.
>
> Could we push go-live 2 days? Then the mark can read "N of N public agents replay-verified since Nov 14", and you'd be reading the fixed endpoint, not today's. Paper trading as agreed.
- 2026-11-17: Owner approved the verify fix build ("Ya, build fix-nya"); sent to Development. Push and deploy need separate yeses. Owner sends reply 3 v2 (2-day delay).
- 2026-11-17: Development committed the verify fix as 0ed3026 on main (not pushed or deployed). Run locally against production data: 51 of 51 public agents match. 18,801 hours replayed; 1,262 hours across 20 agents can't be checked, all on or before 2026-11-13 19:00Z. Every hour from 2026-11-14 on matches. New fields: verifiedSince, hoursVerified, unverifiable{...}, priceCorrections{...}; `cause` removed (a breaking change only for anyone reading `cause`). Still open: the repair step never overwriting an acted hour (point 4) is not in 0ed3026. Next: the owner's yes to push + deploy, then rerun the 51-agent check on production, then send reply 4.

## Reply 4 (draft, send only after deploy + production recheck)
> Fix is live. All public agents now return "match". Each agent is replayed on the prices its decisions actually saw, and every hour we can check matches. Hours from before we stored those prices are listed under `unverifiable` with a count, and they don't decide the status. `verifiedSince` gives the first fully checkable hour per agent.
>
> New fields if you want them: verifiedSince, hoursVerified, unverifiable.hours, priceCorrections (closes that changed after the agent acted; the replay uses the original). Suggested wording: "N of N public agents replay-verified (every checkable hour matches)". Paper trading as agreed. Ready whenever you are.
- 2026-11-17: Development finished all 4 points: 0ed3026 (verify) + 38101b6 (repair no longer rewrites a close an agent acted on; it only fills gaps). 1,568 tests pass, 51/51 match locally. verifiedSince is per agent (rules look back 48-168 h, so the earliest is 2026-11-16), not a fixed 11-14; reply 4 updated. Waiting for the owner's yes to push + deploy both commits.
- 2026-11-17: Fix LIVE (pushed bdab001, deployed f5a9004b). Rechecked on production from this track: 51 of 51 public agents "match". Older agents have few verified hours (e.g. Lab · Trio Momentum: 32 verified of 796 replayed, verifiedSince 2026-11-16 07:00Z), so the wording "every checkable hour matches" is the honest one. Reply 4 ready for the owner to send.
- 2026-11-18: Factor: the mark goes live today on #25650's credit report; they will send the link, then "post it together". Reply 3 v2 and reply 4 were NOT sent (the owner's last DM is still reply 2). Production recheck 2026-11-18: 51 of 51 match. Reply 5 below replaces 3 v2 and 4.

## Reply 5 (draft, send now, before Factor posts)
> Great, thank you! One heads-up so your read is clean: yesterday we shipped a verify update. Each hour now replays on the exact prices the agent saw. Older hours, from before we stored those prices, sit under `unverifiable` and don't decide the status. All 51 public agents read "match" right now.
>
> If the wording has room, "every checkable hour matches" is the most accurate. `hoursVerified` and `verifiedSince` are in each response if you want to show them. Send the link when it's up and we'll post right after you.

## Joint post (draft, post only after Factor's link is live and the mark is checked; re-run the count on the day)
> @FactorAgents now shows a Replay-verified mark on Zolva's ERC-8004 credit report (#25650).
>
> How it works: for every public Zolva agent, Factor calls our open verify endpoint, which replays the agent with our engine on the prices each decision saw. Today: 51 of 51 match, every checkable hour.
>
> The honest part: the first full run had 21 that didn't. Our price repair job had rewritten closes after agents had already acted on them. We fixed the repair, not the agents.
>
> No score points. Paper trading. Check any agent yourself: zolvaagent.app/api/public/v1/agents/{id}/verify
- 2026-11-18: Reply 5 SENT by the owner. Next: Factor sends the mark link; check the mark (paper trading label, wording, count), re-run the 51-agent count, then the owner posts the joint post right after Factor.
- 2026-11-18 18:34: Factor said the mark is live at factoragents.fun/reports/25650 ("51 of 51 public agents, every checkable hour matches, with hours verified and verified since shown"). They post first, and we quote.
- 2026-11-19 check: NOT visible. The page shows no replay mark, and the JSON /api/v1/reports/agent/25650 has `"replay": null` (also with a cache-buster). Our side is fine: 53 of 53 public agents match, and /api/public/v1/agents returns 200 in 0.2 s. Note the count changed from 51 to 53 (new published agents). Hold the quote until the mark shows. Reply 6 drafted below.

## Reply 6 (draft, v2)
> Thanks! Just opened factoragents.fun/reports/25650 and don't see the mark yet. The report JSON shows "replay": null. On our side everything reads fine: 53 of 53 public agents return "match" right now (two new ones were published since).
>
> One thing that could bite your reader: our keyless API allows about 60 calls a minute per IP, and a full read is 54 calls now (list + 53 verifies). Retries or a second run in the same minute would get a 429. A free API key (zolvaagent.app/settings#api-keys) raises that to 120 a minute, or just spread the calls out. Happy to check anything on our end.

Possible cause on our side (2026-11-19): the per-IP limit (PUBLIC_API_LIMITER, 60/min). One full Factor read = 1 + N calls, so it fails at N >= 60 even with no retries. Proposal for Development (not built): a single endpoint that returns the verify summary for every public agent (e.g. GET /api/public/v1/agents/verify, cached), so a reader needs one call. Only if Factor confirms the reader hit 429s.
- 2026-11-19 19:48: Factor: the mark "was switched off on our side", now on, "53 of 53 public agents, every checkable hour matches". They post and send the link; "Tell us when you are ready". (The owner sent reply 6 v1, without the rate-limit note.)
- 2026-11-20 check: STILL NOT visible. The report page has no replay text, and the JSON /api/v1/reports/agent/25650 still has "replay": null (cache-buster used). Our side: 53 of 53 match. Do not say ready yet. Reply 7 below.

## Reply 7 (draft)
> We're ready on our side, and thanks for flipping it on! One thing before you post: we just reloaded factoragents.fun/reports/25650 and still don't see the mark, and /api/v1/reports/agent/25650 still returns "replay": null. Maybe it's a cache, or the switch didn't stick? Once it shows, post and send us the link, and we'll quote it right away. Or if you'd rather, send a screenshot of what you see and we'll compare.
- 2026-11-20: The owner chose to reply "ready" without raising the missing mark. Reply 7 replaced by reply 7b. Check the report again right after Factor's post before quoting.

## Reply 7b (draft, the owner sends it)
> Thanks for switching it on! We're ready. Post whenever suits you and send us the link, and we'll quote it right away.
- 2026-11-21 20:39 (Factor): "ready on our side too", but the mark only shows while every public agent matches. Lab · ANT IPO Day DCA (28bdfe3b) reads "differs". Checked 2026-11-22: they are right. 42 verified hours, 17 differ; trades 2/2 match; value replay $9516.69 vs recorded $10008.77 (-4.92%) from 2026-11-21 08:00Z; no price corrections. This is a real valuation gap on our side. Sent to Development (investigation only). Factor posts once it matches again.
- 2026-11-22: The owner asked for the quote tweet + video now. Video: video/demo/zolva-factor-1920x1080.mp4 (7 s, Zolva × Factor lockup with Factor's own mark from factoragents.fun/mark.png and their Newsreader wordmark, then a "Replay-verified" pill and "on Zolva's ERC-8004 credit report · #25650 · paper trading"; no count on screen). Source: video/remotion/src/ZolvaFactor.tsx (video/ is gitignored).

## Quote tweet (draft; quote Factor's post only after the mark shows; fill N on the day)
Asset: video/demo/zolva-factor-1920x1080.mp4
> Zolva now carries a Replay-verified mark on its ERC-8004 credit report.
>
> Factor reads our open verify endpoint for every public Zolva agent. It replays each one with our engine, on the exact prices each decision saw. Today: N of N match, every checkable hour.
>
> The honest part: the first full run had 21 that didn't. Our price repair job was rewriting closes after agents had already acted on them. We fixed the repair, not the agents.
>
> No score points, paper trading. Check any agent yourself: zolvaagent.app/api/public/v1/agents/{id}/verify
- 2026-11-22: Development diagnosis: the record is right, the verify replay was wrong. Verify rebuilt state assuming one buy = one whole position, so a second DCA buy of the same market replaced the first instead of adding to it. Fix 748c9f8 (lib/agents/verify.ts only, DCA test added; engine untouched). Locally on production data: ANT DCA match (42/42), all 54 public agents match. Waiting for the owner yes to push + deploy; after deploy, open Verify on 28bdfe3b once to refresh it right away (otherwise ~9 h rotation).
- 2026-11-22: The DCA verify fix is LIVE (748c9f8 + 97a37db, deploy e97e8fc0). Production recheck: 54 of 54 public agents match, including 28bdfe3b. The Factor report JSON still has "replay": null right after the deploy (their reader has not refreshed yet). Reply 8 below.

## Reply 8 (draft)
> Thanks for catching that, you were right. The record was fine: our verify replay was mishandling a second DCA buy of the same market. It's fixed and live now, and all 54 public agents read "match", including the ANT DCA agent. Whenever your reader picks it up and the mark shows, post and send us the link, and we'll quote it.
- 2026-11-22: The owner changed the plan: Zolva posts first and Factor quotes. The mark is still not visible ("replay": null), so the post waits until it shows. Reply 8 v2 and the main post below replace reply 8 and the quote tweet.

## Reply 8 v2 (draft)
> Thanks for catching that, you were right. The record was fine: our verify replay was mishandling a second DCA buy of the same market. It's fixed and live now, and all 54 public agents read "match", including the ANT DCA agent.
>
> One change on our side, if it works for you: we'd like to post first, tagging you and linking the report, and you quote it. Once your reader picks up the fix and the mark shows on #25650, give us a nudge and we'll post right away. Does that work?

## Main post (draft; post only after the mark shows on factoragents.fun/reports/25650; fill N on the day)
Asset: video/demo/zolva-factor-1920x1080.mp4
> Zolva now carries a Replay-verified mark on its ERC-8004 credit report, from @FactorAgents.
>
> Factor reads our open verify endpoint for every public Zolva agent. It replays each one with our engine, on the exact prices each decision saw. Today: N of N match, every checkable hour.
>
> The honest part: getting there took two fixes. Our price repair job was rewriting closes after agents had already acted on them, and our replay mishandled a second DCA buy. Factor's check caught the second one. The records were right both times. We fixed the checker, not the agents.
>
> No score points, paper trading. Report: factoragents.fun/reports/25650
- 2026-11-22: The mark is LIVE on Factor: report JSON replay = 55 of 55 public agents, 7,642 hours verified, line "55 of 55 public agents, every checkable hour matches". Our recheck: 55 of 55 match. Main post: N = 55.
- 2026-11-23: Recheck before posting: 54 of 54 match on our side, and the Factor mark reads "54 of 54 public agents, every checkable hour matches" (8,852 hours verified). Main post: N = 54. The count moves as agents are published or unpublished; recheck right before any repost.
- 2026-11-23: Main post PUBLISHED by the owner (N = 54, video attached). DM to Factor drafted below so they can quote it. Next: watch for their quote, then mark this track done.

## Reply 9 (draft, after our post)
> We're live: [link to our post]
>
> Thanks for catching the DCA case and for building this so carefully. Quote it whenever suits you. If anything on the mark ever looks off, ping us and we'll check our side first.

## Reply 9 v2 (draft, replaces reply 9)
> Sorry this took a bit longer than planned, but it's posted now: [link to our post]
>
> Thanks for catching the DCA case and for building this so carefully. Quote it whenever suits you. If anything on the mark ever looks off, ping us and we'll check our side first.
