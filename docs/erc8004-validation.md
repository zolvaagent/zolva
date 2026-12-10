# ERC-8004 validation: research and plan (2026-12-10)

Goal: let an agent carry a Zolva proof on its ERC-8004 identity, so anyone reading the registry sees "Zolva checked this" without trusting our website. Background on Zolva's own identity (#25650) is in `docs/erc8004.md`.

## How validation works (spec, Draft)

- The agent's owner (or approved operator) calls `validationRequest(validatorAddress, agentId, requestURI, requestHash)`. The owner pays this gas.
- Only that validator can answer: `validationResponse(requestHash, response 0-100, responseURI, responseHash, tag)`. The validator pays this gas.
  - It may answer more than once; each answer overwrites the stored one, and the history stays in events.
  - There is no answer without a request (the contract reverts "unknown").
- Reads:
  - `getValidationStatus(requestHash)`
  - `getSummary(agentId, validators[], tag)`, which gives a count and an average
  - `getAgentValidations(agentId)`
  - `getValidatorRequests(validator)`
- The spec fixes no JSON format for either URI, and the contract does not check that a hash matches the data behind its URI.
- The erc-8004-contracts README warns that the Validation Registry part of the spec "is still under active update and discussion with the TEE community". It lists no Validation Registry address on any chain.

## What is on Robinhood Chain (read over our RPC, 2026-12-10)

- Identity `0x8004A169…a432` and Reputation `0x8004BAa1…9b63`:
  - both are proxies, `getVersion` 2.0.0
  - both have the owner `0x5472…2603`
- A Validation Registry exists anyway at `0x8004cc8439f36fd5f9f049d9ff86523df6daab58`.
  - It is a proxy; the implementation is `0x1b32…c79a`.
  - It answers the standard read functions.
  - It is not in the README's address list. I did not read its owner or upgrade admin.
- Usage so far: 5 requests, all to one validator, `0xDA0F…8fb7`, which is HEY Research's "proof-of-ship".
  - Insula World #25434: 4 validations, average score 75.
  - Fillmark Buyback #26795: 1 validation.
  - Zolva #25650: none.
- HEY's format is a working template:
  - requestURI is a short claim string, `hey-ship-claim:1:<slug>:<since>:<until>`.
  - tag is `hey-ship-claim:1`.
  - response is 0 or 100.
  - responseURI is a public JSON API (`heyresearch.xyz/api/v1/proof-of-ship/ships?...`) that returns the evidence list, an `evidenceHash` and a plain definition of what was counted.
  - HEY answers within about 1 to 2 hours.

## Proposal: Zolva as a validator

Zolva answers claims it can check from its own data. It never asks anyone to trust a score it cannot recompute.

**Claim 1, buildable now: `zolva-prereg:1:<preregistrationId>`.**
- "This agent's rules were pre-registered on Zolva, and the hash is on Robinhood Chain."
- Response 100 when all three hold:
  - the pre-registration exists,
  - its stored rules still hash to `rulesHash`,
  - the anchor tx is on chain.
- Otherwise 0.
- Uses what shipped in Pillar A: `preregister_rules` and the notary anchor.

**Claim 2, later: `zolva-replay:1:<preregistrationId>:<since>:<until>`.**
- "The agent's trades in this window follow its pre-registered rules."
- Needs the outside trade-feed replay, which is not built.

**Flow:**
1. The agent owner pre-registers rules on Zolva (MCP `preregister_rules` or REST).
2. The owner sends `validationRequest(zolvaValidator, agentId, "zolva-prereg:1:<id>", keccak256(that string))` from their own wallet.
   - We show the exact call on `/docs/integrate`.
3. The hourly tick reads `getValidatorRequests(zolvaValidator)` and picks up new hashes.
   - It parses the claim, checks it against the database and the chain, and answers with `validationResponse`:
     - responseURI `https://zolvaagent.app/api/public/v1/validations/<requestHash>`
     - responseHash = keccak256 of that JSON
     - tag `zolva-prereg:1`
4. The public route returns:
   - the claim,
   - the pre-registration,
   - the rules hash,
   - the anchor tx,
   - the verdict,
   - a one-line definition, in the same style as HEY's.

## Costs and risks

- **Validator key.** Reuse the notary wallet that already anchors hashes; it is already a hot key with a small balance.
  - The other option is a separate wallet, which limits the damage if one key leaks but adds one more secret. Owner's call.
  - Either way the key's only power here is writing validation answers.
- **Gas.** Robinhood Chain gas is cents.
  - Cap answers per tick (start with 5, like `PREREGISTRATIONS_PER_TICK`).
  - Never answer a request whose claim does not parse or points to a pre-registration that doesn't exist. An unanswered request costs us nothing.
- **Spec drift.** The Validation part may change, and the proxy can be upgraded by its owner.
  - Label it beta.
  - Keep the claim format versioned (`:1`) so a new spec gets `:2` rather than breaking old answers.
- **Small audience.** There are 5 validations on the whole chain so far. The value is that our proof becomes readable on chain by any 8004 tool (8004scan, Oak, HEY), not traffic.
- **DB egress.** The tick reads one contract call and at most a few pre-registration rows. Measure before shipping anyway.

## Build estimate (about 1 day; needs owner yes for migration, deploy and the key choice)

1. Migration: `validation_requests` table (request hash, agent id, claim, status, response, tx, timestamps).
2. `lib/erc8004/validation.ts`:
   - claim parser
   - checker (reuses pre-registration and anchor reads)
   - responder (viem write with the validator key), called from the tick with the per-tick cap
3. Public route `/api/public/v1/validations/[requestHash]`, added to `PUBLIC_READS` and the OpenAPI spec.
4. Docs: a "Get a Zolva validation on your ERC-8004 identity" section on `/docs/integrate`, with the exact request call.
5. Tests: claim parsing, verdict rules, the per-tick cap.
6. A first real run: Zolva requests validation for one of its own agents? Not possible, because Zolva's agents have no ERC-8004 IDs; #25650 is the platform.
   - Real test option 1: the Oak wallet's agent ID, if it has one.
   - Real test option 2: a test agent ID owned by the owner.

## Decisions and status

- 2026-12-10, owner: "Yes, build it". Claim 1 first, and the notary wallet is the validator.
- Built, not yet live:
  - migration `20261210000200_erc8004_validations.sql`
  - pure logic in `lib/erc8004-validation.ts` (tested)
  - tick step `answerValidations` in `lib/data/erc8004-validation.ts`, after the anchors
  - public route `/api/public/v1/validations/{requestHash}`
  - docs section `/docs/integrate#validation`
- The agent must be linked to the account that made the pre-registration: its owner, its agentWallet or the requester must be that account. Without this, anyone with an ERC-8004 agent could claim someone else's public pre-registration.
  - Gap: an account whose Zolva wallet differs from its agent wallet cannot link yet.
  - Fix if asked: an optional ERC-8004 agent id on the pre-registration.
- The notary's Privy policy only allowed transactions to itself. A second rule is added in `notaryPolicyRules`: value 0, to the Validation Registry, calldata must decode as `validationResponse`.
  - It is applied with `scripts/notary-validator-policy.mts --vars .tmp/deploy-main/.dev.vars --apply`.
  - Run it only on the owner's yes. Without `--apply` it only prints the rules.
- Go-live order:
  1. migration
  2. deploy
  3. policy
  4. a first real request (needs an ERC-8004 agent whose owner wallet made a pre-registration)
- Still open: public wording such as "second validator on Robinhood Chain, after HEY".
