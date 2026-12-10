# Round 6 DMs: Orbio, Stoa, PRIVO (2026-12-09)

All three graduated about a month ago and are still shipping (HEY Research recaps; Rushr search). Details in docs/outreach-integration-candidates.md, Round 6. Draft only: the owner sends. No token tie-ins, no "partner" wording; DMs use "we" and propose one concrete option.

## Orbio (@orbiodotso)
Researched (orbio.so/llms.txt):
- One key and one CREDIT balance for models, tools (web, social, chain reads, media) and infrastructure.
- Tools are charged at the provider's cost plus 10%, with a max_cost cap.
- Public tool catalogue at /api/v1/tools, and an MCP endpoint at /api/mcp.
- No public self-serve path for third-party tool providers was found.
> Hey Orbio team, love the "one key, one balance" approach. Agents shouldn't need ten accounts to do one job.
>
> We're Zolva, trading agents on Robinhood Chain. We have two tools that could sit well in your catalogue next to the chain reads:
> • Strategy backtest: describe a strategy, get a backtest on stock tokens, ETH and BTC, compared with just holding
> • Record check: replay any Zolva agent's decisions hour by hour and confirm they match
> Both already run as paid per-call APIs with a compact mode for agents, so an Orbio agent could backtest a strategy before it trades, paid from its CREDIT balance like any other tool.
>
> Would you be open to adding them as tools? Happy to adapt to however your providers plug in.

## Stoa (@StoaDex)
Researched: free price API `GET stoadex.com/api/v1/price?chain=robinhood&token=` (tested, it prices ZOLVA); router compares every venue for the exact amount; gasless payments for agent services.
> Hey Stoa team, nice work on the price feed. We tried it and it's clean.
>
> We're Zolva, trading agents on Robinhood Chain. Our agents price every hour from on-chain pool closes, and we'd like to log Stoa's routed price next to ours as a second reference. It's read-only, from your public endpoint, with credit and a link back to Stoa wherever it shows. Later, when our live agents swap, a best-route quote from Stoa is the natural next step.
>
> Would that work for you? We'd share how often the two prices disagree once it's run for a while.

## PRIVO (@privoexchange)
Researched: AI chat or voice that trades stocks, crypto and perps, signed from the user's own wallet; releases 1.11 to 1.13 (every route, any token by contract, voice).
> Hey PRIVO team, voice trading signed from your own wallet is a great touch.
>
> We're Zolva, trading agents on Robinhood Chain. One idea that could fit PRIVO: before your AI suggests a trade, it backtests the idea on Zolva first. "Buy NVDA on dips" comes back with how that rule did vs just holding, as a quick sanity check for the user. It's one paid API call, or free through our MCP for reads.
>
> Would something like that be useful for PRIVO? Happy to set up whatever fits your flow.

