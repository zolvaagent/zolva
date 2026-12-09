# Outreach: Nomad (agent migration tool on Robinhood Chain)

Checked 2026-11-16. Owner asked: "cek potensi kolaborasi dengan https://thenomad.website/". Draft only: the owner sends the DM.

## What Nomad is
- Site https://thenomad.website (docs at /docs, token at /docs/token, holder vote at /vote). X @thenomadlabs (created 2026-11-10, ~218 followers, blue check, can DM). Telegram linked from DexScreener only.
- A local-first CLI that moves an AI agent's setup (instructions, memory, skills, MCP server configs) between platforms: Claude Code, Codex CLI, Cursor, Windsurf, Cline, Gemini CLI, OpenClaw, Hermes, ElizaOS and more ("30+"). Preview, backup, rollback; nothing uploaded, no account. `npx thenomad`, MIT, has its own MCP server (`nomad mcp`, read-only by default).
- "Integrations" = adapters for third-party agent kits so their MCP/config moves across platforms. Robinhood Chain ones shipped: Priors (@priors_trade), Oak Agent Kit, Hedgehood (options agents on stock tokens). Also BrainChain (2026-11-16, "teaming up" post, ~1.8K views). They publicly pitched Rushr: "a rushr integration on nomad would be epic".
- Zolva is not supported yet.

## Traction
- npm `thenomad`: first published 2026-11-07, v0.5.0, 724 downloads in the week to 2026-11-15.
- GitHub kadiri-seer/nomad: created 2026-11-06, 0 stars, 7 open issues, pushed today. Owner account has 0 followers.
- X: launch post 2026-11-14 ~6.3K views; integration posts 0.5K to 2.1K views. Ships releases daily (0.4.0 security review, 0.4.1, 0.4.2 package verification).

## Token
- $NOMAD, CA `0x14c0a77e792f6c9818888630e95c50cf3b48c979` on Robinhood Chain, Uniswap v4 vs ETH. On 2026-11-16: ~$71K market cap, ~$21K liquidity, ~$56K 24h volume, +102% in 24h.
- Utility: holders vote (free, off-chain) on the next integration; builders of the winner get a $NOMAD bounty from a 2-of-2 Safe. Page says no buybacks, no staking, no revenue share. Supply and allocation not disclosed.

