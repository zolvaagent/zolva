/** One closed trade told on /2026: times in unix seconds, prices in USD, results in virtual dollars. */
export type WrappedTrade = {
  agent: string;
  symbol: string;
  from: number;
  to: number;
  entry: number;
  exit: number;
  /** After trading costs. */
  pnlUsd: number;
  pct: number;
  /** The agent's own words when it opened and closed the trade. */
  entryReason: string;
  exitReason: string;
  /** [unix time, close] per hour, from a day before the trade to a day after. */
  closes: [number, number][];
};

/** How a public agent's year went: made money and beat holding, only one of the two, or neither. */
export type Outcome = "both" | "money" | "beat" | "neither";

/** lib/wrapped/2026.json, written by scripts/wrapped-2026.mts. */
export type WrappedData = {
  from: string;
  to: string;
  /** Hours the engine ran, one dot each. */
  hours: number;
  /** The same hours added up over every agent. */
  agentHours: number;
  decisions: number;
  trades: number;
  best: WrappedTrade;
  /** `ranks`: the agents behind the worst trades, worst first. */
  worst: WrappedTrade & { ranks: string[] };
  patient: { agent: string; symbol: string; hours: number; holdingReturnPct: number; tiedWith: string[] };
  board: Record<Outcome, number>;
};
