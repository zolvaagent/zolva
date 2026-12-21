# Outreach: Siro (@siro_agent)

## 2026-12-20: inbound DM (message request, sent Thu Dec 17)
They proposed that Siro be another door to our x402 backtest:
- Agents come to Siro for models, images and on-chain data.
- Siro's discovery points agents to outside x402 services, and the agents pay Zolva directly at our price. Siro takes no cut.
- Siro runs one paid call itself first, then lists us with our docs.
- They asked whether to start with the backtest or the market scan.

### Research
- **Product:** "Super Intelligence Router", an x402 router on Robinhood Chain (siroagent.com, joined X Oct 2026, 317 followers).
  - 72 tools with fixed USD prices quoted before signing.
  - Paid in USDG on Robinhood Chain or USDC on Base, Solana, Arbitrum and Polygon.
  - Ways in: remote MCP, CLI with capped wallets (default $0.10 a call, $1 a day), OpenAPI.
  - Settles only after a result, and lists failed calls publicly (/api/failures). Looks like a real, careful product.
- **Discovery already lists Robinhood Chain projects:** scroogexchange (rug scan), octio, PrivateOmen, flopx, TensorGrid.
- **$SIRO token** (0x4471…8497, Uniswap on Robinhood Chain, pool created Nov 30): mcap about $12.5K, liquidity about $8.6K.
  - Marketing leans on the token: holder discounts on Siro tools, weekly buy-and-burn, 15M $SIRO rewards to the first paying wallets.
- **Their wallet isn't ours:** fine for us as long as nothing ties Zolva to $SIRO.
- **Protocol:** Siro speaks x402 v2 (exact). Our endpoints say "x402 v1, exact scheme" (zolvaagent.app/api/x402/v1). Possible client mismatch: ask, don't assume.

### Fit
Good. It's a free distribution door on our own chain, payment comes straight to our payTo (0x3042…9c5d), and it's checkable on chain.

### Hard lines
- No $SIRO tie-in: no holder discount on Zolva's price, no token mention or reward campaign with our name.
- No "partnership" wording.
- After their test call, verify the USDG transfer to payTo on chain before saying anything public.

### Reply (owner accepts the request, then sends; short messages)
> hey, thanks for reaching out 🙌 the public failures list is a really nice touch, rare to see that
> love it. let's start with the backtest: POST zolvaagent.app/api/x402/v1/backtest, $0.03 USDG on Robinhood Chain. it's the cleanest "check before you risk money" call
> all four paid calls (backtest, scan, two vol trend signals) with prices are here: zolvaagent.app/api/x402/v1, docs at zolvaagent.app/docs/premium-api. bad input gets a 400 before any quote, so a typo costs nothing
> one heads up: we're on x402 v1, exact scheme. if your client only speaks v2, tell us and we'll look at it
> once your test call lands we'll check it on our side, then happy to see it listed

## 2026-12-20: reply sent
The owner sent the 5-message reply. The owner then asked for a tweet; it was handed to the X session (posts are drafted there). The tweet goes out only after Siro's test call is verified on chain and the listing is live.

## 2026-12-20: test call verified, listing live
- **Tx** 0x2e09cdcd…fc8213 (block 142663877, 14:41:36 UTC): status 1, 0.03 USDG from 0x77875ca3e5077493d8b2d4f273d7d4a740da70ad to our payTo. Verified via RPC.
- **Their run:** NVDA + ETH, mean_reversion, 30 days. It lost to holding.
- **Listing:** siroagent.com/api/discover?q=backtest returns our entry with `featured: "Zolva"`.
  - Every claim is accurate: momentum/mean_reversion/custom, 1–3 markets, 1–30 days, 0.5% per fill (COST_RATE 0.005), refused requests not charged.
  - icon and outputExample are null; we offer our logo.
- **The X session is clear to post** (told the same day).

### Reply (owner sends)
> confirmed on our side ✅ 0.03 USDG landed, block 142663877
> and honestly that's the best first result. a backtest that says "just hold" saved someone real money
> the listing reads right, every line matches what the endpoint does. only thing missing is the icon, our square logo: zolvaagent.app/brand/mark-square/logo-zolva-black-1024.png
> we'll share it on our side too 🙌

## 2026-12-21: logo up
Siro: "Your logo is up, It shows next to the backtest in Ask and in search now." Verified: /api/discover?q=backtest returns icon https://siroagent.com/logos/zolva.png and featured "Zolva". The owner had shared the P197 text with them in the DM.

### Reply (owner sends, one or two)
> perfect, looks great, thank you 🙏
> P197 posted: "here it is: <P197 link>, tagged you" / not yet: "our post goes up soon, we'll tag you"
