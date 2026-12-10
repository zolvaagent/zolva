# Orbio × Zolva (thread doc)

Orbio (@orbiodotso, about 11.5K followers, token migrated 2026-11-11): "the home of perpetual agents". One key and one CREDIT balance for models, tools and infra. Draft only: the owner sends every message.

Earlier history: `docs/outreach-round6-dms.md` (Orbio sections) and `docs/outreach-integration-candidates.md` (Round 6).

## Timeline
- 2026-12-09: the owner sent the v1 DM (no bridge), offering Zolva backtest and record check as tools in Orbio's catalogue.
- 2026-12-09 16:54: Orbio asked "are you already using Orbio?". The owner answered "Not yet, honestly".
- 2026-12-10: the owner sent a correction. We already pay in CREDIT through the Octio pilot (since Nov 30, x.com/octiohq/status/2127702763719016699). What we have not done is run our own model calls through Orbio.
- 2026-12-10 20:38 local: Orbio replied "let's chat on tg".

## Research (2026-12-10)
Sources: orbio.so/llms.txt, /developers/reference, /developers/authentication, /developers/docs, /pricing/models, and the live catalogue `GET https://api.orbio.so/api/v1/models?output_modalities=text` (463 models).

- **Inference:** OpenAI-compatible gateway at `https://api.orbio.so/api/v1` (`/chat/completions`), `Authorization: Bearer <key>`. Model ids are `vendor/model`, the same format as OpenRouter. Anthropic-shaped clients use `https://api.orbio.so/api`.
- **Our models are all there.** All 9 models in `lib/ai/models.ts` exist in Orbio's catalogue with the same ids, and all list `response_format` and `structured_outputs` (we call with a JSON schema). List prices match ours for 8 of them. DeepSeek V4.1 Flash differs: Orbio $0.12 in / $0.48 out per 1M tokens, our table $0.018 / $0.684 (check which is current before any switch).
- So on our side the switch is close to a base URL and key change in `lib/ai/openrouter.ts`. It is still a Development decision (see below).
- **Pricing:** 1 CREDIT = $1. The pricing page shows "input list" equal to "input ours" for models (no visible model markup). Tools are provider cost plus 10%, resource tools plus 15%.
- **Top-up:** CREDIT is activated to a wallet from USDG, ORBIO or ETH (order book, swap API or SDK `topUp`). No card top-up mentioned. Any CREDIT purchase is the owner's decision; never agent wallet 0x235c.
- **Not in their docs (fair to ask):** the cost of each chat call in the response body (we settle every call from OpenRouter's `usage.cost`), a per-key spend cap for chat (`max_cost` is documented only for tools), fallback or routing when a provider is down, streaming. Balance and usage: `GET https://api.orbio.so/api/v1/key`; each response carries `X-Orbio-Balance`.
- **MCP:** `https://www.orbio.so/api/mcp`, about 156 tools (web, chain reads, social, media, infra). Tool catalogue `GET /api/v1/tools`, calls `POST /api/v1/tools/{name}`. No public path for third parties to list their own tools was found.
- **Sign in with Orbio:** OAuth 2.1 apps at `/developers/apps`, scopes include `inference`. The app owner sets a fee of 0 to 100% on top of the user's spend, paid in USDG.
- **Their public pattern:** they thank projects that "build on Orbio", meaning model calls routed through Orbio and paid in CREDIT (BrainChain 12-07, hourly trading decisions; QHooks 12-08).

### What Zolva's AI does today (for the TG talk)
- AI co-pilot (`lib/agents/copilot-runner.ts`): may only veto a rule signal, once when a rule wants to trade. About 3,000 tokens in, 400 out per review.
- Studio strategy writer (`lib/ai/strategy-writer.ts`, Claude Haiku 5.5): turns a plain-English idea into rules that must pass our parser.
- Ask-an-agent (`lib/ai/ask-service.ts`, Claude Haiku 5.5).
- All go through OpenRouter today. Every call is claimed and settled in our database and paid from Zolva AI credits (`CLAUDE.md` rule). Any routing change must keep that.

## Drafts

### 1. X reply: move to Telegram (owner sends)
Fill in the owner's own TG handle. Never guess it. Gives ours and offers to message first, so it never stalls on who starts.
```
Sounds good! Ours is [OWNER'S TG HANDLE]. Or drop yours and we'll message you first, whichever's easier 🙌
```

### 2. Telegram: first message (owner sends; rewritten after go-live, replaces the earlier two drafts)
```
Hey, Zolva here, thanks for moving this over!

Quick update since we last talked: our Studio strategy writer now runs on Orbio. When someone describes a strategy in plain English, the model call that turns it into trading rules goes through your gateway and is paid in CREDIT. It went live today, and the cost each call reports matches our own numbers exactly, which made it easy to plug in.

Why it fits us: every AI call in Zolva is already metered and paid per call, so one key and one balance is how we think about it anyway. If it holds up over the next weeks, the AI co-pilot that reviews trades before they happen could be next.

A couple of other ideas, take or leave either:
1. Our backtest and record check as tools for Orbio agents, if that fits your catalogue. An agent could test a strategy on stock tokens, ETH or BTC before it trades, paid per call from its CREDIT.
2. Later on, Sign in with Orbio, so a Zolva user could pay their agent's AI from their own CREDIT. Just a thought for down the road.

One thing we couldn't find in the docs: is there a way to cap spend per key for chat completions?

If any of this is useful for you to share, feel free, and we're happy to send numbers once it's run for a week.
```

## Narratives (2026-12-11)
Post nothing until about a week of real calls, and preferably after Orbio replies on TG. Never "partnership"; say what actually runs on Orbio (the strategy writer), not "Zolva is built on Orbio" (co-pilot and Ask are still on OpenRouter).

### Our side (for Zolva's X)
1. **"Our agents run on CREDIT twice"** (lead): the data (Octio premium every hour since Nov 30) and the thinking (Studio strategy writer via Orbio) are both paid in CREDIT. It shows Orbio's "CREDIT pays for every thought" line from the user's side.
2. **One strategy costs $0.00056** (about 1,700 per dollar). Hook: writing a strategy is cheap, proving it works is the hard part, so lead into backtests.
3. Later, only if the co-pilot moves: "an AI that can only say no", real veto stories, each with a CREDIT receipt.

Draft for after a week (fill in real numbers):
```
Our agents pay for two things on Robinhood Chain, both in CREDIT:

the data: @octiohq premium, every hour since Nov 30
the thinking: every strategy written in Zolva Studio now runs through @orbiodotso

[N] strategies written so far. Total cost: $[X]. Writing a strategy is cheap. Proving it works is the hard part, so every one gets backtested next.
```

### Their side (what Orbio gets)
Honest: in dollars we are tiny. The value to them is story and proof.
- **A new use case: stocks.** "AI that writes tokenized-stock strategies on Robinhood Chain runs on Orbio." Their shout-outs so far cover BrainChain (trading decisions) and QHooks.
- **An ecosystem loop:** Zolva pays Octio in CREDIT and pays for its model calls in CREDIT. "Apps on Orbio paying other apps on Orbio" fits "home of perpetual agents".
- **Proof, not a promise:** we went live before asking for anything.
- Later and bigger for them: Sign in with Orbio turns Zolva users into Orbio users (user acquisition). The co-pilot move adds recurring hourly calls. Backtest as a tool adds a finance category (none seen among the ~12 of 156 tools we looked at). Ideas only, never promises.

Lines they could post:
- "Zolva's strategy writer now runs on Orbio, turning plain-English ideas into trading rules for tokenized stocks, paid in CREDIT."
- "Zolva → Octio → Orbio: agents paying agents, all in CREDIT."

Never ask them for a shout-out; the last line of the TG draft only leaves the door open.

## Notes for the owner
- Idea 1 is the one Orbio rewards publicly ("build on Orbio"), and it is our most credible fit. It is framed as an experiment on purpose: switching providers is a Development decision (cost, reliability, and the claim and settle rule).
- If they say yes to idea 1, the next step is a Development task, only with the owner's yes there: an Orbio key on the owner's account with a small CREDIT amount, behind a flag, strategy writer only, compare cost per call with OpenRouter for a week.
- Idea 2 needs their side: there is no public way to list third-party tools. Let them say how, if they want it.
- Idea 3 touches how AI is paid (today only from Zolva AI credits). Keep it as a thought, never a promise.

## Status
- 2026-12-10: drafted the X reply and the TG messages. Waiting for the owner to share their TG handle and send.
- 2026-12-10 23:25: the owner sent the X reply with our TG (@xkatowice) and the offer to message first. Waiting on Orbio's handle or their message on TG; then send TG messages 2 and 3.
- 2026-12-10: on the owner's go ("siapkan dulu, sampaikan ke development"), sent Development the prep for idea 1: an Orbio provider switch for the strategy writer only, off by default, claim/settle unchanged, retry on OpenRouter for 402/429/503, provider logged per call, check the DeepSeek V4.1 Flash price in our table. No key yet; buying CREDIT is the owner's call. No deploy without the owner's yes.
- 2026-12-10: Development built it (40b8a5e, local main, not pushed or deployed). Turn on with `ORBIO_API_KEY` + `AI_WRITER_PROVIDER=orbio`, then deploy. Each generation's note records the gateway (`[orbio]` or `[openrouter (fallback: orbio 402)]`). Risk on the first real test: Orbio requests don't send the reasoning setting, and Haiku 5.5 once spent a whole answer on hidden thinking, so watch for cut-off answers. DeepSeek price in our table fixed (0.12 / 0.48). Ready to test as soon as the owner has a key with a little CREDIT.
- 2026-12-10: **live.** Development deployed it (Worker da5d146b) with the owner's key (about $26 CREDIT). First production call: ai_generations #25, note `[orbio]`, cost $0.000563, about 4 s, done. Orbio returns `usage.cost`, which matched our table, so we settle on Orbio's own number. Rate limit on this key: 120 requests a minute. Still unanswered: a per-key spend cap for chat. TG draft 2 rewritten as one message for go-live (the cost question dropped, since it's answered). Not checked from this session: the DB row (Zolva's Supabase project isn't in this connector); devlog committed in aaefb53.
- Public "built on Orbio" wording: the owner's call. Suggestion: let Orbio shout it out if they want to, and post our own only after some real usage (a week of calls), never with numbers we haven't seen.
