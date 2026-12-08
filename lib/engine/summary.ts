/**
 * An agent's rules in plain words, built from its parsed params (never from AI), so the text
 * always says exactly what the engine does. Shown in the Studio before launch, on agent pages
 * and in the public API/MCP.
 *
 * Preset sentences read their thresholds from strategies.ts, so they cannot drift from the code.
 */
import { costRateFor, LIQUIDATION_LOSS, RESIZE_BAND, type AgentParams } from "./engine.ts";
import { describeCondition, type RuleGroup } from "./rules.ts";
import { MAX_RISK, MIN_RISK, STOP_BUFFER } from "./structure.ts";
import { BOUNCE_SHORT, DIP_FADE, LOOKBACK_HOURS, MEAN_REVERSION, MOMENTUM, SPIKE_FADE } from "./strategies.ts";

export type SummaryOptions = {
  /** Market symbols the agent trades, in order. */
  symbols: string[];
  /** live: real money from the owner's wallet. Default paper. */
  mode?: "paper" | "live";
  /** Set when an AI co-pilot reviews the rule signals. */
  aiModel?: string | null;
};

/** One sentence per line, in the order a reader needs them: what, when in, when out, risk, size, how often. */
export function describeAgent(params: AgentParams, options: SummaryOptions): string[] {
  const perps = params.venue === "perps";
  const lines: string[] = [];

  lines.push(`Trades ${list(options.symbols)}${perps ? " on Lighter perps" : ""}.`);
  if (params.strategy === "dca") return [...lines, ...dcaLines(params, options)];
  lines.push(...strategyLines(params));

  const shorts = params.strategy === "spike_fade" || params.strategy === "bounce_short" || params.strategy === "dip_fade" || Boolean(params.rules?.shortEntry?.conditions.length);
  // Custom rules with short rules and no buy rules only short.
  const longs = params.strategy !== "spike_fade" && params.strategy !== "bounce_short" && !(params.rules && !params.rules.entry.conditions.length && shorts);
  const ruleShorts = Boolean(params.rules?.shortEntry?.conditions.length);
  if (params.rules?.takeProfitPct) {
    if (longs) lines.push(`Take profit: sells everything ${pct(params.rules.takeProfitPct)} above the entry price.`);
    if (ruleShorts) lines.push(`Take profit on a short: covers everything ${pct(params.rules.takeProfitPct)} below the short price.`);
  }
  if (params.rules?.maxHoldHours) lines.push(`${ruleShorts ? "Closes a position" : "Sells"} after holding a market for ${hours(params.rules.maxHoldHours)}.`);

  // A structure agent's own stop sits at the sweep; the stop loss % only backs it up.
  const stopLabel = structureOf(params) ? "Backup stop loss" : "Stop loss";
  if (longs) lines.push(`${stopLabel}: sells everything ${pct(params.stopLossPct)} below the entry price.`);
  if (shorts) lines.push(`${stopLabel}: covers everything ${pct(params.stopLossPct)} above the short price.`);
  // Same scope as the engine: bounce short's shorts, and custom rules' longs and shorts, on perps.
  const leverage = (params.strategy === "bounce_short" || (params.strategy === "custom" && !(params.sizing && params.portfolio))) && perps ? Math.max(1, params.leverage ?? 1) : 1;
  if (leverage > 1) {
    const what = params.strategy === "bounce_short" ? "Shorts" : "Positions";
    lines.push(`${what} at ${leverage}x: a position is ${leverage} times the cash it puts in, and is closed once it has lost ${pct(LIQUIDATION_LOSS * 100)} of that cash (a ${pct((LIQUIDATION_LOSS / leverage) * 100)} move against it).`);
  }

  if (params.strategy === "custom" && params.sizing && params.portfolio && perps) {
    const lev = Math.max(1, params.portfolio.leverage);
    const markets = options.symbols.length;
    lines.push(
      `A portfolio: each of the ${markets} markets is an equal sleeve of 1/${markets} of the agent. In its sleeve a market is sized by volatility: ${pct(params.sizing.targetPct)} a year divided by its volatility over the last ${hours(params.sizing.hours)}, at most the whole sleeve.`,
      `Positions, long and short, are ${lev}x the margin they put in, and are closed once they have lost ${pct(LIQUIDATION_LOSS * 100)} of that margin (a ${pct((LIQUIDATION_LOSS / lev) * 100)} move), if the stop loss has not closed them first.`,
      `Once a day at 00:00 UTC every open position goes back to its target when it is more than ${pct(RESIZE_BAND * 100)} off, which keeps the markets at equal weight. The stop loss stays measured from the first entry.`,
    );
  } else if (params.strategy === "custom" && params.sizing) {
    lines.push(
      `Sizes each buy by volatility: ${pct(params.sizing.targetPct)} a year divided by the market's volatility over the last ${hours(params.sizing.hours)}, at most ${pct(params.maxPositionPct)} of the agent. Once a day at 00:00 UTC it buys or sells the difference when the position is more than ${pct(RESIZE_BAND * 100)} off that size.`,
    );
  } else {
    lines.push(`Puts at most ${pct(params.maxPositionPct)} of the agent into one market.`);
  }

  lines.push(`Decides once an hour on the hourly close. Each trade pays ${pct(costRateFor(params.venue) * 100)} for fees and slippage${perps ? ", and open positions pay or earn hourly funding" : ""}.`);
  if (options.aiModel) lines.push("An AI co-pilot reviews each rule signal and may pass on a trade. It never sizes trades or skips a stop loss.");
  lines.push(options.mode === "live" ? "Real money from your own wallet." : "Paper money: virtual dollars at real prices.");
  return lines;
}

