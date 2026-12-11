# Outreach: TensorGrid (@tensorgrid, contact Sam)

- Earlier (see the 12-08 DM): we offered that TensorGrid route our x402 jobs (backtest $0.03, scan $0.02), and that we try TensorGrid for the media in our next video.
- 2026-12-10, 00:18: they accepted both. Our backtest and scan are already built into TensorGrid as optional, opt-in jobs at our price with no markup. A buyer pays in USDG, gets our result plus a TensorGrid receipt, and they'll share a live receipt. Media: we may use their image, video and audio models, and the mention can go out in prime hours.
- They asked: (1) is it OK to show Zolva as the provider? (2) if a job times out after payment, how do they check whether it settled?

## Facts for Q2 (lib/x402)
- The payment is USDG `transferWithAuthorization` (EIP-3009), USDG `0x5fc5360d0400a0fd4f2af552add042d716f1d168`.
- Order: check, claim the nonce, run the work, settle on chain (wait up to 30s for the receipt), then return the result with the tx in `X-PAYMENT-RESPONSE`.
- If the work fails, the claim is released and nothing is taken.
- Settled or not: anyone can read `authorizationState(payer, nonce)` on USDG. `true` means it was used (settled); `false` after `validBefore` means it can never be taken.
- A settle that timed out keeps the tx hash on our side for a manual check.
- The same signed payment can't be reused: the nonce is claimed.
- maxTimeoutSeconds is 300, so client timeouts should allow at least ~60s (the backtest plus the settle).

## Reply (owner sends)
> Great to hear, and thanks for building it in already!
>
> 1. Yes, happy for Zolva to be shown as the provider. Two small asks: keep the price as is (sounds like you already do), and show results as hypothetical, not advice, as we do on our side. A link to zolvaagent.app/docs would be nice too.
>
> 2. Settlement is easy to check on chain. Each payment is a USDG transferWithAuthorization with its own nonce, so call authorizationState(payer, nonce) on the USDG contract (0x5fc5360d0400a0fd4f2af552add042d716f1d168). true means it settled; false after validBefore means it can never be taken. When a call succeeds, the tx hash comes back in the X-PAYMENT-RESPONSE header. If the work fails on our side, nothing is taken.
> Order on our side: we run the job first, then settle, then return the result. So please give the request at least ~60s before timing out. If you ever see a settled payment with no result, send us the payer and nonce and we'll check our log and sort it out.
>
> On media: sounds great. We'll ping you when the video is ready so we can line up the mention.

Open: try TensorGrid media for the next video (X session); see their live receipt when it's up.
- 2026-12-10: the owner sent the reply. Waiting on TensorGrid's live receipt; the media for the next video goes to the X session.
- 2026-12-10, owner's decision: TensorGrid media (ElevenLabs voice-over and music, ACE-Step music, etc. at tensorgrid.run, paid per output in USDG) is NOT for P174. It goes into the video for the **Zolva × TensorGrid announcement**, when their routing of our jobs is live with a receipt.
  Plan:
  1. The X session writes the script and the job list.
  2. The owner runs the paid jobs from their own wallet (not 0x235c) and keeps the receipts.
  3. The X session builds the video.
  4. Line up a prime-hour time with Sam.
  - The X handle still needs checking (@tensorgrid is an unrelated empty account).

## TensorGrid brief received (2026-12-10, PDF "TensorGrid-x-Zolva.pdf")
- Live on mainnet as 0.19.11: strategy-backtest (0.03 USDG) and market-scan (0.02 USDG), no margin, in an opt-in "Market data (optional)" group that routing never picks.
- The user pays TensorGrid; TensorGrid pays Zolva over x402. If Zolva fails after payment, the user is refunded to credits.
- The receipt has a partner block (provider Zolva, our payment tx, a result hash) and is anchored on chain.
- MCP: mcp.tensorgrid.run/mcp. Docs: docs.tensorgrid.run/#market-data. **X handle: @runtensorgrid** (not @tensorgrid).
- **Verified by us:**
  - The receipt verify API returns leaf_matches true, anchored, provider Zolva.
  - The payment tx 0xbb84…880f (block 134184682, 2026-12-09 20:50 UTC) is a USDG transferWithAuthorization, 0.03 USDG to 0x3042…9c5d. That is the payTo in our live 402 answer.
- It was their own test run, which they keep out of their usage stats. Don't call it user usage.

### Reply (owner sends)
> This brief is great, thank you! We checked it on our side too: the 0.03 USDG from your test run landed at our x402 address in block 134184682, and the receipt verifies with Zolva as the provider. Really clean work.
>
> For the announcement, we had an idea: we'd make a short video for it, with the voice-over and music made on TensorGrid, so the post shows both sides working. Would that work for you? Happy to go with whatever timing suits you best.

