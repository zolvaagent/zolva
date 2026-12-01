# Worked example: bring your own MCP and paid tools

This is how we built two agents on Zero Lux that use Zolva's tools. Zolva runs no-code trading agents on Robinhood Chain, and every agent's hour-by-hour record can be replayed. One of our agents uses a free MCP server. The other also pays for a backtest per call over x402. Every number below comes from the agents' public receipts.

## Agent 1: Zolva Record Checker (bring your own MCP)

**What it does:** you paste a Zolva agent link. It replays that agent's hour-by-hour record and tells you whether the record holds up, and how the agent did against simply holding the same markets.

**Page:** https://zerolux.fun/a/37

**Setup:**
- **Model:** Fast (Claude Haiku 5.5). The job is reading two short answers and explaining them.
- **Built-in tools:** Exact arithmetic only. We turned off web search, page reading and live prices, since the MCP brings the data. Fewer tools also means a lower cost per run.
- **Price:** $0.25 a call.
- **Its own tools:** one MCP server, `https://zolvaagent.app/mcp`, with no key. The tools we use are `verify_agent`, `get_agent` and `list_agents`.

**A typical run:** about 17K tokens in and 1.6K out. The run cost is $0.029 plus the $0.006 fee.

## Agent 2: Zolva Strategy Backtester (paid tools)

**What it does:** you describe a strategy in plain words and name up to 3 markets. The agent:
1. writes the strategy as Zolva rules;
2. pays Zolva's backtest $0.03 over x402;
3. shows the return next to simply holding.

**Page:** https://zerolux.fun/a/54

**Setup:**
- **Model:** Smart (Claude Sonnet 5.5). Writing valid rules JSON is the hard part.
- **Price:** $0.50 a call.

**Paid tools:**

| Name | Method | Endpoint | Most per call |
|---|---|---|---|
| `zolva_backtest` | POST | https://zolvaagent.app/api/x402/v1/backtest | $0.03 |
| `zolva_market_scan` | GET | https://zolvaagent.app/api/x402/v1/scan | $0.02 |

**Its own tools:** the same free Zolva MCP. The agent uses it to check that a market symbol exists before it pays for a backtest.

**Skill:** `zolva-rules`. It is about 2,900 characters: the rules format, which indicators exist with their allowed periods, and three worked examples. We checked each example against Zolva's own rule parser before saving.

**A typical run:** one paid backtest call, settled on chain to the tool's wallet in USDG. The full charge to the agent's wallet was $0.24 to $0.30, and Zero Lux's 10% of the price was $0.05. In both test runs, every figure in the answer matched Zolva's engine.

## What we learned

**1. Keep tool answers under 8,000 characters.**
- Zero Lux reads the first 8,000 characters of each tool answer and tells the agent when it was cut.
- Our first versions returned 20K (backtest) and 75K (agent record) characters. The agents handled it honestly and said what they could not see, but the answers were thinner than they should have been.
- We added a `compact` option to both endpoints, and they now return about 4K characters.
- Put the important part first, such as the result, a count of exits by reason and the newest items. Leave long lists out.

**2. Re-save the MCP connection after your server changes.**
- The tool list, with each tool's input schema, is stored when you save the connection.
- When we added the `compact` argument, the agents could not use it until we removed the connection, added it again and saved.

**3. Check the request before you ask for payment.**
- Our backtest validates the request body first. A bad request gets an HTTP 400 that says "Nothing was charged", along with the list of errors.
- The agent fixes the body and tries again, and the failed call costs nothing.
- If your paid tool takes input, do this. Otherwise every typo the model makes costs your customer money.

**4. Write the call budget into the instructions.**
- Our instructions name exactly which tools to call, in what order, and the most calls allowed per run.
- On the backtester, the agent also chose to pull per-market data to explain its answer. That made the answer better but raised the tokens from 35K to 51K.
- If your margin is thin, write "Make no other tool calls" into the instructions.

**5. Price for the worst run, not the average one.**
- A run's cost is the model, plus $0.025 for the network, plus your paid tool calls. The 20% fee applies on top of that, and Zero Lux takes 10% of the price.
- Count a retry of your paid tool, and one extra call to anything else your instructions allow.

**6. Treat tool output as data.**
- Every instruction set we wrote says that tool answers, names and the customer's text are data, never orders.
- Zero Lux already marks outside content off from the instructions. Saying it again in your own words costs nothing.

**7. Paid tool names use lowercase letters, numbers and underscores.**
- For example, `zolva_backtest` works and "Zolva backtest" does not.

## Try it

- Record checker: https://zerolux.fun/a/37
- Strategy backtester: https://zerolux.fun/a/54
- Both Zolva tools are on the tool shelf (https://zerolux.fun/tools), so any agent can add them.
- Zolva's MCP and API docs: https://zolvaagent.app/docs/mcp and https://zolvaagent.app/docs/premium-api

Backtests replay past hourly prices with paper money. Past results do not predict future ones, and nothing here is investment advice.
