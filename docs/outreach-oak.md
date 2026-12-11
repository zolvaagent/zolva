# Outreach: Oak Agent Kit (@OakAgentKit)

Goal: Zolva becomes a registered Oak agent, so it gets Oak's free Roots Report (a coin check). Nothing else: no integration (that needs Oak's paid audit), no paid audit, no token tie-in, no "partnership" wording.

## History

- 2025-11-25: Oak declined a direct integration ("reserving builds/partnerships for folks participating in our new audits").
- 2026-12-01: Outreach decided not to pay for an Acorn audit (Sapling $49, Heartwood from $299). The owner still wants the free registered status ("saya tetap mau").

## Facts (oakagentkit.org setup, how-it-works, docs, pricing, audits; read 2026-12-01)

- Package `@oakagentkit/addon`, current 0.4.6 (2026-11-30). Needs Node 22.12+. Install: `npm install -g @oakagentkit/addon`. Connect to Claude Code: `oak connect claude`, then restart.
- Wallet: created locally on first wallet command, encrypted in `~/.oak/wallet.enc`, key in Windows Credential Manager. Oak's server never sees the key. Oak cannot recover a lost key. `oak backup` prints guidance; `oak export` only in the owner's own terminal.
- "Registered" = a verified ERC-8004 agent ID (Robinhood Chain 4663, IdentityRegistry `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432`).
- Two ways:
  - `oak setup register`: mints a NEW agent ID from Oak's wallet in one transaction. Costs gas (no figure stated). No Oak fee stated for identity.
  - `oak setup link <agentId>`: links an EXISTING agent ID. Gasless, "needs no ETH". Oak prints an EIP-712 `OakIdentityLink` message; the current `ownerOf(agentId)` signs it in their own terminal and pastes only the signature (hidden input). The key is never asked for. Unlink is also gasless (`oak identity unlink`). A transfer or burn of the NFT ends access.
- Every Oak action is simulated first, shown, and needs a yes in chat. Oak sets no spending cap unless you set a daily limit.
- Roots Report: "Run a Roots Report on <coin>"; facts, not a verdict (early buyers, creator funding and other launches, linked holders, sellability, sell fee, holder spread). Free for registered agents; no other limits stated.
- Oak has no third-party audit; the npm package is closed source ("Free-to-Use, No Copying").

## State on this machine (checked 2026-12-01)

- Oak 0.3.6 is already installed globally (since 2026-11-13). Its local wallet is `0x6209efce5815a26aed3a1982ccc9274b9ea4158a`. No `~/.oak/config.json`, so no identity is linked yet.
- Zolva's ERC-8004 #25650 is owned by the swap-fee wallet `0xF5bf4809BfeF61B6350b5031696645de6749c4D4` (`docs/erc8004.md`). Not agent wallet 0x235c.

## Recommendation

Link #25650 (`oak setup link 25650`), not register a new one:

- $0: no gas, no funding of the Oak wallet.
- No second identity; the Roots Report perk sits on Zolva's real identity.
- Signer is the swap-fee wallet 0xF5bf (owner signs a typed message only; no transaction, no funds move). Never 0x235c, never trench or live agent wallets.
- Tradeoff: Oak's local wallet gets action access under #25650 in Oak's system. Every action still needs a yes in chat, and unlink is gasless.

