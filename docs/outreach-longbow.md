# Longbow (@longbowlend) outreach

Longbow (longbow.finance) is a Morpho Blue lending protocol on Robinhood Chain: stock tokens, ETFs, ETH and cbBTC as collateral, USDG loans. Builders program: 50% of the performance fee for volume brought through a builder code, monthly in USDG from $100 attributed volume. Wording: an **integration**, not a partnership.

## Status (2026-11-18)

- 2026-11-13: step 1 live: `lib/longbow.ts` reads `/api/markets` (3 h cache), `longbow: { lltvPct, url }` on public API + MCP markets, one line on `/markets/<symbol>`.
- 2026-11-13: owner DMed twice (plan: builder-code borrow links via `/api/borrow-plan`, idle live-agent USDG into a Longbow vault; two questions).
- 2026-11-14: builder code **Z68EKTE** registered with a Zolva-only wallet; `?builder=Z68EKTE` on every Longbow link (commit c97fda8).
- **2026-11-18: Longbow replied, positive.** Answers:
  - Reads every few hours: use `/api/markets` (rates, utilization, caps, oracle status in one call). MCP is for agents acting live. Check `feedAgeSec` and `feedFrozen`: stock feeds pause outside market hours.
  - Attribution: deposits from agent wallets **owned by our users** count. **Self-referral = wallets we control ourselves (treasury, team).** Those do not count.
  - Their ideas: show **borrow rate and available liquidity next to the LLTV** (both in `/api/markets`); later plug live agents into **Autopilot** to borrow through their MCP.