## Status
- 2026-12-09: drafted. Waiting for the owner to send. Stoa logging and Orbio tool work need Development (with the owner's yes) once they reply.
- 2026-12-09: **Stoa and PRIVO dropped** (owner: no new tweets, token price falling, look dead). Only the Orbio DM goes out. Lesson for scans: also check the date of the last tweet and the price trend, not only HEY ship counts.

## Rescan 2026-12-09 (stricter filter: active in the last 2 days, price not collapsed, migrated about a month ago)
- **Orbio**: active; mcap $11.9M (ATH $32.4M, -63%), 24h volume $82K. Still the top pick.
- **Tidewell** (@tidewellrh, 398 followers, tidewellfi.app): TIDE migrated 2026-11-10; mcap $70K (ATH $184K, -62%), 242 holders.
  - Very active: Range Orders (Dec 7), boosted pools round 2 (Dec 8), a "Make Waves" contest, a teased big launch.
  - Already works with Sigil Vault (LP Locker promises on Kept) and posts pool APRs for ORBIO, RAETO and CASHCAT.
  - Product: automated concentrated-liquidity management with auto-rebalance and compounding; range orders that buy dips or sell rallies step by step while earning fees.
  - $TIDE pays 30% of revenue to stakers in ETH: a revenue share, so stay clear of any token tie-in.
- Watch only (too new, not migrated): stockbook (@stockbookhq, "receipts for your stock picks", 2026-12-07), Crosswind (stock-perp pairs, 12-06), Gapline (12-08).

## Tidewell DM (draft)
> Hey Tidewell team, Range Orders are a really nice idea: buy the dip in steps and earn fees while it fills.
>
> We're Zolva, trading agents on Robinhood Chain. A range order is a strategy, and testing strategies is what we do. One idea: before someone sets a range on Tidewell, they can check it on Zolva first. Our backtest replays the hourly price for that token and shows how a rule like "buy 15% below, in steps" would have filled, compared with just holding. On our side, the NVDA and ETH market pages could point to Tidewell's pools for anyone who wants to earn fees on what they hold.
>
> Would that fit what you're building next? Happy to shape it around your range shapes.

## v2 with a bridge (owner: don't jump straight to "one idea"; say why we're interested first). Use these.

### Tidewell v2
> Hey Tidewell team, we've been following what you're shipping, and Range Orders caught our eye: buying the dip in steps and earning fees while it fills is a really nice way to make LP feel like trading.
>
> We're Zolva, trading agents on Robinhood Chain. People come to us to test a strategy before they run it, and a range order is a strategy too. So we've been thinking about how the two could work together.
>
> What we had in mind: before someone sets a range on Tidewell, they can check it on Zolva first. Our backtest replays the hourly price for that token and shows how a rule like "buy 15% below, in steps" would have filled, compared with just holding. On our side, the NVDA and ETH market pages could point to Tidewell's pools for anyone who wants to earn fees on what they hold.
>
> Would that fit what you're building next? Happy to shape it around your range shapes.

### Orbio v2
> Hey Orbio team, we've been watching Orbio grow into the home for agents on Robinhood Chain, and the "one key, one balance" approach is exactly what agents need. They shouldn't need ten accounts to do one job.
>
> We're Zolva, trading agents on Robinhood Chain. Agents that trade need two things before they act: a way to test a strategy, and a way to trust another agent's record. Those are the two things we build, so Orbio felt like a natural place for them.
>
> What we had in mind: adding two Zolva tools to your catalogue, next to the chain reads:
> • Strategy backtest: describe a strategy, get a backtest on stock tokens, ETH and BTC, compared with just holding
> • Record check: replay any Zolva agent's decisions hour by hour and confirm they match
> Both already run as paid per-call APIs with a compact mode for agents, so an Orbio agent could test before it trades, paid from its CREDIT balance like any other tool.
>
> Would you be open to that? Happy to adapt to however your providers plug in.

## Tidewell replied (2026-12-09, 11:27): "Really like that idea at first glance. Could you elaborate a little more?"
Honest limit: our rules test entry and exit triggers (price vs average, % change, z-score, highs). They do not simulate a stepped fill inside a range. So we test the range edges ("how often did the price reach this range, and what happened next"), not the fill itself.

### Reply draft
> Thanks for getting back so quickly! Happy to go into more detail.
>
> When someone sets a Range Order, they're really making a bet: "NVDA will dip 15%, and then come back." Today they make that bet blind. Our idea is to show them how that bet has played out before.
>
> How it could work:
> 1. On your Range Order screen, next to the range, a small "Test this range" link
> 2. It opens Zolva with the token and the range already filled in
> 3. Our backtest replays the hourly price and shows how often the price actually reached that range, what happened after it did, and how that compares with just holding the token
>
> One honest note: we test when the price enters and leaves the range, not the step-by-step fill itself. So it answers "does this range get hit, and is it a good spot to buy?", and Tidewell does the rest.
>
> On our side, we'd link back from our NVDA and ETH pages to your pools, so people who hold those tokens can see they could earn fees on them with Tidewell.
>
> We'd build the link and the prefilled page on our end, so the work for you is just placing the link. Does that sound useful? If you prefer, we can make a quick demo with one of your live pools first so you can see it.

## Tidewell 2026-12-09 13:11: "This actually sounds really good, love this idea... What would you need from us?"
Researched before asking: the tidewellfi.app/range-orders form takes token to buy (or sell), pay with ETH, price drop % below now, shape (Even / Fast in), and pieces (Auto). The token list sits behind wallet connect, so we could not see it. Zolva only prices stock tokens plus ETH and BTC, so the link works for those tokens only.

### Reply (owner sends)
> Great, glad you like it! We'll do the building on our side. From you we'd only need a few things:
>
> 1. The list of tokens Range Orders support today (we couldn't see it without connecting a wallet). Zolva covers the stock tokens plus ETH and BTC, so we'd start the "Test this range" link on those.
> 2. Whether your Range Order form can take its settings from a link (token, buy or sell, drop %, pieces). If it can, our "back to Tidewell" button opens your form already filled in. If not, a plain link is fine.
> 3. The pool links you'd like us to point to from our NVDA and ETH pages.
> 4. Your logo, and a contact for testing before it goes live.
>
> On our side, we'll build the prefilled test page and send you the link format and a preview to try first. Once you're happy with it, we announce together, both posting and quoting each other.
>
> Sound good?

### Build (needs the owner's yes in the Development session)
- A test page that opens from a link with token address, side (buy or sell), drop % and pieces.
- It runs the existing backtest: how often the price reached that range in the last 30 days, what happened next, and the result vs holding.
- Supported tokens only (address allowlist, never by symbol).
- A back-link to the Tidewell form.
- Plus links on the NVDA and ETH market pages to Tidewell's pools.
- Size egress first (memory: measure DB egress before shipping).
- 2026-12-09: build brief sent to Development (owner's "Yes, send brief"). The build still needs the owner's yes in Development. Waiting on Tidewell for the token list, link params, pool URLs and logo.

## Development built it (2026-12-09): ed3f241, devlog 007e079. Not pushed or deployed yet (needs the owner's yes in Development)
Link: `https://zolvaagent.app/range?token=<address>&side=buy|sell&from=<near %>&to=<far %>&pieces=<1-20|auto>`
- buy: the band is below the price; sell: above. pieces=auto means 4.
- Only stock tokens, ETH and BTC; anything else shows "not covered".
- The page replays the order at each of the last 720 hours, each left open 7 days, and shows: how often it reached the range, what happened 24h after the first fill, and range vs holding.
- Limits shown on the page: hourly closes, Even shape only, no fees or costs counted.
- Back button goes to tidewellfi.app for now. Dev numbers are not for posts.

### Message to Tidewell (send only AFTER the deploy is live; check the example links work first)
> Quick update: the "Test this range" page is ready on our side. Here's the link format:
>
> https://zolvaagent.app/range?token=<address>&side=buy&from=3&to=10&pieces=auto
>
> • token: the token's address (stock tokens, ETH and BTC for now)
> • side: buy (range below the price) or sell (above)
> • from / to: the range in %, near edge first
> • pieces: 1 to 20, or auto
>
> Example with NVDA: https://zolvaagent.app/range?token=0xd0601ce157db5bdc3162bbac2a2c8af5320d9eec&side=buy&from=3&to=10&pieces=auto
>
> It replays that order over the last 30 days and shows how often the range was reached, what happened after, and how it compares with just holding. Two things we don't model yet: the "Fast in" shape (we test Even), and fees.
>
> Could you try it and tell us what you think? Also: which link format should our "back to Tidewell" button use to open your form prefilled? And the pool links for NVDA and ETH, if you'd like those on our market pages. Then we can line up the announcement.

## Tidewell 2026-12-09 (after our 14:14 reply)
1. Every token with a Uniswap LP paired with ETH or USDG is supported. Ours stays narrower: the stock tokens, ETH and BTC; other tokens show "not covered".
2. They'll make their Range Order form accept link params, later today.
3. They'll send a link template that takes any pool address.
4. Logo later today. The contact is this DM.

### Short reply (owner sends)
> Perfect, thank you! No rush, take your time with the day job.
>
> One small idea for the link params: if it's easy, you could use the same names we use on our side, token, side (buy/sell), from, to and pieces, so a range can go back and forth between Zolva and Tidewell without any translating. Totally fine if your form needs something different though.
>
> We'll send you our link and a preview as soon as it's live.
- 2026-12-09: the owner sent the short reply (param names). Waiting on Tidewell for link params, pool template and logo, and on our deploy of /range.
- 2026-12-09: /range is live (checked: NVDA buy and ETH sell example links return 200 with results, Back to Tidewell and the hypothetical label). The update message above can now go out.

## Orbio replied (2026-12-09 16:54): "are you already using Orbio?"
Note: the owner sent the v1 DM (without a bridge). Honest answer: no, Zolva's code does not use Orbio (grep: no hits outside docs). We have only read the docs (llms.txt: wallet key, CREDIT, MCP, tool catalogue).

### Reply (owner sends)
> Not yet, honestly. We've gone through your docs (the wallet key, CREDIT and the MCP), but we haven't run anything through Orbio so far.
>
> We'd like to change that before asking you for anything: we'll connect Orbio's MCP to our own research agents this week and use it for real, so we know the product from the inside. Then if adding our tools still makes sense to you, we can talk about it with actual usage behind it.
>
> Is there anything you'd recommend we start with?

Follow-up if they're fine with it: try the Orbio MCP from a research setup (owner's account, small CREDIT amount). The owner decides whether to buy CREDIT. Never use agent wallet 0x235c.

## Tidewell 2026-12-09 21:53: all details in
- They tested /range ("works well"), and their "Test on Zolva" button is live (stock tokens and BTC).
- Their link params: token, side, to, pieces, shape (even, fast or far), optional quote. They ignore from.
- Pool links: tidewellfi.app/liquidity?token=<addr>.
- Logo is in the DM. Their orders never expire (we test 7 days). They want to test our preview before the announcement.
- Sent to Development the same day: the back link, shapes, a 7-day note and pool links (needs the owner's yes there).

### Reply (owner sends)
> This works great, thank you! And nice, the button is already live.
>
> We'll update our side now:
> • "Back to Tidewell" will open your Range Order form with the same settings, shape included
> • NVDA and ETH market pages will link to your pools
> • a note that Tidewell orders don't expire (we check a 7-day window)
>
> We test the Even shape today. Fast and Far we'll show clearly as "not modelled yet" so nobody is misled.
>
> We'll send you the preview as soon as it's up. Then let's pick a time to announce together: both post, then quote each other. Any day or time that suits you best?
- 2026-12-10: the owner sent the reply (updates coming, asked for an announce time). Waiting on the Development deploy and Tidewell's pick of day and time.

## /range follow-up live (2026-12-10, Worker 681c0b78, commit 3894778), checked
- A link without from starts at the current price.
- even, fast and far are modelled with a linear split (fast with 4 pieces is 40/30/20/10%); the page notes the real split may differ.
- The back link carries the shape. The 7-day note is on the page.
- /markets/NVDA and /markets/ETH link to the Tidewell pools.
- Checked: the test link loads with the 40% level, the expire note and the back link with params; both market pages link their pools.

### Message to Tidewell (owner sends)
> Preview is ready, everything from your list is live:
>
> https://zolvaagent.app/range?token=0xd0601ce157db5bdc3162bbac2a2c8af5320d9eec&side=buy&to=10&pieces=4&shape=fast
>
> • Ranges now start at the current price, like yours (no "from" needed)
> • Even, Fast and Far are all modelled. We split Fast as 40/30/20/10% across 4 pieces, and Far the other way round. If your split is different, send us the weights and we'll match them exactly
> • "Back to Tidewell" opens your form with the same token, side, range, pieces and shape
> • A note that your orders don't expire (we check the first 7 days)
> • Our NVDA and ETH market pages now link to your pools
>
> Give it a try. If it all looks right, which day and time works for the announcement?
- 2026-12-10: the owner sent the preview message (live link; all three shapes modelled; the Tidewell pool link is now on every spot market page, ec45660). Waiting on Tidewell's feedback, their real shape weights, and a day and time to announce. P174 is drafted and on hold in the X session.
- 2026-12-10: the owner sent "Not yet, honestly". Finding afterwards: our Octio pilot (since Nov 30) is paid in Orbio CREDIT, funded by Octio, and Octio posted it publicly tagging Orbio (x.com/octiohq/status/2127702763719016699). Correction to send:
> Small correction to my last message: we actually do use CREDIT already. Since Nov 30 our agents call Octio every hour for stock-token premium data, and each call is paid in CREDIT. Octio posted about it here: https://x.com/octiohq/status/2127702763719016699
> What we haven't done yet is run our own model calls through Orbio, so that's the part we'd like to try next.
- 2026-12-10: the owner sent our draft tweet plus a video. Tidewell: "Nice work, love it! Works exactly like we imagined it would. Love the post too." They asked us to post in about 12 hours. The owner proposes **11:00 WIB = 04:00 UTC, Thursday Dec 11**.
> Thank you, really glad it works the way you pictured it! Would 04:00 UTC tomorrow (Dec 11) work for you? If another time suits you better, just say and we'll go with that. We'll post first, then quote yours.
- Correction: the owner means **23:00 WIB tonight = 16:00 UTC, Wednesday Dec 10** (not 04:00 UTC Dec 11).
> Thank you, really glad it works the way you pictured it! Would 16:00 UTC today work for you? If another time suits you better, just say and we'll go with that. We'll post first, then quote yours.
- 2026-12-10: the owner posted the joint announcement: https://x.com/zolva_agent/status/2131055932868280356. Message to Tidewell:
> We just posted it 🌊 https://x.com/zolva_agent/status/2131055932868280356
> Whenever you're ready, feel free to quote or share it in whatever way suits you, and we'll quote yours too. Thanks again, this was a really fun one to build together!