## Red flags / cautions
- Anonymous team, ~10 days old, micro-cap token that swings 100% a day. Some holder tweets are shill-style ("big plans... this one is a go").
- No listing fee or paid promo found. Integration is free; they build it.
- Their adapters handle API keys locally. Our key (`zk_...`) stays on the user's machine; fine, but any adapter must keep it out of logs. Ask to review their PR before they announce.
- Keep our side to "integration" / "supported in Nomad". No token talk, no price, no "partnership" (their posts say "teaming up"; we don't echo it unless agreed).

## Fit with Zolva
- **Small but real integration, near-zero cost.** Our MCP is one remote config (`{"type":"http","url":"https://zolvaagent.app/mcp","headers":{"Authorization":"Bearer zk_..."}}`), the easiest kind of adapter for them. A Zolva user could then move it between Claude Code, Cursor, Codex etc. in one command.
- Co-marketing: they announce every new integration on X (0.5K to 2K views, Robinhood Chain agent crowd: Priors, Hedgehood, Rushr). That's the main value.
- Not a listing directory, not a data buyer. Users are small; don't expect signups from it.

## Verdict
Worth a DM, low priority. They do the work, we get an X announcement in the Robinhood Chain agent scene. Don't spend money, don't touch the token.

## Cheapest real step
1. Owner DMs @thenomadlabs with the draft below.
2. If they build it: ask to see the adapter PR on github.com/kadiri-seer/nomad (key handling, correct URL `https://zolvaagent.app/mcp`), then X can quote their announcement.

## DM draft (owner sends)
> Hey Nomad team, nice pace on the integrations. Zolva here (zolvaagent.app): no-code paper-trading agents for Robinhood Chain stock tokens, ETH and BTC, every decision logged hourly. We have a remote MCP server (https://zolvaagent.app/mcp, on the official MCP Registry), one config, read-only without a key. Would be a quick adapter so people can carry Zolva across Claude Code, Cursor, Codex etc. Open to it? Happy to help test and share it when it's live.

Shorter:
> Hey! Zolva here (zolvaagent.app), paper-trading agents for Robinhood Chain stock tokens. Our MCP is one remote config (zolvaagent.app/mcp, on the MCP Registry). Up for a Nomad adapter? Happy to test it and share when it's live.

## Status
- [x] Owner sends the DM to @thenomadlabs (SENT by the owner 2026-11-16)
- [x] They replied (DM, Mon 2026-11-16 evening): open to Zolva support, they build the adapter, want our docs to map and test it, and propose both teams announce it when ready. Follow-up 2026-11-19: "are you still interested in this?" (we had not answered yet)
- [x] Owner sent the reply below (2026-11-19 10:04)
- [x] They opened the adapter PR 2026-11-19 13:30: https://github.com/kadiri-seer/nomad/pull/11 ("feat: move Zolva setups", branch feat/zolva, 4 commits, 18 tests). Reviewed below: good to ship
- [x] Owner sent the PR review reply (plus the X session's 22s video) 2026-11-19
- [x] Nomad 2026-11-19 18:13 local: both teams post our own announcement at the same time, 1 PM UTC, then quote each other's post. Day not stated
- [x] Owner chose today, 2026-11-19 1 PM UTC; the timing reply below was not needed. Drafts: docs/x/tweets-3.md P108b (main, video video/demo/zolva-nomad-move-1920x1080.mp4) and P108c (quote of Nomad). Check npm shows thenomad 0.7.1 before posting
- [x] Owner DM'd Nomad 2026-11-19, before 1 PM UTC: our post is scheduled for 1 PM UTC today; npm still shows thenomad 0.7.0; please merge PR #11 and publish 0.7.1 before then. The X session checked the 0.7.0 tarball: no Zolva code, so a new npm version is required
- [ ] At 1 PM UTC: if npm is still 0.7.0, the owner pulls the scheduled P108b (docs/x/tweets-3.md)
- [ ] Co-announcement: X drafts our post (brief sent to the X session 2026-11-19); the owner posts at 1 PM UTC (20:00 WIB), then quotes Nomad's post. Wording "Zolva support in Nomad" / "integration", not "partnership"

## Reply 2026-11-19 (owner sends)
> Hey, yes, very much, sorry for the slow reply! Everything you need:
> • MCP docs (every client's config, tool list): https://zolvaagent.app/docs/mcp
> • Server: https://zolvaagent.app/mcp, remote Streamable HTTP, nothing to install
> • No key = read-only tools. Optional key (free account, Settings > API keys, scoped, paper agents only) goes in the header: Authorization: Bearer zk_...
> • Overview for agents: https://zolvaagent.app/llms.txt, Public API: https://zolvaagent.app/docs/public-api
> One ask: keep the key out of logs and files where the client supports env vars/secrets (Codex bearer_token_env_var, VS Code inputs), and send us the PR before release so we can test it too. Happy to announce together when it's live.

Facts behind the reply (checked 2026-11-19): /docs/mcp, /llms.txt and /docs/public-api return 200; /mcp is up (406 to a plain GET, as expected for MCP). Docs cover Claude Code, Claude Desktop (via mcp-remote, key in an env value because of a Windows quoting issue), Cursor, VS Code, Codex, Hermes.
- [ ] If they build it: review the adapter PR before they announce

## PR #11 review (2026-11-19, code read, not run)
What it does: recognises only `https://zolvaagent.app/mcp` (https, default port, no user info); anything else, `www.` included, moves as an ordinary server. The key is never copied: the destination reads it from `ZOLVA_KEY` (Codex `bearer_token_env_var`, `Bearer ${ZOLVA_KEY}` in Claude Code / Gemini CLI / Hermes, `${env:ZOLVA_KEY}` in Cursor, a printed `openclaw config set` step for OpenClaw). Keyless stays keyless. A `zk_` key pasted into notes or instructions is redacted (new secret rule). Their check script calls our live `/mcp` keyless (initialize, tools/list, one wrong-key call), no tool calls, fake key only.

Checked against our code, all correct:
- Key shape `zk_` + 43 base64url (lib/api-keys/keys.ts KEY_PATTERN).
- Scopes read:private, compute, ai, agents:write, live:stop; new keys default to read:private + compute (keys.ts).
- Seven keyless tools incl. get_consensus and verify_agent (lib/public-api/tools.ts).
- Wrong or empty key is a 401 (app/mcp/route.ts), so an unset `ZOLVA_KEY` breaks the keyless tools too. Their preview warns about it and says to drop the key setting for keyless use. Fine.

Owner chose to skip the guide wording ask. Not checked by them: keyed tools with a real key. Same header our docs use, so low risk; the owner can try it after release with a key that has only the default scopes.

Not done: we did not run their code (it is third-party; `pnpm install` would run their dependencies). Ask the owner before running it here.

### Reply (owner sends)
> Went through the PR, really clean work. Key shape, scopes, the seven keyless tools and the 401 on a wrong key all match our server, and keeping the key in ZOLVA_KEY is exactly what we hoped for. Good to ship from our side.
> For the announcement, we can post the same day as your release and quote yours, or line up both posts at a set time. What works best for you?

## Timing reply 2026-11-19 (owner sends)
At 11:16 UTC on 2026-11-19: PR #11 still open (not merged), npm `thenomad` latest is 0.7.0 (the PR bumps to 0.7.1). 1 PM UTC today is under 2 hours away, so ask which day.
> Sounds good, 1 PM UTC works for us. Today or tomorrow (Nov 20)? Tomorrow gives us time to try 0.7.1 once it's on npm, but we're fine with today if you're ready. Either way, ping us when it's published and we'll post and quote yours.

## Launch 2026-11-19
- Nomad posted at 13:00 UTC: https://x.com/thenomadlabs/status/2123401149084553260 ("Zolva is now integrated into Nomad", video). PR #11 merged 12:24 UTC; npm thenomad 0.7.1 is live (checked 2026-11-20).

### Quote of Nomad's post (owner posts)
> Your Zolva setup now moves with you. One command takes our MCP from Claude Code to Codex, Cursor or Gemini CLI, and the key stays in ZOLVA_KEY, never in a config file.
> We read the adapter before it shipped. Clean work, @thenomadlabs.

Shorter:
> We read this adapter line by line before release. Key stays in ZOLVA_KEY, keyless setups stay keyless. Thanks @thenomadlabs.

## Nomad AI pitch (DM, 2026-11-23 17:27 WIB / 10:27 UTC)
They launch "Nomad AI" (Nomad's own native agents) today at 15:00 UTC (22:00 WIB) and say those agents would use Zolva every day. They want to "extend our partnership beyond the existing integration". Their list of what Zolva gets: build/backtest/run agents for stocks, ETFs, crypto; paper or real-money runs with public decisions; read-only market, activity and consensus tools; scoped API key tools; daily usage and exposure; recurring usage; "opportunities to provide sponsored credits"; agent bounties they will launch to drive usage. Ask: quote-tweet their Nomad AI launch at 15:00 UTC.

Checked:
- Items 1, 3 and 4 are our existing features, restated. Item 2 is wrong for them: through MCP/API an agent only runs paper. Real money is invite-only, set up in the browser, and the only real-money MCP tool is pause_live_agent.
- Limits that apply if Nomad AI runs on one key: 120 requests/min, 30 writes/min per key, max 5 keys per account (lib/public-api/limits.ts, lib/api-keys/keys.ts). Many agents on one account would also all show as one owner if published.
- "Sponsored credits" = we pay for their agents' usage (AI credits). That costs us money; owner decides. Nothing in their message says what they offer in return beyond exposure.
- Context on X (2026-11-22/23): $NOMAD is in a "TeamConnect" group of token projects cross-promoting each other ($ODD, $OOBE, $MEMORIA, $KOG); holder tweets like "only hold projects in my TeamConnect group". Their post: partnerships "wouldn't stop at integrations". So the ask is partly token marketing.

Verdict: quoting the launch is fine and cheap (factual, paper trading, no $NOMAD, no "partnership"). Hold on sponsored credits and bounties until they say how their agents use Zolva (users' own keys vs one Nomad account) and what exactly they propose. Don't let their benefit list (real-money runs) become our public claim.

### DM reply (owner sends)
> Love this, congrats on Nomad AI! Happy to quote the launch at 15:00 UTC.
> One fix before anything goes public: Zolva is paper trading only for now. Real money isn't live yet, we're still testing on paper, so please keep real-money runs out of the Nomad AI copy.
> Two questions so we can plan the rest: will Nomad AI agents use each user's own Zolva key, or one Nomad account? (A key does 120 requests and 30 writes a minute.) And for credits and bounties, what did you have in mind: amounts, and who pays what? We'd rather start with a small test run and grow it from real usage. Does that work for you?

Short version (owner's pick if skipping the questions):
> Love this, congrats on Nomad AI! Happy to quote the launch at 15:00 UTC. One fix: Zolva is paper trading only for now (real money isn't live yet, we're still testing on paper), so please keep real-money runs out of the copy. On credits and bounties, let's pick that up after the launch.

Owner 2026-11-23: real money is not live, Zolva is still testing on paper. Public wording: paper only for now.

### Quote of the Nomad AI launch (owner posts at 15:00 UTC, check their post first)
> Nomad AI agents can now build and backtest trading agents on Zolva, on paper, with every hourly decision public. Same MCP, same scoped keys.

Before posting: read their launch post. If it says Zolva runs real money for Nomad AI, or mentions $NOMAD price/holding, don't quote it as is; ask them to fix it first.

Status:
- [ ] Owner sends the DM reply
- [ ] Owner checks the launch post at 15:00 UTC, then quotes
- [ ] Credits/bounties: wait for their answer; any spend needs the owner's yes

## Co-sponsored bounty ask (DM, 2026-11-26 11:39 WIB)
Earlier: owner sent the short reply; Nomad AI went live 2026-11-23 (their post: "agents shouldn't be confined to the platforms they are created on"). Now they ask: launch a co-sponsored bounty alongside user-created Nomad AI agents, built around tasks agents complete through the Zolva integration, to drive usage and new users. Task, rewards and timeline to be agreed.

Take: OK to explore, but it costs us something, so the owner decides the budget. Risks: a pure usage bounty ("create an agent", "call the tool N times") gets farmed by bots and leaves junk paper agents on our leaderboard; a token-paid bounty pulls us into $NOMAD marketing. Better shape:
- Reward a result, not a click: publish a paper agent that beats simply holding its markets over 7 days. Anyone can check it with /api/public/v1/agents/{id}/verify, so it's hard to fake.
- Our side pays in Zolva AI credits (no cash, no token). Real cost is only the model calls winners use. Owner sets the cap.
- Small pilot first (a few winners, one week), then grow it if real users stay.

### DM reply (owner sends; fill the cap)
> Yes, we're open to it! One idea for the task: build and publish a Zolva paper agent through Nomad AI that beats simply holding its markets over 7 days. Anyone can check that with our verify endpoint, so it rewards real strategies, not spam. On our side we could put in Zolva AI credits for the winners (up to $[CAP] for a first round). Want to start with a one-week pilot and grow it from there? What works for you?

Status:
- [ ] Owner picks the credit cap (or says no) and sends the reply
- [ ] If agreed: Development checks how to grant credits to winners (ai_credits free_micro) before launch

## Robinhood brokerage angle (2026-12-09, passed on from the Developer docs session with the owner's OK)
Nomad's post on 2026-12-09 (https://x.com/thenomadlabs/status/2130543555621863599): Nomad agents now trade stocks in the user's Robinhood **Agentic account** through Robinhood's official tools. Robinhood sign-in happens on Robinhood. Users set a max per order and a number of orders per day, with optional approval in the Robinhood app. No Nomad fees.

Zolva does **not** build brokerage trading (Development's decision). The cheap angle: before a Nomad agent places a Robinhood order, it calls Zolva to test the idea (backtest over 30 days vs holding, validate_rules, get_consensus). Nomad already moves the Zolva MCP (PR #11), so no new integration is needed.

**Conflict to settle first (owner decides):** Robinhood Agentic Trading is US-only, while Zolva is closed to US persons. backtest and validate_rules need a key, which means a sign-up, so this angle mostly points US users at a sign-up we don't allow. Keyless tools (get_consensus, list_markets, get_market, verify_agent) are open to anyone.
- Option A: pitch only the keyless check ("what do Zolva's agents think about NVDA right now"), with no sign-ups.
- Option B: hold until Zolva's US stance changes.

### DM draft, option A (owner sends)
> Hey Nomad team, congrats on the Robinhood launch! Agents trading real stocks with per-order limits and approval in the Robinhood app is a big step, and it's nice that the password never touches Nomad.
>
> Since Nomad already carries our MCP, we've been thinking about where Zolva fits now that your agents trade on Robinhood. A trade is only as good as the idea behind it, and a quick second opinion before the order goes in is the cheapest guardrail there is.
>
> What we had in mind: before a Nomad agent places a stock order, it calls Zolva's get_consensus for that ticker. It's keyless, so nothing to set up, and it shows how Zolva's rule-based agents are positioned on the same stock right now (long, flat, how many agree). Your agent can weigh it, ignore it, or flag it to the user. One note so nobody is misled: our data comes from the Robinhood Chain stock tokens, hourly, which track the share price closely but are not the same thing.
>
> Would that be useful as an optional step in your agent templates? Happy to write the snippet.

## OpenTrade (2026-12-09 check)
Repo github.com/OpenTradeOSS/OpenTrade: 265 stars, last commit 2026-11-26 (one fix), before that 2026-10-26. Quiet for two weeks, and US-only Robinhood rails make the same US conflict. **Verdict: skip for now, re-check if they ship again.**
