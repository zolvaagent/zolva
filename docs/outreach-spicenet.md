# Spicenet (@spicenet)

## Inbound DM (2026-12-16, 20:55)
Their pitch, in their words:
- "We can make Zolva Agent multichain so users can deposit with any token across 9 chains through a seamless UX in your frontend."
- No fragmentation, no redeploys, no manual bridging.
- "We'll build the integration for you for free in a few days."
- An incentive campaign "for every new integration to introduce the app to our 200k+ Portal participants".
- "Open to seeing how it would look?"

## Research (2026-12-17)
- This is the real @spicenet: since 2024, 70K followers, $5M Series A (Oct 2026) led by DAO5 with Babylon and Accomplice.
- Products:
  - Spice Stocks: tokenized stock spot through Aero, leverage through Veranta, earn through Superform.
  - Spice Flow: chain-abstracted deposits, past $20M volume on Dec 11.
- Engagement is high: 20–57K views on market listing posts.
- **Already live on Robinhood Chain:** Spice Flow on PARE (@PareStocks), from Sept 2026. Users trade on PARE from Ethereum, Arbitrum, Base, Polygon, BNB, Monad, Citrea or Robinhood with no gas, no bridging and no network switching. PARE was their second mainnet integration, followed by a "trade on PARE, earn Spice Points" campaign.
- Fit:
  - Our live funding step needs USDG plus ETH gas on Robinhood Chain in the user's own wallet. Spice Flow solves that inside our frontend, gasless, from EVM chains.
  - It complements RAVN: RAVN covers native BTC and SOL by link-out, Spice Flow covers embedded EVM deposits. No need to choose yet.
- Cautions:
  - Their code would sit in our money path. Development reviews every line, and funds must land only in the user's own wallet.
  - Live is by application. A points campaign brings farmers, and Zolva is closed to US persons. Any campaign terms need the owner's yes; never promise rewards to holders.
  - Spice Stocks also trades tokenized stocks, so there's a little overlap, but they're a brokerage, not agents.
- Verdict: yes, see how it would look. It's free, and they have a proven Robinhood Chain integration.

## Reply (owner sends; accept first; short messages)
> hey Spicenet team, thanks for reaching out! 🌶️
> saw Spice Flow live on PARE on Robinhood Chain, that's pretty much the exact problem we have
> today our live setup asks users to bring USDG + some ETH for gas on Robinhood Chain into their own Zolva wallet, and that's where people drop off
> so yes, we'd love to see how it would look
> one note so it fits: live trading on Zolva is by application for now, and funds always land in the user's own wallet. happy to walk you through the flow

## Owner worry: will they ask for money? (2026-12-17)
- Their DM says: "We'll build the integration for you for free in a few days." The account is the real @spicenet (handle matches, 70K followers, funded), not an impersonator.
- The usual cost tricks in "free integration plus campaign" deals, and our line on each:
  - a campaign fee, or "you fund the reward pool" → no
  - a token allocation to their community or Portal → no
  - a paid listing or "launch package" → no
  - a wallet, keys, or a contract approval from us → never
- Spice Points are their own points; on PARE the campaign was "trade on PARE, earn Spice Points". So the campaign is probably theirs to fund, but confirm it in writing before any build.
- Message to add (owner sends, light):
> quick one before anything: just to be sure we're aligned, the integration and the campaign come at no cost on our side, right? no fees, no token allocation?

- 2026-12-17: the owner sent the reply (5 short messages) and the no-cost check. Waiting for their mockup or answer. If they mention any fee, token allocation or wallet/approval request, we step back politely.

## 2026-12-17 21:14: Spicenet answered the cost check: "correct, yes!"
No fees, no token allocation, in writing. Next step is to see their mockup. Our code is public, so they can see the funding step themselves.

Reply (owner sends; short messages):
> perfect, thank you! 🙌
> our code is public if it helps: github.com/zolvaagent/zolva. the funding step is in components/app/LiveSetup.tsx
> the one thing that has to stay true: the deposit lands as USDG (plus a bit of ETH for gas) in the user's own wallet on Robinhood Chain
> send the mockup over whenever it's ready, we'll take a look

