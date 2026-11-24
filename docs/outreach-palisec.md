# Outreach: Palisec (@palisecagents, palisec.tech), 2026-11-22

Inbound DM (still a message request). Draft only: the owner sends the reply. It is an integration ask, not a partnership.

## What Palisec is (checked 2026-11-22)
- A policy layer for AI agents on Robinhood Chain. An agent proposes a transaction, Palisec's policy engine says allow, deny or "needs approval", and only allowed ones get co-signed.
- Each agent account is a Safe v1.4.1 with 3 owners and threshold 2: the agent key, Palisec's co-signer, and a human recovery owner. Tightening a limit is instant; loosening waits 60 min. There is an emergency stop per org.
- Custody: the co-signer key is **server-held** by Palisec, one per network ("moving them into an attested enclave is on the roadmap"). They can't move funds alone (the agent key is also needed), but a compromised Palisec server plus a compromised agent key could.
- Mainnet (chain 4663): co-signer `0x628FdA166280b9E2C5E5FBD89fDDDaCe626d8ec7`. First mainnet execution 2026-11-18; first holder mandate 2026-11-20.
- Not found: source code (no GitHub link anywhere), audit ("Independent audit ... ROADMAP" on /security), who can upgrade or change Safe modules, team names, company or legal entity, contact email (contact is the X account only).
- Token: $PALISEC `0x1B4d04c8A67bf98BdF791EF928482bcB225d71AB`, launched on a third-party launchpad, "trades only on its launch curve". It's in their X bio. Pro limits need 5,000,000 $PALISEC held; mandate votes are weighted by $PALISEC (quorum 1,000).
- Pricing: 1,000 mainnet decisions per org per month free, then $5 per 1,000 (prepaid, USDG or ETH).
- Traction: no counts of agents, accounts or TVL. The demo mandate (/m/palisec-demo) has 3 voters of 600 each, all "for". Only named integration: Upoch (read-only, a recoverability rule). Zolva is not mentioned anywhere.
- Real API: base `palisec.tech/api/v1`, OpenAPI at `/api/v1/openapi.json`.
- X: account created 2026-11-16 (6 days old), 123 followers, 61 posts, likes mostly 3-7. Blue check (paid). Posts: launch receipts, a draft ERC ("Policy-Enforced Agent Accounts"), holder mandates, general agentic-finance takes.

### Red flags
- Very new (X 6 days, mainnet 4 days), anonymous, no audit, no public code, server-held co-signer key.
- Token-first: $PALISEC in the bio, token-weighted mandates, token-gated limits. A joint announcement would put Zolva next to a launch-curve token.
- Small inconsistency: /docs/detect names `0x375BdF5...8329` as the demo smart account; /m/palisec-demo lists `0x9aEC761...170c`.
- The DM says "your Pons agent tokens". Zolva has none (`/docs/token` lists agent tokens under "Coming later").
- No legal entity: nobody to hold to account if a co-sign goes wrong.

