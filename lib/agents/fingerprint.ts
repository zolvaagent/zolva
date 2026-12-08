/**
 * Rules fingerprint: SHA-256 of the settings that decide how an agent trades, recorded once
 * (agents.rules_hash, written when the agent is made and never changed by the database).
 *
 * It covers what the engine reads (agentParams) plus the markets in the order the engine reads
 * them, because that order decides which buy gets the cash first. Left out: name, capital, paper
 * or live, launch prices, the DCA first-buy hour, the backtest figure shown next to a portfolio,
 * and the AI co-pilot (it can only veto a rule's trade). A preset is recorded by its name: its
 * rules live in the open source engine, not in the fingerprint.
 *
 * Since 2026-12-07 each hash is also written on Robinhood Chain (lib/agents/anchor.ts): the transaction and its
 * block time make it proof against Zolva itself, from that time on.
 *
 * Since 2026-12-08 a change of settings is kept as a new version (agent_settings_versions, recorded by the
 * database) with its own hash and transaction; `versions` lists them and `matches` compares the current
 * settings with the latest version.
 *
 * Server only (node:crypto). Scripts import it too, so imports stay relative.
 */
import { createHash } from "node:crypto";

import { canonicalJson } from "./canonical-json.ts";
import { agentParams, type AgentRow } from "./plan.ts";
import { describeChange, type SettingsVersionRow } from "./settings-versions.ts";

export const FINGERPRINT_VERSION = "zr1";

export type FingerprintAgent = Pick<AgentRow, "strategy" | "params" | "token_addresses">;

export type Fingerprint = {
  /** The hash recorded for this agent. */
  sha256: string;
  version: string;
  /** The exact text of the current settings: SHA-256 of it equals sha256 while nothing changed. */
  input: string;
  /** When the hash was recorded, ISO. Later than the agent's start for agents made before fingerprints. */
  recordedAt: string;
  /** The current settings still hash to the latest recorded version (the first one when they never changed). */
  matches: boolean;
  /** The Robinhood Chain transaction that recorded the hash (lib/agents/anchor.ts), and its block time, ISO; null until sent. */
  anchorTx: string | null;
  anchoredAt: string | null;
  /**
   * Later versions, oldest first, when the settings changed after the agent started (version 1 is the fields
   * above). validFrom is when the change took effect; timeSource "database" means the database recorded that
   * time, "zolva" that Zolva entered it by hand (a change made before versions were recorded).
   */
  versions: FingerprintVersion[];
};

export type FingerprintVersion = {
  version: number;
  validFrom: string;
  timeSource: "database" | "zolva";
  /** null for a moment after the change, until the hourly job hashes it. */
  sha256: string | null;
  anchorTx: string | null;
  anchoredAt: string | null;
  /** What changed from the version before, in short plain lines. */
  changes: string[];
};

/** The canonical text that is hashed. Changing it needs a new FINGERPRINT_VERSION and new hashes. */
export function fingerprintInput(agent: FingerprintAgent): string {
  const params = agentParams(agent as AgentRow);
  return canonicalJson({
    version: FINGERPRINT_VERSION,
    strategy: params.strategy,
    rules: params.rules,
    maxPositionPct: params.maxPositionPct,
    stopLossPct: params.stopLossPct,
    venue: params.venue === "perps" ? "perps" : "spot",
    leverage: params.leverage,
    sizing: params.sizing,
    portfolio: params.portfolio ? { leverage: params.portfolio.leverage } : undefined,
    dca: params.dca ? { buys: params.dca.buys, everyHours: params.dca.everyHours } : undefined,
    // Lab structure setup (2026-12-08). Left out when absent, so every hash recorded before it is unchanged.
    structure: params.structure,
    markets: agent.token_addresses.map((address) => address.toLowerCase()),
  });
}

const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

export function rulesFingerprint(agent: FingerprintAgent): string {
  return sha256(fingerprintInput(agent));
}

/** What the agent page and the public API show; null until a hash is recorded. */
export function readFingerprint(
  agent: FingerprintAgent & { rules_hash?: string | null; rules_hash_at?: string | null; rules_anchor_tx?: string | null; rules_anchor_at?: string | null },
  settingsVersions: readonly SettingsVersionRow[] = [],
  symbolOf?: (address: string) => string,
): Fingerprint | null {
  if (!agent.rules_hash || !agent.rules_hash_at) return null;
  const input = fingerprintInput(agent);
  const rows = [...settingsVersions].sort((a, b) => a.version - b.version);
  const latest = rows[rows.length - 1];
  // The latest version's settings, hashed here too, so a version the hourly job has not hashed yet still compares.
  const expected = latest ? rulesFingerprint(latest as unknown as FingerprintAgent) : agent.rules_hash;
  return {
    sha256: agent.rules_hash,
    version: FINGERPRINT_VERSION,
    input,
    recordedAt: new Date(agent.rules_hash_at).toISOString(),
    matches: sha256(input) === expected,
    anchorTx: agent.rules_anchor_tx ?? null,
    anchoredAt: agent.rules_anchor_tx && agent.rules_anchor_at ? new Date(agent.rules_anchor_at).toISOString() : null,
    versions: rows.slice(1).map((row, i) => ({
      version: row.version,
      validFrom: new Date(row.valid_from).toISOString(),
      timeSource: row.time_source,
      sha256: row.rules_hash,
      anchorTx: row.anchor_tx,
      anchoredAt: row.anchor_tx && row.anchor_at ? new Date(row.anchor_at).toISOString() : null,
      changes: describeChange(rows[i], row, symbolOf),
    })),
  };
}
