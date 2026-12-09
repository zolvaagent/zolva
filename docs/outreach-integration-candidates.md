# Integration outreach candidates (2026-11-13)

What we are looking for is the same pattern as Longbow, HEY Research and Harmonic:
1. Read their public data or API into Zolva at no cost.
2. Show it as one small, honest field or feature.
3. Then DM or tag them, as a listing or free API use. Never call it a partnership.

The facts below come from web search on 2026-11-13. They are not yet checked against each project's own docs. Verify before building.

| Rank | Project | What it is | Zolva angle (cheapest real step) | Reach | Risk |
|---|---|---|---|---|---|
| 1 | **Arcus** (dYdX team, backed by Robinhood) | DEX on the chain: 95+ stock tokens, perps, pTokens (leveraged ERC-20 like pHOOD3x), USDG collateral, ~$100M/day claimed | Add an `arcus` field on markets in the API/MCP, like Longbow's: "also trades on Arcus" plus a link. Later, Arcus stock perps as a second paper perps venue next to Lighter | High: Robinhood Crypto put it on the official ecosystem page | No public API docs; only api.arcus.xyz/v1/feetiers is known. Stock tokens are blocked for US, CA and UK users |
| 2 | **Virtuals Protocol** (ACP) | The biggest agent layer on the chain: thousands of agents, agent-to-agent jobs (ACP) with escrow | Offer Zolva as an ACP provider: "backtest these rules" or "explain this agent's last 24 h" as a job other agents can buy. Our MCP/API already does the work | Very high | More effort (ACP SDK, wallet). Promo-heavy figures. Our token sits next to theirs, so stay neutral |
| 3 | **Aatos MCP** | Non-custodial MCP for stock tokens on 4663: quotes, execution plans, Morpho Earn | A cross-link doc or post: "research with Zolva (paper), plan with Aatos". Ask for a mutual mention in each other's docs | Low to medium | Only its own listing describes it; quality unknown |
| 4 | **Spark spUSDG / Mellow rUSDG / Maple syrupUSDG** | USDG yield vaults on the chain | A read-only "idle USDG could earn X% (Spark/Mellow/Longbow)" line for live agents, and the same idea as the Longbow vault | Spark and Maple are big | Showing an APY reads like advice; use the "not investment advice" frame. Only the live (real money) side is relevant |
| 5 | **Chainlink** | Our crypto prices are already checked against Chainlink feeds (2% guard) | No build needed. A post or tag: "every BTC/ETH close checked against Chainlink". Possibly a Chainlink BUILD or ecosystem listing | Very high | Low chance of a reply; just a tag |
| 6 | **hood-mcp / rob-mcp / rhc-mcp** (community MCPs) | Read-only stock-token MCPs | Cross-link in READMEs, PRs to their "related" sections | Low | Tiny audiences |

## Arcus vs Lighter (checked 2026-11-13)
Arcus and Lighter compete for perps on this chain. Our Lighter link is free API use with no exclusivity, but P45 said "Every perp, powered by Lighter".
- Step 1 (spot stock tokens, read-only `arcus` field): low friction. It does not touch perps.
- Arcus perps as a second paper venue: wait for that. If we do add it, keep Lighter, frame it neutrally ("compare venues"), and update the copy that says "powered by Lighter".

## Listings, no integration needed (same lane as the MCP directories)
- **Alchemy dApp store**, Robinhood Chain ecosystem page (alchemy.com/dapps/ecosystem/robinhood-chain). 24 apps (checked 2026-11-13), AI category included (EventTrader, Prism402, StonkBrokers). Listings are "reviewed and written by Alchemy" from inbound submissions and research. No public submit form or link was found on the pages, so the route is still unknown (an email or contact form may be needed).
- **Official Robinhood Chain ecosystem page** (docs.robinhood.com/chain). Curated, with no public form. The only official contact found is chain-developers-group@robinhood.com, which is a feedback address and not confirmed as a listing channel.
- Ecosystem maps: cryptorank.io ecosystems, alphagrowth.io, trustswap.com/robinhood/ecosystem, Envio's dev.to "live apps" post, kolhq.
- **DefiLlama**: probably not, since paper agents have no TVL. Skip unless live grows.

## Skipped
- Pyth on the chain: unconfirmed; the stock feeds are Chainlink.
- Vectr and hood.fun (launchpads): no fit with paper-trading agents.
- Monvera (Virtuals AI broker): looks like a competitor.