None of this blocks the read side (it's our public data anyway). All of it blocks custody changes for now.

## What our public side already gives them (checked 2026-11-22, no key needed)
- `GET /api/public/v1/agents`: every published paper agent, sorted best return first (the list position is the rank; there is no `rank` field). Fields include `returnPct`, `holdingReturnPct`, `vsHoldingPts`, `maxDrawdownPct`, `trades`, `hoursRun`, `createdAt`, `paper: true`, `url`. Cached 5 min.
- `GET /api/public/v1/agents/{id}`: the agent plus `equity` (hourly), `positions`, `trades` (at, market, side, quantity, price, costUsd, reason) and `decisions` for the last 24 hours (`decisionHours: 24`) with plain-word reasons.
- `GET /api/public/v1/agents/{id}/verify`: the engine replays every hour; `status`, `hoursVerified`, `verifiedSince`, `hoursDiffering`.
- MCP at `zolvaagent.app/mcp`, 5 read-only tools without a key (list_agents, get_agent, list_markets, get_market, recent_activity). Docs: `/docs/public-api`, `/docs/mcp`, `/docs/verify`.
- Keyless limit ~60 calls/min per IP; a free API key (zolvaagent.app/settings#api-keys) raises reads to 120/min.
- Gaps vs their ask: returns are **since the agent started**, not a rolling 30-day window (most agents are younger than 30 days anyway). Decision reasons are only the last 24 h; the full trade list is there, which is what a policy replay needs.

## Verdict per item

### Zolva in Palisec (they read us)
1. **Track record on Palisec agent pages: yes, they can do it today.** Public API, no key, no cost. Conditions: label it paper trading, link to the agent on Zolva, and read the rank from the list rather than invent one. Open question that their docs don't answer: how a Palisec agent gets linked to a Zolva agent. Zolva agents are built on Zolva, not on Palisec, so today the link is just a claim. Anyone could point their Palisec agent at our best agent. They need an ownership proof before showing it.
2. **"Proven on Zolva" unlocks higher limits: careful.** A paper record unlocking real-money limits is their call, but it must say paper trading, and the same ownership problem applies (copying a top agent's id would unlock limits). We don't endorse it as a safety signal.
3. **Replay a Palisec policy against an agent's trades: fine.** The `trades` array has what they need. Their tool, their claim.

### Palisec in Zolva (we use them)
1. **Live agents in a Palisec smart account: not now.** It changes custody and signing for real-money live and trench agents (today Privy server wallets, our own executor, Rushr builds). Unaudited, closed source, server-held co-signer, 4 days on mainnet, anonymous team. That's a Development + owner decision and a security review, not an outreach yes. Smallest honest first step, later: once they publish source and an audit, Development could try one small live agent on testnet (46630) in a Palisec Safe. No money, no mainnet.
2. **Holder mandates for "Pons agent tokens": not applicable.** We have no agent tokens. Also, their mandates are weighted by $PALISEC, which would be a token tie-in. No.
3. **"Enforced by Palisec" badge: only if item 1 ever happens.** The detection is clean (read from chain, no API), but no Zolva agent would pass it today.

### Joint announcement
Not now. Only once something is actually live and checked. At most: they post the read-side integration, labeled paper trading, and we decide then whether to quote. No token in our posts.

## Reply (draft, the owner sends it after accepting the request)
> Hey Palisec, thanks for reaching out, and for actually looking at the replay side.
>
> The read side you can start today, no key needed:
> • https://zolvaagent.app/api/public/v1/agents lists every public agent, best return first, with returnPct, vsHoldingPts and maxDrawdownPct
> • /api/public/v1/agents/{id} has the hourly equity, the full trade list and the last 24h of decisions with reasons
> • /api/public/v1/agents/{id}/verify replays the agent hour by hour
> • the same data is on our MCP: zolvaagent.app/mcp
> Docs: zolvaagent.app/docs/public-api. Keyless is about 60 calls/min per IP; a free key raises it.
>
> Two things on that side. We already run a few small real-money agents and that's where we're heading, but the public API lists the paper-trading agents only, so please label those records that way, especially for a "proven on Zolva" limit rule. And returns run since the agent started, not a fixed 30 days. How are you thinking of linking a Palisec agent to a Zolva agent? Today anyone could point at our top agent's id, so we'd want some ownership proof before a rank unlocks anything.
>
> On running our live agents in a Palisec account: interesting, and limits matter more as we grow real money. But it changes custody for funds that are live today, so it's not something we'd move on yet. Once your audit and the contract source are out, we'd be happy to try one agent on testnet first. Holder mandates don't fit for now: we don't have agent tokens.
>
> Happy to do a joint post once something is live on your side. Does starting with the read side work for you?

## Palisec reply 1 (2026-11-22 16:29, from the owner's screenshot; the custody paragraph is cut off at "Show more")
- Paper vs real: agreed. They will label Zolva records paper trading everywhere, including the "proven on Zolva" rule, and use since-start returns. If we later open real-money agents in the API, they will show those separately.
- Ownership: a link counts only when confirmed from both sides. The Zolva agent's owner signs a message naming the Palisec account, and the Palisec account declares the Zolva agent id on chain. "Happy to use your format."
- Custody: a Palisec account is a standard Safe, 3 owners (agent key, our recovery key, their co-signer), 2 to move. Palisec can never move funds alone, and we plus the agent key can always move everything out without them.
- New ask: show an "Enforced by Palisec" badge on our leaderboard now, for any agent whose wallet is a Palisec account (read-only check, /docs/detect, "the same one Upoch uses"). Joint announcement once "the testnet agent" is live.
- Not answered: audit and contract source (our condition for the testnet try).

### Assessment
- Paper labeling: done right. Nothing more to ask.
- Ownership: their signed-message idea doesn't work as is. Our public API doesn't publish owner wallets (and shouldn't), so Palisec can't check that the signer owns the Zolva agent. Better: the Zolva side of the link lives on Zolva. The owner pastes their Palisec account into the agent's settings, and the public API shows it (e.g. `links.palisec`). With their on-chain declaration that is two-sided, and no signatures. Small Development build (one optional field, validated as an address, shown in the API), **not built, needs the owner's yes**. Only worth building when a real Palisec agent wants the link.
- Custody: their correction is fair. Palisec alone can't move funds, and without them we can still exit. Our "changes custody" wording was too strong. The real cost is engineering: our live executor and per-agent Privy wallets would sign through a Safe plus their co-signer, and every trade would depend on their server being up. The co-signer still runs closed, unaudited policy code. Still a Development decision.
- Badge now: no Zolva agent wallet is a Palisec Safe today, so it would show on zero agents. Building it now = ad space, nothing to show. Add it when the first agent runs in one. "The same one Upoch uses" is not verified: their site says Palisec reads Upoch, not the reverse. Don't repeat that claim.
- Joint announcement on a testnet agent: our markets (token/USDG pools) are mainnet only, so a testnet agent could only do a dummy swap. Announcing that next to a launch-curve token is hype for $PALISEC, not for Zolva. Announce when something real ships: the link plus their read side live, or later a live Zolva agent running in a Palisec Safe.

## Reply 2 (draft, the owner sends it)
> Thanks, and you're right on custody, that was loose wording on our side. 2 of 3 with our own recovery key is a fair setup.
>
> Ownership: agreed it should be two-sided. One catch: we don't publish agent owners' wallets, so a signed message can't be checked against the Zolva agent. Simpler: the Zolva side lives on Zolva. The owner adds their Palisec account to the agent's settings, it shows in our public API next to the agent, and your side declares the Zolva id on chain. Both match = linked. We'd build that once the first Palisec agent wants a link. Does that work for you?
>
> Badge: happy to add it, but no Zolva agent runs in a Palisec account yet, so today it would show on nobody. We'll add it with the first one.
>
> Testnet: our markets live on mainnet pools, so a testnet agent would only prove plumbing. We'd rather start with the read side: once Zolva records and the links are live on your agent pages, that's a good moment for a joint post. Running our live agents through Palisec is something we can look at after that.

## Palisec reply 2 (2026-11-22 19:50)
- Agreed: the Zolva-side link plus their on-chain declaration. They build the read side now (Zolva records on their agent pages, labeled paper trading, returns since start, two-sided link check) and will ping us so we add the Palisec account field, then line up the joint post.
- Ask: a free API key, so their page refreshes don't hit the keyless limit.

### Assessment
- Keys are self-serve and free: sign in at zolvaagent.app, Settings → API keys (`/settings#api-keys`). 120 reads/min per key vs 60/min per IP keyless (`lib/public-api/limits.ts`).
- **Do not give them a key from our account.** A key acts for its owner: default scopes are `read:private` + `compute`, so ours would expose our private agents; other scopes could change our paper agents or stop our live ones. They make their own account; they only need the default scopes, and for public data even no scope matters.
- Our public list is cached 5 min (`TTL.agents = 300`), so polling faster gains nothing. Tell them.
- New build for Development when they ping (owner's yes needed): the `links.palisec` field (owner-set Palisec account per agent, shown in the public API). Small. Proposed spec above under "Assessment" of reply 1.

## Reply 3 (draft, the owner sends it)
> Great, sounds good. Keys are free and self-serve: sign in at zolvaagent.app, then Settings → API keys. A key gets 120 reads a minute (keyless is about 60 per IP), and the default scopes are all you need for the read side.
>
> One tip: the agent list is cached for 5 minutes on our side, so refreshing more often than that won't get you newer data. Ping us when your side is ready and we'll ship the Palisec account field.

## Palisec reply 3 (2026-11-24 00:58, from the owner's screenshot; condition 3 is cut off at "Show more")
- Their side of the link is live.
- What they read from us: on `GET /api/public/v1/agents/{id}`, inside `agent`, a new optional field `"palisecAccount": { "chainId": 4663, "address": "0x..." }`, set by the agent's owner on Zolva; null or absent = not set. They read it at most once per 5 min per agent, with their key.
- Our agent page: label "Palisec account", the address linked to palisec.tech/docs/detect, and a line like "Linked to a Palisec smart account: each side names the other. Trades shown here are paper trades on Zolva." They ask us not to suggest the agent's trades run through Palisec.
- Verified only when: (1) the Palisec account declares our agent id on chain, `setLink(keccak256("zolva"), "<agent id>")` on AgentLinks `0x737f1AcF46acE6d403977eB4944845fD251fC8C6` (readable with `linkOf`); (2) our `palisecAccount` names that account; (3) cut off.

### Assessment
- Fits what we agreed (two-sided, Zolva side lives on Zolva, paper label). Their copy is honest and even guards against overclaiming. Good.
- AgentLinks checked on chain 2026-11-24: bytecode exists, small, 3 functions, no proxy pattern seen. Not verified on Blockscout (API 404). Fine for a read.
- **The owner sent a key in the DM** (reply 3 went out as the "here's a key" version, not self-serve). Need to know which account made it. If it came from the main account with default scopes, it can read our private and real-money agents: revoke it and send one from an empty account with only `read:private`.
- Wording note: reply 1 said "we already run a few small real-money agents". The owner's rule since 2026-11-23 is "paper only for now" in outreach. Don't repeat the real-money line to Palisec.
- One addition worth making: our page shows "Linked" only when their on-chain `linkOf` returns this agent id, so an owner can't display an association Palisec never confirmed. Optional, Development's call.

### Development brief (not built, needs the owner's yes)
1. Agent settings (owner only): optional "Palisec account" address input. Validate as an EVM address, store checksummed, chainId fixed to 4663. Clearing it sets null.
2. Public API: `agent.palisecAccount = { chainId: 4663, address } | null` on `GET /api/public/v1/agents/{id}` (additive; list endpoint optional). Document it in /docs/public-api.
3. Agent page: label "Palisec account", the address linked to palisec.tech/docs/detect, and the line "Linked to a Palisec smart account: each side names the other. Trades shown here are paper trades on Zolva." Nothing implying trades run through Palisec.
4. Optional: show the line only when `linkOf` on AgentLinks `0x737f1AcF46acE6d403977eB4944845fD251fC8C6` returns this agent id (cache it); otherwise show "pending".
5. Tests for the validation and the API field. Push and deploy each need the owner's yes.

## Palisec reply 3, rest (from the owner's second screenshot)
- Condition 3: the account passes the public check at palisec.tech/docs/detect.
- Demo ask: set `palisecAccount = { chainId: 4663, address: 0x9aEC761B2F0FdA08C683e8388478C9A2F7C9170c }` on our house agent "Lab · Trio Mean Reversion" (`8a0ab89f-8224-4500-a346-eeda707dbea9`). That is their demo smart account (/m/palisec-demo); its on-chain declaration is tx `0x17f340536b4ecd12f812680c43c18322a358d19f336f2ae6ce449c1337197bd7`.
- They built a policy replay on our recorded trades: on that agent, a loss-limit policy would have allowed 21 of 36 trades and blocked 15, each with a reason. Once both sides match, their public page shows the record (paper trading, link back), then the joint post.

### Checked on chain and in our API (2026-11-24)
- The tx succeeded (status 1). It is a Safe `execTransaction` from `0x9aEC...170c` to AgentLinks calling `setLink(0x8e867b3e...781e, "8a0ab89f-8224-4500-a346-eeda707dbea9")`. `0x8e867b3e...781e` = keccak256("zolva") (computed with viem). The agent id is exactly our house agent's.
- `0x9aEC...170c` is a Safe with 3 owners and threshold 2; one owner is their mainnet co-signer `0x628FdA...8ec7`. So condition 3 looks right (modules and guard not checked).
- That earlier "inconsistent demo address" red flag is resolved: 0x9aEC is the demo agent's account.
- Our agent: by Zolva, active, 36 trades (matches their 36), return -5.91%, vs holding -0.21 pts, max drawdown 11.04%, started 2026-10-15.

### Assessment
- Fine to do. It's our own Lab agent, the label is neutral and honest, and it's the only way to demo the link before real Palisec users exist.
- Cost: our house agent shows "Palisec account" pointing at their demo Safe, whose limits are voted by $PALISEC holders. The line on our page stays neutral, and the joint post must not mention $PALISEC.
- Their "blocked 15 of 36" replay is their claim on their page. Before the joint post, check its wording: paper trades, "would have", and no claim that Palisec improved real returns.
- Order: Development builds the field (brief above, plus setting it on this agent), deploy, the owner sets it in the agent's settings, then we reply.

## Reply 4 (draft, send after the field is live and set)
> Done, the field is live. Lab · Trio Mean Reversion now names your demo account: GET /api/public/v1/agents/8a0ab89f-8224-4500-a346-eeda707dbea9 returns palisecAccount (cached 5 min), and it's documented on /docs/public-api.
>
> On our agent page the link shows as "Linked" only when your AgentLinks linkOf returns that agent id on chain, otherwise "Pending". Yours reads correctly, so both sides match.
>
> Send us your page link when it's up and we'll take a look before lining up the post. The policy replay is a nice touch: 15 of 36 blocked on a paper agent is a fun one to show.

## Palisec reply 4 (2026-11-24, ~05:05 UTC)
- Their page reads our field; the link shows on palisec.tech/m/palisec-demo ("Track record from Zolva").
- Joint post: first proposed Wed 2026-11-25 15:00 UTC, then asked for today, Mon 2026-11-24 17:30 UTC. Links only, no video (their demo page, our agent page, the on-chain declaration). They send their text beforehand so the wording matches.

### Their page checked (2026-11-24, fetched)
- "Track record from Zolva", label "Paper trading, virtual money". Linked to Lab · Trio Mean Reversion (our URL). "Each side names the other..." and "The Zolva agent's trades are paper trades on Zolva; they do not run through Palisec."
- Shows return since start -5.91%, vs holding +0.42 pts, worst drop 11.04%, 36 trades, "Zolva's replay check: Match, 190 hours verified", 5 recent decision lines, and our full disclaimer with "From Zolva's public API".
- No $PALISEC in the Zolva section (only in the mandate block above it). No partner wording. The "15 of 36 blocked" replay is not on the page.
- Verdict: clean, matches everything agreed.

### Timing
- 17:30 UTC today is 00:30 WIB for the owner, and the switch to "today" adds urgency for no reason we know of. Wed 15:00 UTC (22:00 WIB) was their own first proposal. Recommend Wed, after we've read their text.

## Reply 5 (draft, the owner sends it)
> Page looks great, the wording is exactly right. Today's a bit tight for us, could we keep your first slot, Wed Nov 25 at 15:00 UTC? Links only works. Send your text whenever it's ready and we'll send ours back so they line up.

## Reply 5b (use instead of reply 5; owner accepted today's slot)
> Page looks great, the wording is exactly right. Today at 17:30 UTC works for us, links only. Send your text when it's ready and we'll send ours back so they line up.

## Our joint post (draft, post only at the agreed time and after reading their text)
> Zolva track records are now live on agent pages at @palisecagents
>
> First one up: our Lab agent, down 5.91% and listed anyway.
>
> It's read straight from our public API, and the link is two-sided: they declared our agent id on chain, we name their account on ours.
>
> Trades stay paper trades on Zolva. Nothing runs through Palisec.
>
> Their page: palisec.tech/m/palisec-demo
> Our agent: zolvaagent.app/agents/8a0ab89f-8224-4500-a346-eeda707dbea9
> On chain: robinhoodchain.blockscout.com/tx/0x17f340536b4ecd12f812680c43c18322a358d19f336f2ae6ce449c1337197bd7

Notes: no $PALISEC, no "partnership". Re-check the agent's return on the day and update the number. If their post uses the "15 of 36 blocked" replay, it must say paper trades and "would have".

## Palisec's post text (received 2026-11-24, 13:39 owner time)
They OK'd our draft with no changes. They post at 17:30 UTC and quote ours. Their text, summarized: "Palisec × @zolva_agent"; Zolva publishes agents' records (every trade, reasons, hourly replay against the open-source engine), now shown on the agent's Palisec page; the link is proven from both sides; a Palisec policy can be replayed on an agent's recorded trades ("On Zolva's Lab agent, our demo policy would have allowed 21 of 36 trades and blocked 15, each with its reason"); an agent can start on smaller limits and unlock bigger ones once its Zolva record checks out; "Paper trading with virtual money: Zolva's records are labelled that way everywhere, and their trades don't run through Palisec." Links: their page, our agent, the tx.

### Check
- Paper trading line: yes. "Would have" on the replay: yes. No $PALISEC, no "partnership". Nothing runs through Palisec: said. Facts true (engine is open source: github.com/zolvaagent/zolva).
- "Palisec × @zolva_agent" is collab shorthand, not partnership wording. Acceptable.
- One small tweak worth asking: "once its Zolva **paper** record checks out". That bullet is about unlocking real-money limits, and it's the one place a reader could take a paper record as a real-money track record. Optional; the paper line right after covers it.

## DM before posting (draft, the owner sends it; replaces the earlier video line)
> Reads great, thanks. One tiny tweak if you're open to it: "once its Zolva paper record checks out" in the third arrow, since that one's about limits. All good otherwise.
>
> Heads-up: our post will carry a short 26-second video, with your logo next to ours (your own mark from palisec.tech, nothing redrawn). Here's a frame [attach]. OK to use? Happy to send the full clip first.

## DM before posting, final (owner: "cukup setujui saja"; replaces the draft above)
> Reads great, no changes from us. See you at 17:30 UTC. Our post carries a short clip with your logo next to ours, hope that's fine.

## Status
- 2026-11-24: Owner approves Palisec's text as is (no "paper record" tweak). Short approval DM final, with a one-line logo heads-up.
- 2026-11-24: Video ready from X: video/demo/zolva-palisec-link-1920x1080.mp4 (26 s, 16:9; logos, their Zolva section with $PALISEC cropped, the link, the tx, the paper line). Post drafted as P129 in docs/x/tweets-3.md. Palisec's post text received and checked (OK, one optional tweak). DM drafted asking OK for their logo + the tweak. Owner sends; post at 17:30 UTC only after Palisec OKs the logo (else post without the video).
- 2026-11-24: Owner asked for a video for the joint post with Palisec's logo; brief sent to X (zolva-x). Palisec agreed "links only, no video" for their side, so the owner tells them about our video + logo (line above). Deadline 17:30 UTC.
- 2026-11-24: Owner approved our joint post text (mention at the end of the headline line). Still to do: read Palisec's text, recheck -5.91% just before 17:30 UTC.
- 2026-11-24: Owner changed to Palisec's slot: Mon 2026-11-24 17:30 UTC (Tue 00:30 WIB). Reply 5b replaces reply 5. Agent rechecked: -5.91%, +0.42 pts vs holding, 36 trades, palisecAccount set. Next: read their text, send ours, recheck the number just before posting.
- 2026-11-24: Owner picked Wed 2026-11-25 15:00 UTC (22:00 WIB) and sends reply 5. Next: read Palisec's post text, send ours back, re-check the agent's return on the day.
- 2026-11-24: Palisec page checked, clean. They asked for a joint post today 17:30 UTC (first proposal Wed 15:00 UTC). Reply 5 (keep Wed) and our post drafted. Owner decides the time.
- 2026-11-24: Reply 4 SENT by the owner. Waiting for Palisec's page link.
- 2026-11-24: palisecAccount LIVE (Development commit 520eaf0, deploy 198605ea; owner set it on Lab · Trio Mean Reversion). Checked live from Outreach: API returns {"chainId":4663,"address":"0x9aEC761B2F0FdA08C683e8388478C9A2F7C9170c"}; agent page shows "Palisec account" and the agreed line; /docs/public-api documents it. Our page shows "Linked" only when linkOf on chain matches (else "Pending"). Reply 4 final, owner sends. Next: Palisec's page link; check its wording (paper trading, "would have", no $PALISEC) before the joint post.
- 2026-11-24: Owner: "Ya, kirim brief". Brief sent to Development (zolva-dev). Next: Development builds palisecAccount, owner's yes to push + deploy, owner sets it on Lab · Trio Mean Reversion, then send reply 4.
- 2026-11-24: Rest of reply 3 read: condition 3 = passes /docs/detect; demo ask = link our Lab · Trio Mean Reversion to their demo Safe 0x9aEC...170c. Their on-chain side checked and correct. Waiting for the owner's yes to send the brief (field + set on this agent) to Development. Reply 4 drafted for after it's live.
- 2026-11-24: Owner: the key sent to Palisec is from a dedicated empty account (safe, nothing to revoke).
- 2026-11-24: Palisec reply 3: their side of the link is live, field spec received (above). Waiting on the owner: (a) the cut-off condition 3, (b) which account the key in the DM came from, (c) yes to the Development brief.
- 2026-11-23: Owner chose reply 3 (self-serve key) and sends it. Option weighed and dropped: a read-only key from a separate empty Zolva account (never from the main account).
- 2026-11-22: Reply 2 SENT. Palisec agreed and is building the read side; asked for a free API key. Reply 3 drafted (self-serve key, not ours). Next: when they ping, Development builds `links.palisec` (owner's yes), then check their agent pages (paper label, since-start returns, link check) before the joint post.
- 2026-11-22: Palisec reply 1 assessed (above). Reply 2 drafted. Owner decides: send reply 2; and whether Development should build the `links.palisec` field when a real agent asks for it.
- 2026-11-22: Reply 2 NOT sent yet. Owner: don't ask partners for an external audit (Zolva has never had one either). Audit/source ask removed from reply 2; it now offers one small live Zolva agent through a Palisec account on mainnet as the real test (needs Development: executor + Privy wallets signing through a Safe). The "unaudited" points above stay as background facts, not as conditions.
- 2026-11-22: Owner: read-only first ("ya saya setuju dengan read only dulu"). Reply 2 no longer offers a live agent test; live agents through Palisec come after the read side is live.
- (earlier) Owner approved reply 2 as drafted ("Ya, kirim"); the owner sends it. Next: wait for Palisec on the link format and the audit/source timeline. No badge, link field or announcement until a real Palisec agent asks.
- 2026-11-22: Owner: fine to say we already run real-money agents and real money is the goal. Reply updated. Checked: `/api/public/v1/agents` lists only paper agents (55: 34 spot, 21 perps, all `paper: true`), so the read side still says paper trading.
- 2026-11-22: DM assessed and reply drafted. Waiting for the owner to accept the message request and send. Next: if they wire the read side, check their agent page (paper trading label, rank source, link to Zolva, ownership check) before any post. No custody, testnet or token step without Development and the owner.
