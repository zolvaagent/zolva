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
- [ ] Owner sends the reply below
- [ ] Review their adapter PR (key handling, URL) before anyone announces
- [ ] Co-announcement: X drafts our post when the adapter ships; the owner posts. Wording "Zolva support in Nomad" / "integration", not "partnership"

## Reply 2026-11-19 (owner sends)
> Hey, yes, very much, sorry for the slow reply! Everything you need:
> • MCP docs (every client's config, tool list): https://zolvaagent.app/docs/mcp
> • Server: https://zolvaagent.app/mcp, remote Streamable HTTP, nothing to install
> • No key = read-only tools. Optional key (free account, Settings > API keys, scoped, paper agents only) goes in the header: Authorization: Bearer zk_...
> • Overview for agents: https://zolvaagent.app/llms.txt, Public API: https://zolvaagent.app/docs/public-api
> One ask: keep the key out of logs and files where the client supports env vars/secrets (Codex bearer_token_env_var, VS Code inputs), and send us the PR before release so we can test it too. Happy to announce together when it's live.

Facts behind the reply (checked 2026-11-19): /docs/mcp, /llms.txt and /docs/public-api return 200; /mcp is up (406 to a plain GET, as expected for MCP). Docs cover Claude Code, Claude Desktop (via mcp-remote, key in an env value because of a Windows quoting issue), Cursor, VS Code, Codex, Hermes.
- [ ] If they build it: review the adapter PR before they announce