- 2026-11-18: owner approved steps 2 and 3. Development built them: commit 374ee3a on origin/main eeb5975, local copy d6b5720. API/MCP `longbow: { lltvPct, borrowAprPct, availableUsdg, feedFrozen, url }`, 1 h cache, "Rates change; not investment advice". Not pushed or deployed yet (owner yes needed). Rate hidden only on `feedFrozen`; a stale but unfrozen feed (AAPL feedAgeSec 15,350 on 11-18) still shows its rate.
- 2026-11-18: Z68EKTE payout wallet **confirmed by the owner: 0x46f1…87bb** (shown as the code's owner on longbow.finance/builders). Not agent wallet 0x235c. Do not borrow or deposit through our own links from it: that is self-referral.
- 2026-11-18: **live.** Pushed 3034504, deployed version 1f5d785f. Checked: production `/api/public/v1/markets/NVDA` returns lltvPct 62.5, borrowAprPct 0.24, availableUsdg 244.96, feedFrozen false, builder link.
- 2026-11-18 08:51: owner SENT the earlier reply version (3 messages: Z68EKTE live; rate + liquidity + feedFrozen "over the coming days"; vault and Autopilot later; plan-endpoint question for Core USDG deposits). It went out before the feature shipped at ~09:00.
- Next: owner sends the short shipped follow-up below; then wait for Longbow's answer on the plan endpoint.

## What `/api/markets` gives (read 2026-11-18, 79 markets)

Fields we need: `borrowAPR` (percent, 1.46 = 1.46%), `supplyAPR`, `availableToBorrow` (USDG), `utilization`, `feedAgeSec`, `feedFrozen`, `marketHours`. Liquidity on our tokens is still thin: TSLA 289, NVDA 245, META 66, most 0 to 30 USDG; SPY and PLTR are 100% utilized (PLTR borrow APR 51%). Most borrow APRs are 0.03% to 0.4%.

## Plan for Development (needs the owner's yes first)

1. **Builder code: already claimed, nothing to do.** Z68EKTE exists since 2026-11-14. Check only that its payout wallet is not agent wallet 0x235c (agent-only). Never test attribution with our own wallets: owner, team or treasury volume is self-referral and earns nothing.
2. **Reads: already on `/api/markets`, add the feed check.** Parse `feedAgeSec` / `feedFrozen`. When frozen (or stale outside market hours), keep the listing but show "price feed paused (market closed)" instead of the rate. Shorten the cache from 3 h to about 1 h, since rates and liquidity now show.
3. **Borrow rate + available liquidity next to LLTV.** On `/markets/<symbol>` and in the API/MCP `longbow` field (`borrowAprPct`, `availableUsdg`, `feedFrozen`). This reverses the 2026-11-13 choice to hide liquidity because small numbers look broken. Longbow asked for it, and honest small numbers are fine. Show "0 available" for fully used markets. Keep the "Outside link, not advice" note, and add "Rates change; not investment advice."
4. **Idle USDG into a Longbow vault (live agents): later, not now.** Reasons:
   - Today the only live wallet is the owner's 0x235c. That is self-referral, so it earns no builder fee.
   - Supply APRs are mostly 0% to 2.4%: cents a year on a small balance.
   - It needs a Privy policy change (allow the vault's deposit/withdraw calls), which is security work.
   - The runner must withdraw before each buy.
   - Start when the invite-only live beta opens to users.
   - Vault facts (public, checked 2026-11-18): `/api/vaults` lists **Longbow Core USDG** at `0x026df18fbd2A7639089D0a16293383ec687A5Ca1`, APY 1.64%, 77,618 USDG in deposits, 10% performance fee. On chain, `asset()` returns USDG, and `totalAssets()` and `convertToAssets()` answer: an ERC-4626 vault. A plain `deposit()` carries no builder code, so attributed deposits must go through Longbow's plan endpoint with builderCode. Check that in their builder docs before building.
5. **Autopilot via their MCP: later, owner decision.** Borrowing is leverage, and Zolva's live agents are no-leverage today. Revisit after the live beta.
6. **In-page borrow plan (`/api/borrow-plan` with builderCode, signed in the user's wallet): not now.** The builder-code links already attribute, and liquidity is too thin to justify a signing flow. Revisit when liquidity grows.

Steps 2 and 3 are one small change: about half a day, $0, no new package.

## Follow-up (owner sends, same DM thread)

> Quick update: that shipped already 🙂 Borrow rate and available liquidity now sit next to the LLTV, and paused stock feeds show as paused instead of a stale rate. e.g. zolvaagent.app/markets/NVDA

## Post heads-up (owner sends, same DM thread, drafted 2026-11-18)

Goal: tell Longbow we will post about the integration, make clear we do not call it a partnership, and promise the link. If the shipped follow-up above is not sent yet, send version A instead of both.

A. Combined with the shipped follow-up:

> Quick update: that shipped already 🙂 Borrow rate and available liquidity now sit next to the LLTV, and paused stock feeds show as paused instead of a stale rate. e.g. zolvaagent.app/markets/NVDA
>
> We'd like to post about it on X: what we built on top of your API, tagging you. We'll frame it as an integration on our side, not a partnership. I'll drop the link here once it's up, in case you want to take a look 🙌

B. If the follow-up already went out:

> Heads up: we're going to post about this on X, showing the borrow rate and liquidity we now pull from your API on our stock pages, with a tag. We'll frame it as an integration on our side, not a partnership. I'll share the link here once it's live 🙌

Post: P93 in docs/x/tweets-3.md (local), with video/demo/zolva-longbow-rates-steady-1920x1080.mp4 (22.2 s, real PLTR/NVDA cards, $0). Send the post link in this thread after posting.

Post wording rule: "built on Longbow's data" / "integration". No "partner" or "partnership". A "Zolva × Longbow" lockup can read as a partnership, so prefer plain text. Rates and liquidity come with "not investment advice".

## Reply draft (sent 2026-11-18 08:51 in an earlier version, kept for reference)

> Thanks a lot, super helpful!
>
> Our builder code Z68EKTE is already live on every Longbow link on our stock pages and in our API/MCP.
>
> And your ideas are already live: borrow rate and available liquidity now sit next to the LLTV on our stock pages and in our API/MCP, with a feedFrozen check that flags paused stock feeds instead of showing stale numbers. E.g. zolvaagent.app/markets/NVDA
>
> The idle USDG vault (Core USDG) and Autopilot come once our live agents open to users. Right now real money still runs only on our own wallet, so it would count as self-referral anyway.
>
> Quick check for then: we'd route deposits into Core USDG (0x026d…5Ca1) through your plan endpoint with builderCode, since a direct ERC-4626 deposit wouldn't carry the code. Is that the right path?