/** DCA has no signals, stop loss or max position: only the schedule. */
function dcaLines(params: AgentParams, options: SummaryOptions): string[] {
  const plan = params.dca;
  const cadence = plan?.everyHours === 24 ? "day" : plan?.everyHours === 168 ? "week" : plan ? hours(plan.everyHours) : "period";
  return [
    plan
      ? `Buys the same dollar amount ${plan.buys} times, once a ${cadence}, split equally across its markets: about 1/${plan.buys} of the starting cash each time.`
      : "Buys the same dollar amount on a fixed schedule.",
    "Never sells: no exit rule and no stop loss. When the buys are done it just holds.",
    `Each buy pays ${pct(costRateFor(params.venue) * 100)} for fees and slippage.`,
    "Usually earns less than buying everything at once, with smaller swings along the way.",
    options.mode === "live" ? "Real money from your own wallet." : "Paper money: virtual dollars at real prices.",
  ];
}

function strategyLines(params: AgentParams): string[] {
  switch (params.strategy) {
    case "momentum":
      return [
        `Buys a market that is up more than ${pct(MOMENTUM.entryChange24h * 100)} over 24 hours and above its ${LOOKBACK_HOURS}h average.`,
        `Sells when the price falls ${pct(MOMENTUM.exitBelowAverage * 100)} below its ${LOOKBACK_HOURS}h average.`,
      ];
    case "mean_reversion":
      return [dipLine(), dipExitLine()];
    case "dip_hunter":
      return [dipLine(), dipExitLine(), "Holds one market at a time: when several dip together, it buys the deepest."];
    case "spike_fade":
      return [spikeLine(), spikeExitLine(), "Holds one short at a time: when several spike together, it shorts the highest."];
    case "dip_fade":
      return [
        `${dipLine()} ${spikeLine()}`,
        `${dipExitLine()} ${spikeExitLine()}`,
        `Holds at most one long and one short. No long while a market is down more than ${pct(DIP_FADE.trendLimit * 100)} over 7 days, no short while it is up more than ${pct(DIP_FADE.trendLimit * 100)}.`,
      ];
    case "bounce_short":
      return [
        `Shorts a market that is down more than ${pct(BOUNCE_SHORT.trendLimit * 100)} over 7 days once it bounces back above its ${LOOKBACK_HOURS}h average (z score from ${signed(BOUNCE_SHORT.entryZ)} to ${signed(BOUNCE_SHORT.maxEntryZ)}), unless it rose more than ${pct(BOUNCE_SHORT.fastMax * 100)} in the last ${BOUNCE_SHORT.fastHours} hours.`,
        `Covers once the z score is back to ${signed(BOUNCE_SHORT.exitZ)} or lower.`,
        "Holds one short at a time: the market with the deepest 7 day fall.",
      ];
    case "dca":
      return [];
    case "custom": {
      if (!params.rules) return [];
      const structure = structureOf(params);
      if (structure) return structureLines(structure, params.rules);
      const exit = params.rules.exit.conditions.length
        ? `Sells when ${group(params.rules.exit)}.`
        : "No sell rule: it exits only on the stop loss, take profit or max holding time.";
      const lines = [`Buys when ${group(params.rules.entry)}.`, exit];
      // Lab perps rules can also short.
      if (params.rules.shortEntry?.conditions.length) {
        lines.push(`Shorts when ${group(params.rules.shortEntry)}.`);
        if (params.rules.shortExit?.conditions.length) lines.push(`Covers when ${group(params.rules.shortExit)}.`);
      }
      return lines;
    }
  }
}