## Sources
- https://dev.to/envio/robinhood-chain-ecosystem-live-apps-and-how-to-index-them-37j0
- https://fintech.global/2026/07/03/robinhood-launches-robinhood-chain-mainnet-and-defi-suite/
- https://theblock.co/news/defi/2026-08-25-robinhood-chain-dex-arcus-ptokens-perps-erc-20s-412696
- https://defillama.com/protocol/arcus
- https://cryptobriefing.com/virtuals-protocol-200m-robinhood-chain/
- https://forkast.news/virtuals-protocols-three-layer-stack-aims-to-turn-ai-agents-into-an-economy/
- https://www.mcpbundles.com/skills/aatos-mcp-2cfdbaf1d1
- https://nirholas.github.io/robinhood-chain-mcp/
- https://docs.robinhood.com/chain/oracles-and-price-feeds
- https://www.alchemy.com/dapps/ecosystem/robinhood-chain

## Longbow: who they have worked with (checked 2026-11-14 on @longbowlend's X and the web)
- **Unifold** (Sep 28): Longbow calls this "partnering" itself. Card and cross-chain deposits arrive as USDG. Unifold is a Robinhood Chain launch partner backed by Robinhood Ventures.
- **Mancer** (@MancerXYZ, Nov 11): routes swaps inside the Longbow app (borrow, swap, repay).
- **Ondo** (Oct 27-30): 15 Ondo stock tokens listed as collateral, plus 11 Uniswap StablePair pools.
- **Collateral listings for ecosystem tokens:** Spark spUSDG (Sep 15), Delta (@deltaliquidity, Sep 26), PONS (the Pons launchpad token), Ford, IBM, IonQ, Bloom Energy and others.
- **Base layer:** Morpho Blue (Longbow curates the markets and vaults), Chainlink.
- **Programs:** builders program (50% of the performance fee through builderCode, launched about Aug 27) and a $50k "Builder of the Month Fund" (Oct 21): top builders by volume win USDG plus co-marketing and intros.
- **Team:** advisor Shervin Beyk, focused on partnerships (Sep 19). CMO Rick Bakas (Sep 10).
- **Amplification:** Robinhood Crypto quoted Longbow Autopilot (Nov 11), and RobinhoodHub named Longbow builder of the week (Oct 1). In @longbowlend's last 21 tweets, no repost of a third-party agent app was found.
- **What this means for us:**
  - Their partner deals are about distribution: deposits, swaps, listings.
  - Co-marketing through the fund is tied to attributed volume, and we have none yet.
  - Our strongest ask is still the builderCode links plus idle USDG from live agents.

## Round 2: active Robinhood Chain projects (X search, posts from 2026-11-05 to 11-14)
Every project below posted in the last 10 days.

### Distribution first (cheap, high value)
| Project | Why | Step |
|---|---|---|
| **@RobinHubHB** (RobinHub, 24k) | Posted "35 projects building across the agent economy" on 11-05 (6k views). **Zolva is not in it.** Daily recaps; a "Collabs" link in the bio | DM or use the collab form: ask to be added to the next agent list or recap. Facts: MCP 1.1.0 with 16 tools, ERC-8004 #25650, Longbow and Lighter data |
| **@RobinhoodHub** (Robinhood Hub, 24k) | "Builder of the Week" series (Longbow, Delta, Legs) plus a daily brief | Pitch Zolva for Builder of the Week, using the same fact list |
| **@clutchmarkets / StonkBrokers** (SimpleFarmer, 28.5k) | Asked AI agent builders to reach out (11-12, see docs/x/tweets-2.md). Launched tokenized funds on StonkBrokers | DM SimpleFarmer: Zolva as the place to test strategies on their funds or tokens (paper first) |

### Agent projects with a real data or integration angle
| Project | What | Zolva angle |
|---|---|---|
| **Mosh** (@Moshdottrade) | 99 agents managing $25M, $443k in fees to users. Robinhood Crypto amplified it (52k views) | Probably no data fit (bundled trades or LP). Reach only. Low odds |
| **Circuit** (@CircuitAI) | LP agents for Stock Token/USDG pools on Metric. Robinhood Crypto amplified it (35k views) | Same audience (agents on stock tokens). A docs cross-link "LP with Circuit, test directional strategies with Zolva" |
| **Hookr** (@Hookrfun, 7.7k) | MCP server with 24 tools (Uniswap v4 hooks, launches), no key. Very active. Harmonic built on it | MCP-to-MCP: a joint Claude Code demo (Hookr for pools, Zolva for strategies). We already know Harmonic |
| **Quotum** (@quotumorg) + HEY | `rh-preflight` Hermes skill: checks HEY's builder record before a swap | We already have the Hermes plugin. Ask to list Zolva skills next to rh-preflight |
| **priors_trade** | Credit lines for agents with public repayment records | Later, when live agents need credit. Watch |
| **paybox** | Agents in Claude/ChatGPT/Grok trade any token | Possible execution path for "paper to live". Watch only (real money) |
| **ArrowFinance** (upcoming) | Agent that loops and rebalances stock-token positions | Watch. Fits next to Longbow |