- 2026-12-17: the owner sent the next-step reply (repo link, the funding-step rule, "send the mockup"). Waiting for their mockup.
- 2026-12-17 21:25: Spicenet: "oh awesome ill dive into that now". They are reading the repo; the mockup is next. No reply needed.

## 2026-12-17 ~21:30 WIB (14:30 UTC): Spicenet's proposal and a 27s mockup video
- "We can integrate directly into your existing Privy wallet setup, keeping your application process and trading permissions unchanged."
- Users fund their Zolva wallet from other chains and receive USDG for trading plus ETH for gas, with no manual bridging.
- They could also extend it to recurring buys, so a DCA plan is funded from assets held elsewhere.
- "Since your code is public, we can start building your integration for you right now."

### What their build would touch (code map)
- `components/app/LiveSetup.tsx`: step 2 "Fund your wallet" is a plain line (send USDG + a little ETH to the address, then a balance and Refresh). Ready means `usdg >= 10` and `eth >= MIN_GAS_ETH` (0.00002). `useLiveWallet` holds the status (`/api/live/setup`) and the "Allow Zolva" signer step; the deposit belongs in the funding step only.
- `components/app/RecurringBuy.tsx` (DCA in the swap card): uses `useLiveWallet`; its `dca__fund` lines say "Send USDG (and ETH for gas)". The DCA agent (`dcaHour` in `lib/engine/engine.ts`) buys from the Privy wallet through the signer. "Funding a DCA plan from elsewhere" can only mean a deposit widget here too, never a standing pull from another chain.
- `components/ui/PrivyIsland.tsx`: Privy is set up for email and Google login only, with `supportedChains: [ROBINHOOD_CHAIN]`. The embedded wallet holds nothing on other chains, so the source is the user's own wallet on that chain and the destination is the Privy address. Changing the Privy config (adding chains, login methods, wallet creation) is a review flag.
- `lib/live/onboard.ts` + `lib/live/contracts.ts` (`livePolicyRules`): a per-wallet Privy policy (only router approvals and Uniswap swaps of allowlisted tokens, paid back to the same wallet) and the spot cap from `live_settings`. `lib/live/applications.ts` is the application gate. None of this needs to change for a deposit.