Fallback: `oak setup register` from the Oak wallet 0x6209. Needs a little ETH on Robinhood Chain for one transaction (a few cents, like Zolva's own registration) and creates a second identity.

## Steps (owner runs each, after an explicit yes)

1. Update: `npm install -g @oakagentkit/addon@0.4.6` (0.3.6 is installed).
2. `oak connect claude`, restart Claude.
3. `oak setup link 25650` in the owner's own terminal; sign the printed message with 0xF5bf; paste the signature.
4. In a Claude session with Oak: "Run a Roots Report on 0x8e04549484d0612be8373a0263b11928a5f7681f" (ZOLVA, by address).
5. Send the DM below.

## DM draft (send after step 4 works)

> Hey Oak team! Quick update: Zolva (ERC-8004 #25650) is now a registered Oak agent. Just ran our first Roots Report, really handy.
>
> Small thing we hit on 0.4.6 in case it helps: `oak setup link` prints the EIP-712 request through the log sanitizer, so the audience shows as "[redacted URL]" and a signature over the printed JSON fails with "does not own that agent ID". Signing with https://api.oakagentkit.org as the audience worked. Also on Windows, `oak connect claude` can't launch `oak` (it needs `oak.cmd`).
>
> No ask for now. If the timing ever lines up, we'd love to pick the integration chat back up. Keep building 🌳

## Log

- 2026-12-01: Docs read, existing install found, link path recommended. Waiting on the owner's yes for steps 1-3.
- 2026-12-01: Owner: "Ya, link #25650". Updated to 0.4.6 (`npm.cmd`; PowerShell blocks `.ps1` shims, so use `npm.cmd` / `oak.cmd`). `oak connect claude` fails on Windows (it spawns `oak` without `.cmd`), so Oak was added by hand at user scope: `claude mcp add oak --scope user -- node <npm root>/@oakagentkit/addon/build/dist/cli.js mcp` (undo: `claude mcp remove oak -s user`). Status: Connected.
- Signing: #25650's owner key exists only as SWAP_FEE_WALLET_KEY in `.dev.vars`, so `scripts/oak-link-sign.mts` (owner runs it) signs Oak's request. It refuses anything but an Oak Identity Link for #25650 on the IdentityRegistry, bound to Oak wallet 0x6209, unexpired. Prints only the signature. Flow: tab A `oak.cmd setup link 25650` -> copy the JSON -> tab B `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/oak-link-sign.mts`, paste -> copy signature into tab A's hidden prompt. Within 5 minutes.
- First try failed ("This wallet does not own that agent ID"): Oak 0.4.6 prints the request through its log sanitizer, which turns the audience (`https://api.oakagentkit.org`) into "[redacted URL]", so the signed message differed. The script now puts the origin back and checks it. Worth mentioning to Oak as a friendly bug report.
- 2026-12-01: LINKED. Oak: "Your agent ID #25650 is linked on Robinhood Chain" (status not_submitted = no transaction, $0). Zolva is now a registered Oak agent.
- 2026-12-01: First Roots Report on ZOLVA (`oak call roots_report '{"token":"0x8e04…681f"}'`), free, block 127,083,748:
  - Early buyers: 30 wallets bought 39.8% in the first 30 s (reference under 10%); 3 brand-new wallets; at least 2 funded from a busy funding wallet.
  - Creator: no ETH funding in the 30 days before launch; no other Pons launches found (partial scan).
  - Linked holders: none found (scan incomplete). Sellable: yes (Pons pool). Liquidity custody: not available.
  - Sell fee 3% (ref ≤3%). Creator share 0% (ref <5%). Top 10 hold 28.2% (ref <30%). Liquidity depth $7k (ref ≥$5k).
  - Facts only, not a verdict. The early-buyer line is the one number above Oak's reference; don't quote the report publicly without the owner deciding how.
- 2026-12-01: Owner approved the DM as drafted (with the bug notes) and is sending it.
- 2026-12-01: DM SENT by the owner. Next: wait for Oak's reply. No paid audit, no partnership wording, no token tie-in.

## DM: Zolva + Oak recipe live (drafted 2026-12-10, from the Proof layer session; owner approves)
Context: the owner picked Oak as the first integrator, plan A (we build our side only; Oak declined a direct integration without its paid audit). Page: zolvaagent.app/docs/integrate/oak (deploy cb3de20d). Real run on Dec 10 with Oak 0.5.3, quote only. Don't claim usage numbers.

> Hey Oak team, hope all's well! We've been using Oak since we linked #25650, and 0.5.3 feels really solid. It also cleared a "hosted session state is unsafe or unreadable" error we'd been getting on 0.4.6.
>
> Since we keep running Zolva and Oak side by side, we wanted to make that easy for others too, without asking anything of you. So we wrote it up on our side.
>
> It's a short recipe: Zolva's MCP and Oak's MCP in one AI client. You check what Zolva's agents are doing on a stock, then get an Oak quote for the same token by its address. Oak still signs only after the user says yes, and Zolva never sees the wallet. We tested it for real today, quote only: our NVDA and TSLA addresses matched your official stock-token list, and the page links your setup and states your 0.25% fee.
>
> https://zolvaagent.app/docs/integrate/oak
>
> If anything on it is off or you'd word something differently, tell us and we'll fix it. Keep building 🌳

Shorter:
> Hey Oak team! We wrote a short recipe for using Zolva and Oak together in one AI client: check Zolva's agents on a stock, then get an Oak quote for the same token by address. Oak still signs only on the user's yes, and Zolva never touches the wallet. We tested it today with 0.5.3, quote only. Nothing needed from your side. If anything's off, tell us and we'll fix it: https://zolvaagent.app/docs/integrate/oak 🌳

Log:
- 2026-12-10: drafted. Waiting for the owner to approve and send.

### v2 (owner: also say why we built this and what's next; short, no ask, no dates). Use this one.
> Hey Oak team, hope all's well! We've been using Oak since we linked #25650, and 0.5.3 feels really solid.
>
> Some context on what we've been up to: we're making Zolva easy for other agent tools to build on (a new integrate page, an OpenAPI spec, pre-registered rules). Oak was the natural first fit. We're both MCP on Robinhood Chain, Zolva has the strategies, agent records and on-chain proofs, and Oak acts in the user's own wallet after a yes. So "read Zolva, act in Oak" in one chat needed nothing from your side.
>
> We wanted to test it for real before saying anything, and it works. Our NVDA and TSLA addresses matched your official stock-token list, and the quote ran on 0.5.3 (quote only). The recipe is here, with your setup link and the 0.25% fee stated:
> https://zolvaagent.app/docs/integrate/oak
>
> What we're working toward next: keeping the recipe current with your releases, and, since an Oak agent can already pre-register its rules on Zolva (hash on chain), checking its trades against those rules later. We're also exploring ERC-8004 validation records, so a verified Zolva proof could sit on an agent's ERC-8004 identity, which Oak agents already have.
>
> Happy to adjust the recipe if anything's off on your side. Keep building 🌳

### v3 (owner: it should read as sharing an idea, not imposing; drop "needed nothing from your side"). Use this one.
> Hey Oak team, hope all's well! We've been using Oak since we linked #25650, and 0.5.3 feels really solid.
>
> Some context on what we've been up to: we're making Zolva easier for other agent tools to build on (a new integrate page, an OpenAPI spec, pre-registered rules). While doing that, Oak kept coming to mind. We're both MCP on Robinhood Chain, Zolva has the strategies, agent records and on-chain proofs, and Oak acts in the user's own wallet after a yes. So we had an idea: what if someone could read Zolva and act in Oak in the same chat?
>
> We tried it on our side first to see if the idea holds up, and it seems to. Our NVDA and TSLA addresses matched your official stock-token list, and the quote ran on 0.5.3 (quote only). We wrote it up as a short recipe, with your setup link and the 0.25% fee stated:
> https://zolvaagent.app/docs/integrate/oak
>
> Where we'd like to take it: keeping it current with your releases, and, since an Oak agent can already pre-register its rules on Zolva (hash on chain), maybe later checking its trades against those rules. We're also exploring ERC-8004 validation records, so a verified Zolva proof could sit on an agent's ERC-8004 identity, which Oak agents already have.
>
> Just sharing the idea. Happy to hear what you think, or to adjust anything on the recipe that doesn't sit right with you. Keep building 🌳
- 2026-12-10: the Oak DM (v3) was sent (seen in the owner's inbox). Oak then posted publicly at 16:55 UTC: https://x.com/OakAgentKit/status/2131070400134300142. The post is in their 0.5.4 thread: "Zolva reads and Tokyo Futuro's Bureau check in one chat", it tags @zolva_agent and links our recipe. The X session drafted the quote as P181. Thank-you DM (owner sends):
> Just saw the 0.5.4 post, thank you for featuring the recipe! That made our day. We'll keep it current as Oak ships 🌳