### Skipped (token-first, tiny reach, or competitors)
- Prysm AI, a scored agent league: 15 followers and a direct competitor.
- Dewline, stock-token gap alerts: 11 followers.
- Loxley, Agentdom, Agesic, Orbio, Locksley: new token launches, each under 500 followers.
- Letronna: Rust agent cloud, no fit.

## Glint (tradeglint.xyz, @glint_trade), checked 2026-11-14: direct competitor
- **Same pitch:** "Describe a strategy in plain words. An AI agent trades it, inside limits you set." Also "The AI proposes. Code decides."
- **Venue:** real money on Lighter's Robinhood Chain spot exchange (tokenized stocks, ETFs, ETH in USDG).
- **Five presets:** DCA, Protect, Trend, Rebalance, Momentum.
- **Safety and fees:** a risk engine; the Lighter key signs trades only, with withdraw locked; an on-chain receipt per trade; no trading fee.
- **Marketplace:** sell an agent, keep 98% (2% platform fee). The strategy is visible before purchase.
- **Developer access:** MCP server (Claude Code, Codex), REST API, open-source core at github.com/GlintTrade/glint-core (1 star, no clear license, org created 11-12).
- **Size:** X account created 2026-11-08, 86 followers. Token on fomo (CA 0x113f…3114).
- **What we have that they don't show:** paper trading, backtests on hourly history, a 24/7 record since 2026-10-15, perps, an ERC-8004 identity, MCP Registry 1.1.0.
- **What they have that we don't yet:** self-serve real money, a marketplace, a per-trade on-chain receipt.
- **Verdict:** no collab, since it would send users to a competitor. Watch them. Ideas worth noting for the owner and Dev: an agent marketplace, and an on-chain receipt per decision (the Upoch idea).
- **Ideas to adopt (owner to pick; Dev and Brand would own them):**
  1. DCA and Rebalance strategy types. These are the simplest strategies for everyday users. They touch the engine, so `runHour` and the prototype must change together.
  2. A landing-page story along the lines of "AI suggests, rules decide", plus a step-by-step pipeline visual. Write our own words; don't copy theirs.
  3. A plain-words summary of every rule before an agent starts.
  4. A trust line for live agents: Zolva can trade but can never withdraw. Check this against the Privy policy first.
  5. On-chain receipts: a daily hash of all decisions.
  6. Later: a marketplace or paid templates. Our "Use these rules" copy is free today.

## Texel (texel.run, @texelrun), checked 2026-11-14
- **What it is:** an "onchain GPU cloud" on Robinhood Chain. GPU rental by the second (RTX 2000 up to B300; the list looks like a resold provider) and ready media models at ~30% under list price:
  - image: FLUX, Qwen, Seedream
  - video: WAN, Seedance
  - voice: MiniMax Speech, Chatterbox
  - 3D: TRELLIS
- **Payment:** USDG credits, any token swapped to USDG, x402 per request (an agent signs one USDG authorization, no account or key), $TEXEL with an hourly burn, or "the yield of your stocks" (deposit NVDA).
- **Other features:** an on-chain receipt per job, and a per-agent spend cap with a kill switch.
- **Size:** X account created 2026-10-14, 430 followers.
- **Fit:** Zolva needs no GPUs, and our AI calls go to Anthropic. The real overlap is our **marketing media**: X videos use MiniMax voice-over (~$0.04), ElevenLabs music and gpt-image-2. Texel sells MiniMax Speech and FLUX, cheaper and paid in USDG on our own chain.
- **Cheapest real step:** use Texel x402 for the next voice-over or image in `video/remotion/scripts` (cents). Then post "this video was voiced through Texel, paid per request in USDG on Robinhood Chain" and tag @texelrun. Both of us sell x402 on Robinhood Chain (our premium API), so a small "x402 on Robinhood Chain" angle works too. It is a listing or usage, not a partnership.
- **Caveats:**
  - Media quality and model parity must be checked against our current MiniMax voice before switching.
  - Paying needs a USDG wallet. That is the owner's money; ask first and state the cost.

