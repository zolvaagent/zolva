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