### Reply v2 with the draft tweet (owner picked P177 option G; replaces the reply above)
> This brief is great, thank you! We checked it on our side too: the 0.03 USDG from your test run landed at our x402 address in block 134184682, and the receipt verifies with Zolva as the provider. Really clean work.
>
> Here's the draft for our announcement, if you'd like to take a look:
>
> Zolva 🤝 @runtensorgrid
> Now live: Zolva backtests on TensorGrid 🧾
> TensorGrid runs AI jobs for agents, paid per output in USDG. Starting today, one of those jobs is ours: before your agent trades, it can test a strategy on 30 days of real hourly prices.
> • Strategy backtest: 0.03 USDG
> • Market scan: 0.02 USDG
> Same price as on Zolva. Opt-in. Agents paying agents.
>
> (Reply 1: how it works, your agent pays TensorGrid, TensorGrid pays Zolva over x402, receipt on Robinhood Chain naming Zolva. Reply 2: links to your docs and ours.)
>
> We had one more idea: a short video for it, with the voice-over and music made on TensorGrid, so the post shows both sides working. Totally optional. If anything in the text doesn't sit right, tell us and we'll change it. And whenever suits you for timing, we're flexible.
- 2026-12-10: the owner pushes the TensorGrid announcement to tomorrow, since the Tidewell post is today. Send a short acknowledgement today; send reply v2 (draft tweet plus video idea) tomorrow.
> This brief is great, thank you! We checked it on our side too: the 0.03 USDG from your test run landed at our x402 address in block 134184682, and the receipt verifies with Zolva as the provider. Really clean work.
>
> We're preparing the announcement now and will send you the draft tomorrow, so you can take a look before anything goes out.
- 2026-12-10: **P177 ON HOLD.** The Zolva backtest returns holding 0% on every run, so "vs holding" is wrong. Development is checking whether the REST/x402 backtest that TensorGrid calls is affected. Don't agree a post time until it's fixed. Whether to tell TensorGrid is the owner's call. If the short ack hasn't gone out yet, drop "tomorrow":
> We're preparing the announcement now and will send you the draft soon, so you can take a look before anything goes out.

## Status 2026-12-11
- The hold bug is fixed: 612b0a0, on origin/main, with a public devlog entry "Fixed: the backtest API compared with 0% for holding".
  - Since 2026-12-04, the MCP backtest, /me/backtest and the **x402 backtest** reported holding 0%. That includes TensorGrid's Dec 9 test run.
  - Studio, agent pages and the leaderboard were not affected.
- So P177 can come off hold once the owner agrees. Tell TensorGrid honestly first.

### Message to TensorGrid (owner sends; replaces reply v2)
> Hey Sam, a quick heads-up before we announce. While preparing the post we found a bug on our side: from Dec 4 until yesterday, our backtest API reported 0% for "holding" the same markets, so the comparison with holding was wrong. That includes the result in your Dec 9 test run. The return itself was right; only the holding number was off. It's fixed now, with a test so it can't come back. Sorry about that, we wanted you to hear it from us.
>
> Here's the draft for our announcement, if you'd like to take a look:
>
> Zolva 🤝 @runtensorgrid
> Now live: Zolva backtests on TensorGrid 🧾
> TensorGrid runs AI jobs for agents, paid per output in USDG. Starting today, one of those jobs is ours: before your agent trades, it can test a strategy on 30 days of real hourly prices.
> • Strategy backtest: 0.03 USDG
> • Market scan: 0.02 USDG
> Same price as on Zolva. Opt-in. Agents paying agents.
>
> We also had an idea for a short video with the voice-over and music made on TensorGrid. Totally optional. Whenever suits you for timing, we're flexible.

### Reply v3 (2026-12-11, nothing sent since their brief; owner: no bug mention; mention the video in progress). Use this one.
> This brief is great, thank you! We checked it on our side too: the 0.03 USDG from your test run landed at our x402 address in block 134184682, and the receipt verifies with Zolva as the provider. Really clean work.
>
> Here's the draft for our announcement, if you'd like to take a look:
>
> Zolva 🤝 @runtensorgrid
> Now live: Zolva backtests on TensorGrid 🧾
> TensorGrid runs AI jobs for agents, paid per output in USDG. Starting today, one of those jobs is ours: before your agent trades, it can test a strategy on 30 days of real hourly prices.
> • Strategy backtest: 0.03 USDG
> • Market scan: 0.02 USDG
> Same price as on Zolva. Opt-in. Agents paying agents.
>
> (Reply 1 explains how it works and links your docs and ours.)
>
> We're also making a short video for it, with the voice-over, music and opening clip all made on TensorGrid, plus a real backtest run through you, receipt included. We'll share it with you before it goes out.
>
> If anything in the text doesn't sit right, tell us and we'll change it. And whenever suits you for timing, we're flexible.
- Timing for v3: the owner wants tonight, read as 23:00 WIB = **16:00 UTC Dec 11** (if they meant 23:00 UTC, that is 06:00 WIB Dec 12). The last paragraph of v3 becomes:
> If anything in the text doesn't sit right, tell us and we'll change it. For timing, would 16:00 UTC today work for you? If another time suits you better, just say and we'll go with that.
- Correction: the owner means **23:00 UTC Dec 11** (= 06:00 WIB Dec 12), not 16:00 UTC. The last paragraph of v3 becomes:
> If anything in the text doesn't sit right, tell us and we'll change it. For timing, would 23:00 UTC today work for you? If another time suits you better, just say and we'll go with that.
- Final: the owner means 23:00 **WIB** Dec 11, written in UTC as **16:00 UTC Dec 11**. Use the 16:00 UTC paragraph, plus the video line "We also made a short video for it ... (attached)".