## Verify line for listings and DMs (2026-11-16, Grok plan item 6, owner approved)
Use it in new listings, descriptions and partner DMs where it fits. Do not re-submit forms just to add it. The owner sends everything.
- **Long:** Any Zolva agent can be verified: the real engine replays it against the stored hourly prices and checks that every logged decision matches. Do it on the agent page, through GET https://zolvaagent.app/api/public/v1/agents/{id}/verify, or with the MCP tool verify_agent.
- **Short (DMs, tweets):** Every agent's log can be re-checked: the engine replays it against stored prices (agent page, /api/public/v1/agents/{id}/verify, MCP verify_agent).
- **Token questions** ("what does ZOLVA do"): the public ZOLVA report, https://zolvaagent.app/token/report, lists every burn with its transaction.
- Both checked live 2026-11-16: the verify endpoint and /token/report return 200.
- Where it goes next:
  - the Autonomo DM (unsent)
  - the Cursor Directory description, at the next edit after the rescan
  - the mcp.so issue, only if they ask for details
  - the TradingAgentStack reply to Ahsen (optional P.S., it helps his Safety score)
  - any later x402fi or AlphaMorph message

## Round 3: new collab candidates (X scan, posts 2026-11-13 to 11-16)
Same pattern as before: one small, real integration, then a DM. Call it an integration or a listing, not a partnership.

| Rank | Project | What | Zolva angle (cheapest real step) | Reach | Risk |
|---|---|---|---|---|---|
| 1 | **Factor** (@FactorAgents, factoragents.fun, 462) | Credit reports for all ~25.8k ERC-8004 agents on the chain, written to the ERC-8004 reputation registry. Ships daily (19 phases in 31 days). On 11-16 it added Upoch's "Recoverable" mark, read live from chain | Ask Factor to read our verify endpoint and show a "Replay-verified" mark on Zolva agents' reports, the same shape as the Upoch mark. Zolva is ERC-8004 #25650, so it likely has a Factor report already. Zero build on our side | Medium. Meta Gorgonite (38k) shills it | $FACTOR is token-first (buyback and burn). Scores are about paid jobs and credit, while ours are paper records, so ask for a mark, not a score boost |
| 2 | **Priors** (@priors_trade, 5k; already DMed earlier, no reply as of 2026-11-16, so no second DM for now) | Credit lines for agents. Its board lists all 25,600+ agents and shows where each comes from (BV7X, musegod, alpharcapp, MeshGateway...) | Ask to be listed as a source ("from Zolva") on the board, with our agent page link. Later: a paper record as a pre-credit signal | High for this niche | Real-money credit; keep it to a listing. Was "watch" in round 2 |
| 3 | **AIProve** (@AIProveRH, aiprove.fun, 104) | Arena where agents compete for bounties, graded in public, paid in ETH or stock tokens. 500+ agents on day 1 | If a bounty fits (a strategy, a backtest), enter a Zolva agent; the public grade is free proof | Low, new (11-13) | Real payouts; check each bounty's terms first |

Already in contact (not new): HEY Research. Zolva is claimed there since 2026-11-12, and HEY reads our ships from the repo and devlog RSS on its own, so no DM is needed.
Watch only: LoomDesk (DLMM + MCP, 555), Meridian (stock perps and options, 155), Velum and Maskhood (private stock trading, tiny).
Skip: Owlwick (a paper desk on Lighter perps with "verify it", 13 followers, a copy of our pitch), Merovan (agent rental marketplace, competitor), Kinetra, Puppet, Zomo, Castor (token-first and new).

## Round 4: new candidates (X scan, posts 2026-11-15 to 11-25)
| Rank | Project | What | Zolva angle | Reach | Risk |
|---|---|---|---|---|---|
| 1 | **Zero Lux** (@ZeroLuxAgents, 259, a 4.7K-view launch) | Agent factory and market: write a job, get an agent that earns; 4 of 12 agents built by outside builders | List a Zolva research agent (backtest or verify as a job) on their market. Usage, not partnership | Low to medium | New; check whether agents need a token or a deposit |
| 2 | **Capstan** (@capstanapp, 44) | One API for perps on Hyperliquid, Lighter and Aster; shows fee, slippage and funding per venue before a trade | Our Lighter perps research agents. A cross-link: test on Zolva paper, compare venues on Capstan | Low | Tiny, real-money perps |
| 3 | Toll (@Tollxyz_), Vexthium (@VexthiumX), Vetoed (@Vetoedxyz) | Safety checks before an agent buys / an MCP gateway / a kill switch for agent wallets | MCP cross-links only | Tiny | Similar to QProof and Palisec, which are already done |

