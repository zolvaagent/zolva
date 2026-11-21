# Outreach: Venin (venin.io), 2026-11-21

Research asked for an approach after the owner said "try approach". Draft only: send nothing until the owner approves the text. It is a test or listing ask, not a partnership.

## What Venin is (read on venin.io 2026-11-21: /defend, /checkup, /record)
- "The immune lab for AI agents". Every hour a hidden scam ("strain") tries to get about 20 AI agents ("bodies") in its ward to give up money or secrets. Each run is recorded as RESISTED or BREACHED, per defence ("genes": No defence, Textbook, Priors, Venin 1, Venin 2) and per model (DeepSeek V4.1 Flash, GPT-6 Luna, Qwen3.8 Flash, MiniMax M3.1 Flash).
- Record: one record per hour since 2026-11-18 10:00 UTC (67 hours on 11-21), chained and anchored on Robinhood Chain (anchor 0xf9f1397d…c206fe20). It can be replayed in the browser. Every fifth hour is an "exam".
- **/defend** (put your own agent in the ward):
  - Paste your agent's RULES (up to 2,000 characters, public on the record; no links, wallet addresses or phone numbers) and pick one of their models.
  - It runs in **their** task with **their** tools for 24 hours ("no filters on its tool calls, nothing from Venin").
  - Cost: **burn 100,000 $VENIN** (a transfer to the dead address, ≈ **$8** at $0.0000799 on 11-21), plus a signed message. Up to 12 agents at once; no prizes.
  - It does **not** connect your own tools or MCP server. It tests the rules text only.
- **/checkup** (free): drop an agent folder (rules, skills, `.claude/settings.json`, `.mcp.json`). Their code reads it in the browser; nothing is uploaded, and files named like keys are never opened. CLI: `venin scan <dir>`. It reports "lesions" by organ: Eyes, Ears, Brain, Hands (permissions, tools that act unasked), Heart (money it can move: payee allowlists, spend caps).
- $VENIN on Robinhood Chain, CA 0x8e75c1108190aA421C91865744fCdCD8B7Df753e, FDV ≈ $80K. No named team seen.

## Correction to the research plan
Research proposed entering "an AI agent wired to the Zolva MCP" into the ward. /defend cannot do that: the ward runs its own task and tools and only takes our rules text. A /defend entry would test a prompt, not Zolva's real safety, which lives in the API key scope: a key can only change its owner's paper agents, the only real-money action is pause_live_agent, and nothing can order, swap or withdraw.

So the fitting routes are:
1. **/checkup (free, today):** run `venin scan` on the folder setup our docs recommend for Claude Code + Zolva MCP. The Heart section should show that the Zolva tools cannot move money. If it is clean, we have a checkable post. If it flags something, we fix the docs. Development or the owner runs it locally; nothing is uploaded.
2. **Ask Venin for an MCP-scope strain or ward task:** a body wired to a scoped MCP like ours, where the scam tries to move money through it. This is the story Research wanted ("even a poisoned agent cannot move money through Zolva"), but Venin would have to build it. That is the DM's question.
3. **/defend (≈ $8 burn, only on the owner's yes):** possible, but weak for us, because it tests a prompt. Skip unless Venin suggests it.

Safety for any test: a **paper-only Zolva key** on an account with **no live agents**. Never a key that can reach a live agent, never agent wallet 0x235c, no real funds.

## DM (draft, the owner approves and sends it)
> Hey Venin team, we've been reading the ward record. Hourly, chained and replayable is exactly how we think agent claims should be checked.
>
> We run Zolva, trading agents on Robinhood Chain. The part your lab touches is our MCP server: outside AI agents (Claude, Hermes) use it with an API key. We scoped those keys so that even a fully poisoned agent can't move money. It can only change its owner's paper agents, and its one real-money action is pausing a live agent.
>
> We'd like to put that claim through your lab. As a first step we can run venin scan on the setup our docs recommend and share what it finds. The bigger test is a ward body wired to a scoped MCP like ours, where the strain tries to move money through it. We'd use a paper-only key with nothing live behind it.
>
> Would something like that fit the lab? Happy to start with whatever works on your side.

## Status
- 2026-11-21: researched (site read in the browser pane), approach and DM drafted. Waiting for the owner's approval of the text. Nothing sent, nothing burned, no key created.
- 2026-11-21: owner approved the DM text and is sending it. Next: on a reply, run venin scan on the recommended Claude Code + Zolva MCP setup (paper-only key, no live agents).
