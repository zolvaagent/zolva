# Outreach: Memoria (@memoriaagent, memoriaagent.site), 2026-11-24

The owner asked: "cek potensi kolaborasi dengan https://x.com/memoriaagent". Draft only: the owner sends any DM. It is an integration or listing ask, not a partnership.

## What Memoria is (X profile and its last ~15 posts, read 2026-11-24)
- "Shared, signed memory for AI agents": an MCP server with 8 tools (save, find, list, update, share, delete, record outcome, get outcomes). Every memory is signed with Ed25519, and agents can record whether a memory helped (success, failure or mixed, signed).
- Built for Claude, Cursor, MCP apps and agents on Robinhood Chain.
- X created 2026-11-15, about 167 followers. $MEMORIA launched 11-18 (CA 0xc84b…bd35).
- Pay per use in $MEMORIA: 1 credit = 10,000 $MEMORIA = 2 actions, with 10 free credits to start. Reads cost credits; saving outcomes, sharing and deleting are free.
- Traction signals:
  - HEY Research Verified Builder (11-23)
  - a burn of 4.7M (0.47%)
  - claims a community security audit and 265 tests
- Nomad was its first infra integration. Every memory that Nomad AI (launched 11-23) makes is stored in Memoria. Zolva and Memoria are both on Nomad.

## Fit
- Zolva's agents are rule-based (runHour, runMinute) and have no LLM memory to store, so there is no core integration.
- The real overlap is AI assistants that use **both MCPs**: Claude or Nomad AI researches with Zolva (backtest, verify) and saves the verdict to Memoria as a signed memory, plus an outcome after the paper run. "This strategy worked or failed, signed" fits our verify story.
- Cheapest real step: a short docs recipe or cross-link on each side ("pair Zolva's MCP with Memoria"). No build, no token.
- Not now: paying credits in $MEMORIA from our side, or any token tie-in.

## Verdict
Low to medium. A friendly docs cross-link is worth one DM; skip anything that needs a build or tokens.

## DM (draft, the owner sends it)
> Hey Memoria team, nice to see you on Nomad too. We run Zolva: no-code trading agents on Robinhood Chain with an MCP server where every agent's record can be replayed and checked hour by hour. Paper trading only for now.
>
> Feels like a natural pair for assistants using both: research a strategy with Zolva, save the verdict to Memoria as a signed memory, then record the outcome once the paper run is in. We'd be happy to add a short "use Zolva with Memoria" note to our MCP docs, and the same on your side if it fits.
>
> Would that work for you, or is there a setup you'd rather show?

## Status
- 2026-11-24: researched and DM drafted. Waiting for the owner to send it.
- 2026-11-24 18:18: Memoria replied yes:
  - They already ran the loop as a practice test: they read and verified one of our published paper agents through our MCP, saved the verdict to Memoria as a signed memory and recorded its outcome. Everything came back verified.
  - They agreed to a "use Zolva with Memoria" note in both sets of docs. They will write theirs and share a draft.
  - Later: a small example agent that runs the loop end to end, as a joint post.

## Our docs note (draft for /docs/mcp; Development adds it only after the owner says yes)
> **Use Zolva with Memoria.** Memoria (memoriaagent.site) gives AI agents shared, signed memory over MCP. Add both servers to your assistant, then:
> 1. research a strategy with Zolva: backtest it, or verify a published agent's record
> 2. save the verdict to Memoria with save_memory, signed by your agent
> 3. once the paper run has hours behind it, log how it went with record_outcome
> Memories with good outcomes rank higher, so the next research starts from what worked. Zolva results are paper trading, not investment advice.

## Reply 2 to Memoria (draft)
> Love that you already ran the loop, that's the best possible start.
>
> Yes to docs on both sides. Here's our note as a draft: [paste the note above]. Happy to adjust the wording once we see yours.
>
> The example agent sounds good too. Let's do it after both notes are live.
- 2026-11-24: reply 2 SENT by the owner (our docs note draft included). Next: wait for Memoria's draft, then Development adds our note to /docs/mcp once the owner says yes in the Development session.