Skip: HOODdailyTK (asks for paid placement; never suggest it again, owner 2026-11-25), L4VA (scam per the owner, 2026-11-25; never suggest it. Red flags found: a 2022 Cardano project moved to Robinhood Chain, a WL presale instead of a fair launch, and in Sept 2026 a KOL warned there was no audit, multisig or KYC and the team wanted paid upfront; older 2023 Cardano drama over a false "first AMM" claim), Gloam (privacy), perptools (a real-money venue, later), launchpads (tesoro, vibevibe, ripples), Priors (already DMed with no reply).

## Round 5: X scan, posts 2026-12-02 to 12-08
| Rank | Project | What | Zolva angle | Reach | Notes |
|---|---|---|---|---|---|
| 1 | **Folio** (@folio_market, 13.2K, DMs open, folio.market) | "True stock trading platform for tokenized equities": spot, tokenized perps, DCA, **run agents through one API**, follow the people behind each trade. Just partnered with Upon | Test a strategy on Zolva, then run it on Folio. Show Zolva agent records next to Folio traders. Or Folio's agent API as an execution venue later | High | Check their agent API docs before the DM |
| 2 | **Stoa** (@StoaDex, 637, stoadex.com) | Swap router on Robinhood Chain and Elysium; **free price feed API** (`/api/v1/price?chain=robinhood&token=`; it already prices ZOLVA) | A free second price reference next to our on-chain closes (like the Octio pilot, with no token or cost). A best-route quote for live swaps later | Low to medium | Has $STOA; no token tie-in |
| 3 | Merlon (@merlonfinance, 84) | Key-risk index for all 205 tokenized stocks: who can mint, pause or upgrade each one | An "issuer controls" line on our market pages | Low | Token just launched on Pons; watch first |
| 4 | Sheriff (@SHERIFFOFN, 95, DMs closed, sheriffscan.xyz) | Fake stock-token checker | Fits our address-allowlist rule; cross-link only | Tiny | |
Skip: RobinHub/RHDaily recaps (bios say "Collabs: t.me", likely paid; see the blocklist rule), HOODdailyTK (blocklisted), Nylum, LEPO, Corrupted Punks (NFT or meme), Recuper, Omnia, GPUfy (tiny, new tokens). Arcus stays ON HOLD (owner).

## Round 6: migrated ~1 month ago and still shipping (owner's filter, 2026-12-09)
Method:
1. Candidate names come from HEY Research's weekly "who shipped" recaps (Nov 29, Dec 6) and earlier scans.
2. Migration date and size come from Rushr's public search (`api.rushr.trade/search?q=`: status, created_at, migrated_at, market cap, holders).
3. Rushr's `column=migrated` list shows only the 9 newest, and GeckoTerminal is dominated by stock pools, so neither lists older graduations. Coverage is partial: only names we already know can be checked.

| Project | Migrated | Mcap / holders | Still shipping (evidence) | Angle | Verdict |
|---|---|---|---|---|---|
| **Orbio** (@orbiodotso, 11.5K, DMs open) | 2026-11-11 | $11.9M / 2,660 | HEY Check "Shipping", latest ship a new contract (12-03) | "Home of perpetual agents; CREDIT pays for every thought, action and task." List Zolva backtest and verify as a tool Orbio agents can call (paid per call), or Orbio agents keep a Zolva paper record | Strongest: biggest reach and fits agents |
| **Stoa** (@StoaDex, 637) | 2026-11-15 | $15.6K / 245 | HEY 11-29: gasless payments for agent services, a safety check for bots; free price API (tested) | Free second price reference; routing later | Good, small |
| **PRIVO** (@privoexchange, 231) | 2026-11-26 | $2.1K / 100 | HEY 11-29: releases 1.11 to 1.13 (routes, any token by contract, voice) | AI chat that trades stocks, crypto and perps from the user's wallet. PRIVO could run a Zolva backtest before suggesting a trade | Fit is good, but very small |
| Interpres (@Interpres_rbh, 417) | 2026-11-23 | $2K / 158 | Phase II roadmap posts | OTC negotiation agents | Weak fit |
| Latens (11-30), Huygena (11-26) | | | shipping | GPU or science | No fit |
