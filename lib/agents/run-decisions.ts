/**
 * Which hours of an agent's runs carry their decisions when an agent detail is loaded.
 *
 * The decisions jsonb is most of an agent_runs row (about 0.5 to 4 KB an hour against ~90 bytes for the
 * numbers), so loading it for all 720 hours made the agent page the largest database egress source
 * (456 KB a view on average, measured 2026-12-07). The page only shows decisions in its decision log,
 * which lists the newest LOG_HOURS hours, or the newest LOG_TRADE_HOURS hours with a trade. So the detail
 * loads the numbers for every hour and decisions only for those hours; the other runs get an empty list.
 * Pure, so it is unit tested.
 */
import type { Decision } from "../engine/engine.ts";

/** Hours the decision log shows with "Show hours with no trade" on (and for an agent that never traded). */
export const LOG_HOURS = 24;
/** Hours with a trade the decision log shows by default. */
export const LOG_TRADE_HOURS = 12;

/**
 * Which decisions to load with an agent detail:
 * - "log": what the decision log needs (newest LOG_HOURS hours plus the newest LOG_TRADE_HOURS hours with a trade);
 * - "none": numbers only (the proof page);
 * - { hours }: the newest `hours` hours (Ask your agent reads a week).
 */
export type DecisionScope = "log" | "none" | { hours: number };

/** An action that is not a hold: the hours the decision log lists by default. */
export const TRADE_ACTIONS = ["buy", "sell", "short", "cover"] as const;

/**
 * PostgREST `or` filter matching runs where any decision is not a hold (jsonb containment, one term per
 * action). The values hold no commas or parentheses, so the `or` list parses as is.
 */
export const TRADED_RUN_FILTER = TRADE_ACTIONS.map((action) => `decisions.cs.[{"action":"${action}"}]`).join(",");

/** How many of the newest hours carry decisions for a scope (0 for "none"). */
export function latestDecisionHours(scope: DecisionScope): number {
  if (scope === "none") return 0;
  if (scope === "log") return LOG_HOURS;
  return Math.max(0, Math.floor(scope.hours));
}

/** True when the scope also loads the newest hours with a trade, beyond the latest hours. */
export const loadsTradeHours = (scope: DecisionScope): boolean => scope === "log";

/**
 * Put loaded decisions back on their runs (matched by hour); a run with none loaded gets an empty list.
 * `rows` may repeat an hour (the latest hours and the trade hours overlap); the first one wins.
 */
export function attachDecisions<Run extends { ts: number }>(runs: readonly Run[], rows: readonly { ts: number; decisions: Decision[] | null }[]): (Run & { decisions: Decision[] })[] {
  const byHour = new Map<number, Decision[]>();
  for (const row of rows) if (!byHour.has(row.ts)) byHour.set(row.ts, row.decisions ?? []);
  return runs.map((run) => ({ ...run, decisions: byHour.get(run.ts) ?? [] }));
}
