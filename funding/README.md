# Fund a Zolva wallet from Studio

The optional **Fund with Spice Flow** button appears in the funding step for an approved, enabled Studio wallet with no active live agent. Manual funding stays available. Depositing never selects capital, launches an agent or changes trading permissions.

## Review without sending funds

1. In this folder, run `npm ci`, `npm test`, `npm run typecheck` and `npm run build`. The tests use local fixtures and the build produces static assets in `funding/dist`. None of these commands needs wallet credentials. The checkout is its own package: its packages never ship in Studio, and the main app's `npm test` and `tsc` skip this folder.
2. In an approved test session on an allowed pair of origins, open the live setup in Agent Studio. Confirm the checkout shows the same recipient as Studio. Connecting this same address as payer must stop before a signature.
3. Connect a separate browser wallet. If needed, sign a free ownership message with that wallet to access Spice Flow. A first-time user may need to create a separate funding wallet. No email or Google login is required in checkout.
4. Pick a source asset and review the USDG and ETH shortfalls, maximum gas conversion, route fees and maximum spend from each wallet. Check whether Spicenet covers the fees or a separate balance pays them. Source network gas is additional. **Stop before Confirm funding** for a review without a transfer.

## Return unused funds

Reopen **Fund with Spice Flow** and connect the same paying wallet. Verify it if prompted. Choose **Withdraw** next to the Spice Flow wallet, select an available asset, amount and supported network, then review the fees and amount received. The destination is fixed to the verified paying wallet. The Zolva trading wallet never signs or sends funds. Before signing, `withdraw.ts` also refuses any recipient other than the paying wallet (never the Zolva wallet) and any network the checkout does not fund from.

Withdraw is also available after funding succeeds and when the target is already covered. A pending or unresolved payment must be checked before another transfer. A withdrawal never counts as a Studio deposit. To review without sending funds, close the withdrawal window before confirming.

## Review cases with simulated wallets

- Open Withdraw with a funded Studio wallet. Verify a return to the paying wallet, including fees. Cancel or reject the request and check that no payment was sent. Switch wallets before signing and confirm the old review cannot submit.

- Switch the signed-in account while Studio loads and again with checkout open. The recipient must match the signed session and the current embedded Privy wallet. Confirm that an older launch dialog cannot submit after a login change. Logging out in the same tab should restore the login prompt. A public, random revision cookie scoped to Studio invalidates old views even if the tab missed a login notification. It holds no wallet or login credentials.
- Open the real-money launch dialog with 12 USDG available and a target of 50. Simulate delivery of the remaining 38. The dialog and launch request must stay at 12 until the user reopens the dialog. A drop below the reviewed amount blocks launch.
- Quote a 20 USDG payment with a 0.04 USDG fee. If a separate wallet pays that fee, the combined maximum must show 20.04 USDG. If Spicenet pays, the maximum stays at 20. Verify converted fees show their own asset and cap.
- Simulate a successful source debit with failed credit, an unknown submission and a delayed payout. Switch paying wallets and switch back. The interrupted window may check the original delivery only. An unresolved or unavailable recovery result must never authorize another payment.
- With two different wallet extensions installed, select each separately. An extension that exposes the same provider twice should appear once. Decline a signature before submission or change the quote. The paying wallet should be selectable again.
- Select an asset with insufficient funds, then simulate a top-up and a balance drop. Check that the displayed balance, quote and confirmation agree after each change.
- Reload or close checkout during an uncertain payment. Open it from a second Studio tab, close the first tab and reopen the popup in the second. Verify that the original payment can be checked without another signature. A completed payment needs both balances. A confirmed cancellation allows a new review.

## Deployment

Zolva hosts the checkout itself at `https://fund.zolvaagent.app`: a static Worker (`zolva-fund`, `wrangler.jsonc`), separate from the main app, built from a reviewed commit on main. Deploy it only after the owner's yes: `npm ci && npm run deploy` in this folder. Anyone can check which commit is live at `https://fund.zolvaagent.app/version.json` (`clean` is false if the build had uncommitted changes in `funding/` or `lib/`). The checkout signs users in to Spicenet's Privy app, so Spicenet must list `https://fund.zolvaagent.app` as an allowed origin of that app. Opening the URL directly does not start a deposit. The checkout accepts only an exact Studio origin and the window that opened it. A private browser channel carries the recipient, target, balance updates and the SDK reference for the current review. Zolva's login credentials stay in Studio.

Funding is off unless the variable is set. It is on in production since 2026-12-21: `npm run deploy:prod` builds the main app with `NEXT_PUBLIC_SPICE_FUNDING_ORIGIN=https://fund.zolvaagent.app`. To turn it off, deploy with that variable set to an empty string. With it unset, Studio, login, logout and launch behave exactly as without funding: no revision cookie, no session broadcast, no extra launch checks. With it on, new deposits also need [Spicenet's public pause switch](https://zolva.spicenet.io/funding.json) to return `enabled: true`. Studio reads it without sending cookies, wallet information or a referrer. If Spicenet pauses funding or the check fails, manual transfers remain available. A new payment requires a fresh check. A payment already submitted can still be checked.

Production openers are `https://zolvaagent.app` and `https://www.zolvaagent.app`. The two windows must retain their opener relationship. Local browser fixtures pair `http://localhost:48766` with `http://127.0.0.1:3000` and cannot access the production checkout.

Studio reads both balances from the same Robinhood Chain block. It never trusts a balance supplied by checkout. While Studio stays open, it keeps the current review in memory. Open Studio tabs for the same session and recipient can share the SDK reference to check the original action. Only the backend establishes completion or cancellation.

If all Studio tabs close, the next visit relies on the original funding wallet’s SDK history. A request can still be in flight before it appears there. Reconnect the same paying wallet and verify the outcome before retrying. An empty history alone does not prove a failed payment.
