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

> Hey Oak team! Quick update: Zolva (ERC-8004 #25650) is now a registered Oak agent. Just ran our first Roots Report, really handy. No ask for now. If your audit-track timing ever lines up for us, we'd love to pick the integration conversation back up. Keep building 🌳

## Log

- 2026-12-01: Docs read, existing install found, link path recommended. Waiting on the owner's yes for steps 1-3.