### Hard lines for their PR (and for the review brief)
1. Deposits land only in the user's own Privy wallet on Robinhood Chain, as USDG plus a little ETH for gas. The destination is the logged-in user's address, never one their API returns.
2. No change to the signer policy (`lib/live/onboard.ts`, `contracts.ts`), the spot cap, the application gate (`applications.ts`, `LiveApply`) or `lib/engine/`.
3. No new approvals from the Zolva trading wallet to third-party contracts. The deposit is signed on the source chain from the user's own wallet; anything it needs is approved there, once, for that deposit.
4. No server secrets in client code. If a key is needed, it goes through `lib/env.ts` on the server (a public client ID is fine).
5. Frontend only. No new DB reads per page or per poll without egress numbers (Supabase egress took prod down on 2026-12-05). Polling balances after a deposit uses the chain or the existing `/api/live/setup`, at a sane rate.
6. Every route fee and the expected USDG/ETH amounts are shown to the user before they confirm. No integrator fee to Zolva (owner's decision if that ever changes).
7. No change to `PrivyIsland.tsx` config without a clear reason in the PR.
8. Funding first. Recurring buys come later, after funding works.

### Overlap with RAVN (internal only; never tell either partner about the other)
RAVN (`docs/outreach-ravn.md`) is an outbound link for native BTC and SOL. Spicenet is an embedded deposit from EVM chains. Both can sit in the funding step; Development decides the UI.

### Reply (owner sends; short messages, one per block)
> thanks for the mockup, looks great! yes, go ahead 🙌

> let's start with funding only. recurring buys can come after, once funding works well

> could you send it as a PR on github.com/zolvaagent/zolva? it sits right where users' money moves, so we review and test everything on our side before anything ships

> a few things that need to stay true:
> - deposits land only in the user's own Zolva wallet on Robinhood Chain, as USDG plus a bit of ETH for gas
> - no changes to our signer setup, limits, application step or trading engine
> - no new token approvals from the Zolva wallet
> - frontend only: no secret keys in client code, no new calls to our backend or database
> - any route fee shown to the user before they confirm

> if anything on our side is unclear while you build, just ask here 🙏

Not promised: a launch date or a campaign date. Campaign terms (points, Portal, dates) still need the owner's yes, and must not promise rewards for using Zolva or holding ZOLVA (closed to US persons, live by application).

Next: when their PR lands, write the review brief for Development (`local_ea3c0b41-2621-47f8-ba93-eebf38c35d16`) from the hard lines above and send it only after the owner says yes. Never merge, push or deploy from this thread.

## Track record deep check (2026-12-17, owner asked: why would a 70K gold-check account come to us first?)
Sources: X API (their timeline, third-party posts, PARE's posts), web search (TokenPost, dealroom, avoid.net, spicenet.io).

**Real company, no incidents found**
- Account created 2024-07-26, formerly @spicenetio (old links still say spicenetio). Founders per avoid.net: Karthik Pariti and Matthew McConnell (@Peprika_Inferno, "Matt | Spicenet"; he met PARE). Kingston, Canada plus a Bengaluru team, founded 2023.
- Funding: seed of about $3M (Dec 2024, Hack VC + Magnus Capital; sources disagree, $3M vs $3.4M), then a $5M Series A on 2026-10-27 led by dao5 with Babylon and Accomplice/Astrarizon. Total about $8M.
- Audits: Pashov (Spice Flow Rust settlement code, 2026-04) and Hashlock (2025-11). No hacks, exploits, regulatory actions or scam reports found. The avoid.net page is an AI-written summary, last updated 2026-12-01; useful as a pointer, not proof.
- The gold check is X's paid Verified Organizations badge. It proves they pay X, not that they are trustworthy.

**Why they approach small apps first: they are farming integrations before their token**
- They have no token yet. $SPICE TGE was expected Q3 2026, slipped, and is now "Q1 2027". In Oct 2026 they publicly acknowledged the missed date. The Series A post says the money is for Spice Edge, the SPICE token and liquidity.
- The "200K+ Portal participants" (PARE said about 350K wallets) are mostly airdrop farmers. Dozens of airdrop-guide accounts (EN, CN, VI) post "Spicenet airdrop, free, farm Spice Points" with referral links.
- Each new integration becomes a Portal campaign. Satsuma (2026-11-04 to 11-11): "do 3 actions of $5+ through Spice Flow, earn Spice Points". PARE (Sept 2026): "trade on PARE, earn Spice Points". PARE was a two-week-old account with about 5K followers when it signed on. So approaching small new Robinhood Chain apps is their normal business development, not something special about us.
- Engagement looks campaign-driven. Likes sit at 220–300 on almost every post, whether it got 22K or 100K views. Announcement posts get unusually many replies (108–146), which is typical for points tasks.
- "Spice Flow crossed $20M volume" (Dec 11) likely includes a lot of points-incentivised volume. TokenPost earlier reported only about $160K in beta volume.
- Spice Stocks, their own app, trades tokenized stocks with leverage, the same users we want. That's a small overlap, not a blocker.

**What this means for Zolva**
- Safe to keep going: there's no cost to us (confirmed in writing), the company is real and audited, and the money stays in the user's own wallet under our hard lines.
- What they get: an integration count and campaign volume before their TGE. What we get: free deposit code and reach. That's a fair trade if we control it.
- Risk is the campaign, not the code. A "do 3 actions of $5" campaign brings farmers: they'd spam the live application (closed to US persons) and leave after the points. If a campaign happens, it should be paper-trading tasks (create or follow an agent), never "deposit or trade real money for points". Live access stays by application. The owner decides the terms.
- Their PR still gets the full review. Their incentive is to ship fast for the campaign; ours is to protect the money path. No date pressure.

## 2026-12-18: reply sent, PR check
- The owner sent 4 of the 5 messages (go ahead, funding first, PR on our repo, ask if unclear). The hard-lines message was not sent. Spicenet: "got it!"
- PR check (gh, zolvaagent/zolva): no PR from Spicenet yet. The only open PR is a dependabot bump. Forks: `groovyq7/zolva` (pushed 2026-12-16 08:02 UTC, before their go-ahead; identical to main, no commits; anonymous account) and `nebulamji/zolva` (the closed ERC-1271 PR). Nothing to review yet.
- 2026-12-18: the owner sent the hard-lines message. All 5 messages are now sent. Waiting for their PR.

## 2026-12-20 12:31 WIB (05:31 UTC): Spicenet sent PR #10
Their message: integration finished, tested with real funds (USDC on Ethereum → 10.000138 USDG + 0.00002 ETH in a Zolva wallet, in their private test environment). Scoped to funding; signer, application, limits and engine untouched; no approvals from the Zolva wallet; no backend changes; fees shown before confirm. "everything is enabled on our end, so you just need to review, merge and deploy."

PR: https://github.com/zolvaagent/zolva/pull/10 (fork groovyq7/zolva, head bae0775; replaces #9, closed 2026-12-18). 33 files, +2096/-26. Full review brief for Development: shared notes `spicenet-pr10-review-brief.md` (not sent yet; owner's yes first).

Our quick read (not a full review):
- Good: the Zolva wallet only receives; no approvals from it; no new API or DB reads; signer, application gate, cap and engine files untouched; Studio re-reads balances from chain itself.
- Not as agreed / needs a decision:
  1. The checkout is a popup hosted by Spicenet at zolva.spicenet.io. The code in `funding/` is what they say they serve, but they can change it any time, so the money step runs on their page.
  2. It is on by default after merge. Spicenet's `funding.json` switch turns it on; we'd want it opt-in on our side.
  3. Payments pass through a separate "Funding wallet" that the user gets in Spicenet's own Privy app (EIP-7702). Leftovers can stay there, so recovery goes through Spice Flow.
  4. It touches more than the funding step: logout behaviour, a new login cookie, the Studio form (all users) and launch-dialog checks.
  5. It adds a prerelease dependency (`@spicenet-io/spiceflow-core@0.11.0-private-rpc.1`) plus wagmi, react-query, ox and esbuild, all for the checkout bundle they host.
  6. Their own gaps: tested on their test Privy app; sign-in on our prod domains and recovery after a failed payout not verified.

Holding reply (owner sends; no date):
> thanks, that was fast! 🌶️

> we're going through the PR now. it touches the money path so we'll take our time with it, and we'll come back with notes

Not to send yet: change requests. Wait for Development's review, then draft them.

- 2026-12-20: with the owner's yes, the review brief for PR #10 went to Development (local_ea3c0b41). Waiting for their verdict and change list; then draft the change requests for Spicenet.

## 2026-12-20: Development's verdict on PR #10: changes needed, don't merge as is
Full result: shared notes `local_eec83ac2.../spicenet-pr10-review-result.md`. Static review only (deps not installed, tests not run).
- All 5 of our findings confirmed. Finding 4 is worse than we thought: the revision cookie and BroadcastChannel run even with funding off, and the live launch is gated on that cookie for every live user. That's a regression risk.
- New findings: the popup can send unlimited sync requests (each one is an RPC read); the overrides force an untested combination (spiceflow-ui built for core 0.10.3 + react 18); the lockfile pulls in @swapper-finance/deposit-sdk.
- OK: no approvals from the Zolva wallet, no new API or DB reads, signer, cap, application gate and engine untouched.

Owner decision open: accept a checkout hosted by Spicenet (with a version we can match), or host the reviewed build ourselves. Our recommendation: accept theirs with /version.json + a reproducible build. Hosting it ourselves means we'd own their SDK upgrades.

Change-request DMs (owner sends; short messages):
> thanks for the PR, really clean work, and the onchain test helps a lot 🙏 we went through it, a few changes before we can merge

> first, activation: funding stays off until we switch it on from our side. your funding.json can stay as a pause switch

> we'd like to host the checkout ourselves, on a separate subdomain we control, built from the commit we reviewed. could funding/ get its own package.json so its deps stay out of our main app? when we're ready we'll share the subdomain for your Privy app's allowed origins, and a heads-up whenever the SDK or API changes would help a lot

> on the Studio side: the revision cookie and session channel should only run when funding is on, with no rotation on a failed sign-in and no gate on the live launch when funding is off. the logout and form changes are good catches, but could they go in a separate PR with a short note on each?

> for users: a line in the checkout about leftovers in the Spice Flow wallet and how to get them back, plus the 7702 delegate address (audited? upgradeable?)

> and a few small ones: a stable spiceflow-core release without the version override (or why it's needed), what deposit-sdk does in the flow, a throttle on sync requests from the popup, and why Elysium is in the chain list. no rush on our side, happy to look again once it's updated

- 2026-12-20: owner decision: **we host the checkout** (not Spicenet). DMs 2 and 3 above were rewritten for that: opt-in on our side, their funding.json stays a pause switch, and funding/ gets its own package.json. We build and deploy it on a separate subdomain we control; they add it to their Privy app's allowed origins. Tradeoff: we own SDK upgrades and need their heads-up on API changes. Development told.

## 2026-12-20: owner: "sebisa mungkin tidak menyusahkan mereka, kita saja yang banyak effort"
The change list is no longer sent to Spicenet. We adapt their PR ourselves (Development, in a wip/ branch on top of their commits, keeping their authorship). That covers:
- opt-in env var
- checkout hosted by us, with funding/ getting its own package.json
- the cookie and launch gate running only when funding is on
- logout and form changes split out
- the sync throttle
- dropping Elysium
- the leftover line in the UI

We only ask Spicenet what only they can answer or do. **These replace the 6 change-request DMs above (don't send those).**

> thanks for the PR, really clean work, and the onchain test helps a lot 🙏

> we'll take it from here: we'll host the checkout on our side and do a few small tweaks around how it's switched on in Studio. nothing you need to redo

> a few quick questions when you have a sec:
> - what's the 7702 delegate address?
> - if some funds stay in the Spice Flow wallet, how does a user get them back?
> - should we stay on spiceflow-core 0.11.0-private-rpc.1, and what does deposit-sdk do in the flow?

> one small thing on your side: could you add https://fund.zolvaagent.app to the allowed origins of your Privy app? that's where we'll host the checkout. and a heads-up whenever the SDK or API changes would help a lot 🙌

- 2026-12-20: owner: no audit questions (Zolva has no audit either). The 7702 question now only asks for the delegate address.

## 2026-12-20: Development adapted the PR (local branch wip/spice-funding, worktree .tmp/spice-funding)
Spicenet's 4 commits (authorship kept) plus our 3abf94f, rebased on main. Not merged, pushed or deployed.
- Off by default; on only when we set NEXT_PUBLIC_SPICE_FUNDING_ORIGIN. Spicenet's funding.json is only a pause switch.
- Checkout at https://fund.zolvaagent.app, a static Worker `zolva-fund` (funding/wrangler.jsonc), with /version.json showing the live commit.
- funding/ is its own package with its own lockfile; root package.json and lockfile are identical to main.
- With funding off, login, logout and launch behave as on main. No rotation on a failed login. The logout and form changes are dropped.
- Popup sync throttled to one read per 3s. Elysium removed. Leftover line added to the checkout.
- Checks: root tsc, eslint and 896 tests pass; funding/ typecheck and 47 tests pass; the zolva-fund dry-run deploy works. Not verified: a logged-in live launch and the real funding flow (needs the Worker deployed and Spicenet's Privy origin).
- Owner yes needed, each separately: merge into main → push → deploy zolva-fund (first deploy creates the DNS) → set the env var and deploy pitwise.
- DM 4 now names the subdomain, so Spicenet only has to add the origin once.

- 2026-12-20: owner said "Yes, merge it". Merge only (no push, no deploy) handed to Development.

## 2026-12-20 23:30 WIB (16:30 UTC): Spicenet's answers
The owner sent the 4 light DMs (the 4th in its older form: "later we'll send you our checkout subdomain…"). Development merged the adapted PR into main (862e1a6, checkoutOrigin https://fund.zolvaagent.app); not pushed or deployed.
- 7702 delegate on Robinhood Chain and Ethereum: 0x5884Bff4876C979271E65D2feA8D0CF3bF6E6CcC. Only the separate Spice Flow wallet delegates; Zolva wallets and paying wallets don't. Development checks it on chain.
- Leftovers: the user reconnects the same paying wallet to get back to their Spice Flow wallet. Their SDK has a SpiceWithdraw component that sends funds back to the external wallet; they recommend adding it. Passed to Development to add before go-live.
- Keep spiceflow-core 0.11.0-private-rpc.1 + spiceflow-ui 5.0.6 (the combination they tested). deposit-sdk is for optional card/exchange deposits, not used in our flow.
- They'll whitelist our checkout origin once we send it, and give a heads-up on SDK/API changes.

Reply (owner sends):
> thanks, super clear 🙏

> here's the checkout subdomain: https://fund.zolvaagent.app. checkoutOrigin already points to it on our side

> and good call on SpiceWithdraw, we'll add it to the checkout

- 2026-12-20: Development checked the 7702 delegate on chain. The checksum matches, and Robinhood Chain and Ethereum have identical bytecode (Delegate.sol, verified on Sourcify). No proxy, no DELEGATECALL or SELFDESTRUCT, no admin functions. execute() needs the account's own signature (time bounds, chainId, replay protection). So only the Spice Flow wallet's own key can move funds, and Spicenet cannot change the logic. SpiceWithdraw is not started yet: Development is asking the owner in its own session (new money-path flow).

- 2026-12-21: the owner sent the subdomain reply (fund.zolvaagent.app; SpiceWithdraw will be added). Waiting for Spicenet to confirm the Privy whitelist.

- 2026-12-21: Development added SpiceWithdraw on local branch wip/spice-withdraw (24c6562), with the owner's yes in their session. "Withdraw to paying wallet" only sends to the paying wallet, never the Zolva wallet. Also fixed two bugs already on main: npm ci in funding/ failed (npm 11 nested overrides), and the zolva-fund compatibility_date was too new for our wrangler. 51 funding tests pass. Not merged, pushed or deployed; a real withdrawal is untested (needs live wallets + the Privy allowlist).

## 2026-12-21: Spicenet added Withdraw to PR #10 and whitelisted our origin
- "All sorted": they added Withdraw to PR #10 (commits 7f0ce0f merging our self-hosted main, 5e4759b npm ci fix, 9bb53e7 withdraw to the verified paying wallet), so we don't need to build it. They also added fund.zolvaagent.app to their Privy allowed origins ("not resolving publicly yet, but everything's ready on our side for your deployment").
- Our main with the adapted PR (862e1a6) is already on origin/main.
- It overlaps Development's wip/spice-withdraw (24c6562). Development compares the two and picks one, preferring theirs if it's equal.
- Next: deploy zolva-fund (that creates the DNS), test end to end, then set the env var and deploy pitwise. Each step needs the owner's yes.

Reply (owner sends):
> amazing, thank you for adding it 🙏

> we'll take it from here and let you know once the checkout is live
- 2026-12-21: the owner sent the thank-you reply ("we'll take it from here, let you know once the checkout is live"). Nothing pending with Spicenet until the checkout is live.
- 2026-12-21: Development chose **Spicenet's Withdraw** (more thorough) and dropped ours. Local branch wip/spice-withdraw on top of main:
  - c844c1b: their change, author Jack McMillan, without the PR's merge commit.
  - 56647da (Zolva): adds a recipient and network check before signing; keeps our npm ci fix instead of their lockfile, which would have nested React 18 next to our React 19; adds the compatibility_date fix.
  - 54 funding tests pass. Not merged, pushed or deployed.
- For the "checkout is live" DM later (no need to send now):
> we used your Withdraw as is 🙌 only added a small recipient/network check before signing, and kept our lockfile so there's a single React 19

## 2026-12-21: checkout live at https://fund.zolvaagent.app
Worker zolva-fund version ffdbf4fa, deployed by Development with the owner's yes. Checked: /version.json = e4401ff, clean: true; the headers frame-ancestors 'none' and X-Frame-Options DENY are on. Funding in Studio is still off: it needs NEXT_PUBLIC_SPICE_FUNDING_ORIGIN plus a pitwise redeploy (separate owner yes).

Update (owner sends; no date):
> quick update: fund.zolvaagent.app is live now 🌶️

> we used your Withdraw as is 🙌 only added a small recipient/network check before signing, and kept our lockfile so there's a single React 19

> next we'll run a test deposit on our side before switching it on in Studio. will ping you once it's on

## 2026-12-21: Spice Flow funding ON in production
pitwise Worker 919aa407 from 78a72bd (owner's yes in Development; health 200). The Studio bundle points to fund.zolvaagent.app. Spicenet's funding.json = {"enabled":true} (checked). The button shows only for approved live users signed in with Privy, in an allowed country, with no active live agent.
Not tested yet: a real deposit or withdrawal. The first real run (owner or first live user) is the end-to-end test; report breakages to Spicenet.

DM (owner sends; replaces the 3rd "next we'll run a test deposit" line if it wasn't sent):
> and it's on now ✅ Fund with Spice Flow shows in Studio for approved live users. we'll keep an eye on the first deposits and ping you if anything looks off
- 2026-12-21: the owner's last DM is still "we'll take it from here and let you know once the checkout is live". The "checkout live" and "it's on" drafts were not sent; they are merged into one set (owner sends):
> it's live 🌶️ fund.zolvaagent.app is up, and Fund with Spice Flow now shows in Studio for approved live users

> we used your Withdraw as is 🙌 only added a small recipient/network check before signing, and kept our lockfile so there's a single React 19

> we'll keep an eye on the first deposits and ping you if anything looks off. thanks again for building this with us 🙏

## 2026-12-21: offer an announcement tweet (owner: 22 Dec, 21:00 WIB = 22 Dec, 14:00 UTC)
Zolva posts with a short video. The tweet itself is drafted in the X session (zolva-x); the owner's draft wasn't pasted here.
DM (owner sends, after the "it's live" set):
> also, we'd love to share it on X tomorrow, Dec 22 at 14:00 UTC, with a short video showing the funding flow 🎥

> we'll send you the draft beforehand so you can check how we describe Spice Flow. does that time work for you, or would another time suit you better?
- 2026-12-21: Spicenet has its own launch video ready (owner: "sangat bagus"). The owner wants a very good Zolva video too; tweet and video were briefed to the X session (zolva-x, local_c72eb31d). The draft goes to Spicenet before posting on 22 Dec 14:00 UTC.
- 2026-12-21: the X session's draft P198 (docs/x/tweets-5.md, 22 Dec 14:00 UTC). Accuracy checked: OK. One flag sent: "supported by @spicenet" can read as backing; suggested "Zolva now supports Spice Flow by @spicenet". Recommend the owner's ~$10 test deposit before posting.
  DM to share the draft with Spicenet (owner sends after the "it's live" + tweet-offer messages, or together):
> here's our draft for tomorrow, video coming too:

> [P198 text, final version from docs/x/tweets-5.md]

> anything you'd like changed in how we describe Spice Flow?

## 2026-12-21: Spicenet's launch video (Spice-Flow-x-Zolva-V5, 17s, 1080p60)
Sequence: Spice Flow × Zolva intro → "Zolva lets you build and test trading agents for tokenized stocks and crypto" → "Fund your Zolva wallet from other chains" + 9 network icons → "Integration live now." → end card "Campaign coming soon. zolvaagent.app".
Two problems:
- **Elysium** is in the network grid, but our checkout removed it (7 source chains + Robinhood).
- **"Campaign coming soon"**: no campaign agreed. Terms need the owner's yes, and must not promise rewards for using Zolva or holding ZOLVA.
The file path was passed to the X session as a reference; our video should show the real flow.

Light DM if the owner wants them fixed (owner sends):
> the video looks great, love it 🔥 two tiny things: could Elysium come out of the network grid? we left it out of the checkout for now. and could we drop the "campaign coming soon" card until we've talked campaign details together?
- 2026-12-21: owner decided: leave Spicenet's video as is (no request about Elysium or the campaign card). The campaign itself is still not agreed; any terms need the owner's yes.
- 2026-12-21: P198 final (X session; owner approved): opens "Spice Flow by @spicenet is now integrated into Zolva, and funding goes multichain." Video v3 approved: video/demo/zolva-spice-flow-v3-1920x1080.mp4 (24s). Teaser P199 "multichain." goes ~6-8h before. Posting 22 Dec 14:00 UTC / 21:00 WIB.
  The share DM now uses the final text (owner sends; attach the v3 video):
> here's our post for Dec 22, 14:00 UTC, with our video attached 🎥
>
> Spice Flow by @spicenet is now integrated into Zolva, and funding goes multichain.
> (rest of P198 as in docs/x/tweets-5.md)
>
> anything you'd like changed in how we describe Spice Flow? happy to quote or repost yours too
- 2026-12-21: P198 became a 5-post thread. Fact check sent to the X session: post 2, "Funding confirmed" shows in the checkout, not Studio; post 4, say "route fees + max spend", not "Spicenet fees" (source gas shows in the user's wallet); $100 is the default spot cap, check live_settings. The rest is correct.

## 2026-12-21 15:53 WIB (08:53 UTC): Spicenet on the thread draft
"Thread looks great 🙌 Just curious, was there a particular reason you left Elysium out?"
Why we dropped it: Development flagged it in the PR review because Elysium (chain 99901, HYPE gas) was not in Spice Flow's public chain list or in their pitch (8 chains), and we had not tested it. So the first version kept to the documented chains. Adding it back is a small code change plus a redeploy, with the owner's yes.
Reply (owner sends):
> thanks! 🙏 no strong reason, it just wasn't in the Spice Flow chain list we'd seen, so we kept the first version to those 7 while we watch the first deposits

> happy to add it back after that. is Elysium fully live for deposits on your side?
- Checked: it was our mistake. Spicenet's PR had Elysium (id 99901), their test covered 8 source chains including it, and their video shows it. We dropped it without asking. The owner said: apologize and add it back. Development is restoring it (deploy follows the per-step yes). The X session keeps "7 chains" in P198 until Elysium is live.
  Reply (replaces the draft above; owner sends):
> thanks! 🙏 and sorry, that one's on us. we took it out without checking with you, even though it was in your PR and tested

> we're adding Elysium back now, will let you know once it's live
- 2026-12-21: the owner sent the Elysium apology ("that one's on us, adding it back"). Next: tell Spicenet when Elysium is live. P198 keeps 7 chains; a "+ Elysium now too" reply follows once it is live.
- 2026-12-21: Elysium live (d152183, zolva-fund Worker 8577589e; version.json and the RPC in the bundle checked). 8 source chains; withdrawals on Elysium too. X session told. DM to Spicenet (owner sends):
> Elysium is back in ✅ live now in the checkout
- 2026-12-21: P198 switched to 8 chains (video zolva-spice-flow-v3-8chains-1920x1080.mp4). It posts 22 Dec 14:00 UTC / 21:00 WIB (I had wrongly said 'today'; corrected with the X session). The three entries above dated 2026-12-22 were fixed to 2026-12-21.
