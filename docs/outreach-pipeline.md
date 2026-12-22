# Partner pipeline

One place for every partner's status. Details stay in each `docs/outreach-<name>.md`. The owner sends everything.

## Rules
- Go to infrastructure companies that need apps to live in, not only small token projects.
- At most 2 integrations being built at once (Development reviews and adapts every one).
- About 5 new contacts a week, one specific idea each, one follow-up after 5 to 7 days.
- Never overstate users. Real money is by application, with a small cap per agent.

## Active (2026-12-22)
| Partner | State | Next step | Owner of the next step |
|---|---|---|---|
| Spicenet | Funding live in Studio, 8 chains. No real deposit recorded yet | Test deposit of about $10 and a withdrawal, then P198 at 14:00 UTC | Owner |
| RAVN | BTC and SOL links live, not tried with real money yet. Thread approved, video with the X session, post on hold | One small real deposit, then send Freddy the thread and video | Owner |
| Siro | Backtest listed, first paid call verified | Send them the P197 link once posted | Owner |
| Stockpit | Token vs perp check published | NVDA/TSLA research agents wait for the owner's yes | Owner |
| Jazz | `get_market_view` live, replay page checked | Wait for their sample output | Jazz |
| Warns | On Base only | Base x402 idea is open, needs the owner's decision | Owner |
| Longbow | Rates on our market pages, builder code live | Idle USDG waits for more live capital | Later |

Spicenet and RAVN fill both build slots.

## Ten targets, researched 2026-12-22
| # | Target | Checked facts | Idea | Build cost | Verdict |
|---|---|---|---|---|---|
| 1 | **Privy** (@privy_io, 57K, DMs open) | We run on it. Docs changelog: deposit addresses with USDG and ETH, swaps and transfers work on Robinhood Chain. Publishes case studies (ATXP, edgeX, Definitive) | A short build story: trading agents under a signer policy | None | **Send now** |
| 2 | **Folio** (@folio_market, 13.1K, DMs open) | Folio MCP live Dec 11, reads data and places trades. Invite only, claims a 40K waitlist. Featured by Robinhood Crypto | Test a strategy on Zolva, act on it in Folio: one prompt, two MCPs | Docs page | **Send now** |
| 3 | **Lighter** (@Lighter_xyz, 133K, DMs open) | Our live agent trades there since Nov 30. Partner Attribution is permissionless; zero-fee tracking works on any account type | Tell them we exist, ask for a look at the live agent story | None | **Send now** |
| 4 | **Global Dollar Network** (@global_dollar, 13.3K, DMs closed) | Open to apply through the contact form on globaldollar.com/network. Rewards have EU limits | Join as an app where agents trade in USDG | None | **Form, owner fills in** |
| 5 | **Unifold** (@unifold_io, 745, DMs open) | YC W26, Robinhood Ventures invested, Robinhood Chain launch partner. One SDK for card, bank, exchange and cross-chain deposits. CEO Timothy Chung (LinkedIn timchunght) | Card and exchange deposits in "Fund your wallet" | Medium | **Next free slot** |
| 6 | MoonPay (@moonpay, 415K) | Sells USDG directly on Robinhood Chain since July. Not for New York or Canada | Card deposits | Medium | Backup to Unifold, contact them directly |
| 7 | Spark | spUSDG is an ERC-4626 vault on the chain, integrator referral codes, about 3.6% | Yield on idle USDG | Medium, needs a wider signer policy | Later |
| 8 | Longbow | Already in contact | Same as Spark | Medium | Later |
| 9 | Arbitrum Open House | No standing Robinhood Chain grant found; prizes are tied to events. Event site could not be read | Enter the next event | Unknown | Watch |
| 10 | Virtuals ACP | Large agent network. Provider requirements and fees not found | Sell backtests as a job | Unknown | Research more |

### Why idle USDG yield moved to Later
At a $100 cap, 3.6% is about $3.60 a year per agent. That does not justify letting the signer touch a new contract.

### Privy deposits: not for now (Development check, 2026-12-22, docs only)
- USDG on Robinhood Chain works as a destination, from 13 chains. No BTC, and no gas top-up in the same deposit.
- We would have to pay for gas sponsorship on every source chain. Fees and plan access are not stated in the docs.
- A wallet that already has Zolva's signer most likely does not qualify as a destination. Not tested.
- No confirmed card route to Robinhood Chain. So cards stay a gap, and Unifold or MoonPay directly are the options.
- Look again if users ask for USDT from Tron or Solana, or if Privy's card modal starts delivering to Robinhood Chain.

## DMs
### Privy
> hey Privy team 👋 we're Zolva, no-code trading agents on Robinhood Chain, built on your embedded wallets
> the policy engine is what made real money possible for us: our signer can only swap listed tokens on Uniswap, and proceeds go back to the same wallet
> if a build story like that is useful for your blog or docs, happy to write up how we set it up and what we learned
> no rush at all. who's the right person for that kind of thing?

### Folio
> hey Folio team, congrats on the hook hackathon win 🏆 and on shipping the MCP
> we're Zolva, no-code trading agents for stock tokens on Robinhood Chain. we have an MCP too, ours is for testing: backtests, live agent decisions and the reason behind each one
> so they could fit together: an agent tests a strategy on Zolva, then acts on it in Folio
> we could write a small guide showing both side by side. would that be useful to you, or is there a better way to do it on your side?

### Lighter
> hey Lighter team 👋 we're Zolva, no-code trading agents on Robinhood Chain
> we've had an agent trading real money on your Robinhood Chain instance since Nov 30. our own $500, one decision an hour, and it writes down why each time
> if you ever collect examples of agents running on Lighter, we'd be glad to share ours, wins and losses included
> is there someone on the ecosystem side we should say hi to?

### Global Dollar Network (contact form text)
> Zolva is a no-code platform for trading agents on Robinhood Chain. Agents trade tokenized stocks and crypto against USDG, and our paid API is priced in USDG over x402. Real-money accounts are open by application and still small. We would like to know whether the network fits an app at our stage, and what joining involves.

### Unifold (hold until a build slot frees up)
> hey Unifold team, read Timothy's post on USDG, "the application should simply be able to say: deposit" is exactly our problem
> we're Zolva, no-code trading agents on Robinhood Chain. users fund a wallet with USDG plus a bit of ETH for gas before an agent can trade
> cross-chain deposits are covered. card and exchange are the gap, and that looks like your thing
> we're early, real money is by application, so volume is small for now. would it still make sense to try it with you?