/** The structure setup when the engine trades it: custom rules on perps (engine.ts runHour). */
function structureOf(params: AgentParams) {
  return params.strategy === "custom" && params.rules && params.venue === "perps" ? params.structure : undefined;
}

/** The Lab structure setup (structure.ts) in plain words; the agent's rules are only its trend filter. */
function structureLines(structure: NonNullable<AgentParams["structure"]>, rules: NonNullable<AgentParams["rules"]>): string[] {
  const bars = structure.swingBars;
  const swing = bars === 1 ? "the hour before and after it" : `the ${bars} hours before and after it`;
  const wait = hours(structure.setupHours);
  const lines = [
    "Trades market structure on hourly candles (the ICT/SMC liquidity sweep and change of character), not an indicator signal.",
    `Long setup: a candle dips below the last swing low (a low below ${swing}) and closes back above it. If a candle then closes above the last swing high within ${wait}, it goes long at that close.`,
    `Short setup, the mirror image: a candle pokes above the last swing high and closes back below it, then a close below the last swing low within ${wait} goes short.`,
  ];
  const filter = [
    rules.entry.conditions.length ? `longs only when ${group(rules.entry)}` : null,
    rules.shortEntry?.conditions.length ? `shorts only when ${group(rules.shortEntry)}` : null,
  ].filter(Boolean);
  if (filter.length) lines.push(`Trend filter: ${filter.join(", ")}.`);
  lines.push(
    `Stop: ${pct(STOP_BUFFER * 100)} beyond the sweep's low (or high). Take profit: ${structure.takeProfitR} times that risk (${structure.takeProfitR}R). Skips a setup whose stop is under ${pct(MIN_RISK * 100)} or over ${pct(MAX_RISK * 100)} away.`,
    "One trade per market at a time; after an exit the same hour can enter the next setup.",
  );
  return lines;
}

const dipLine = () =>
  `Buys an unusual dip: the price far below its ${LOOKBACK_HOURS}h average (z score below ${signed(MEAN_REVERSION.entryZ)}).`;
const dipExitLine = () => `Sells once the z score is back to ${signed(MEAN_REVERSION.exitZ)} or higher.`;
const spikeLine = () => `Shorts an unusual spike: the price far above its ${LOOKBACK_HOURS}h average (z score above ${signed(SPIKE_FADE.entryZ)}).`;
const spikeExitLine = () => `Covers once the z score is back to ${signed(SPIKE_FADE.exitZ)} or lower.`;

/** "price above 48h average" or "all of: a; b" / "any of: a; b". */
function group(rules: RuleGroup): string {
  const parts = rules.conditions.map((condition) => describeCondition(condition));
  if (parts.length === 1) return parts[0];
  return `${rules.join === "all" ? "all of these hold" : "any of these holds"}: ${parts.join("; ")}`;
}

function list(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "no markets";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function pct(value: number): string {
  return `${Number(value.toFixed(2))}%`;
}

function signed(value: number): string {
  return `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value)}`;
}

function hours(value: number): string {
  return value % 24 === 0 && value >= 48 ? `${value / 24} days` : `${value} hours`;
}
