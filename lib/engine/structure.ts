/**
 * Market structure setups (Lab, perps, paper only): the mechanical "liquidity sweep + change of character"
 * setup from ICT/SMC, exactly as pre-registered and tested in scripts/research-smc.mts (docs/perps-research.md,
 * "ICT/SMC sweep + CHoCH", owner request 2026-12-08). runHour (engine.ts) is the only place that trades on it;
 * this file only reads bars. prototype/engine.js has the same replay (parity test in engine.test.ts).
 *
 * On hourly bars (high, low, close), per market:
 * - Swing points: a fractal with `swingBars` bars each side. A swing high's high is above the `swingBars` highs
 *   before it and at or above the ones after it (a swing low: the mirror). A swing is known only `swingBars` bars
 *   after it, so nothing looks ahead.
 * - Long setup (sweep): a bar whose low goes below the last swing low and closes back above it, while the last
 *   swing high is above that close. The sweep's low is the setup's extreme (a later sweep within `setupHours`
 *   lowers it); the last swing high is the level to break. A close below the extreme, or `setupHours` passing,
 *   cancels it. Short: the mirror image.
 * - Trade: while flat, a close above the level (the change of character) uses the setup up and goes long at that
 *   close when the trend filter allows it and the risk (close to stop, the stop STOP_BUFFER beyond the extreme) is
 *   MIN_RISK to MAX_RISK of the price; the short side is checked after. A long entry clears the short setup and the
 *   other way round. While in a trade, setups keep forming and waiting but are not used.
 * - Exits, checked from the hour after entry: the stop (a stop the previous close was already past fills at that
 *   close, which is the hour's open on a perp), else the take profit at `takeProfitR` x the risk, else the max
 *   holding time at the close. The same hour can then enter a new trade.
 *
 * The research replays the whole history; an agent replays the last STRUCTURE_REPLAY_HOURS hours every hour,
 * starting flat. Two replays that start at different hours agree once both have been flat with no setup waiting;
 * scripts/check-smc-engine.mts measures how often the window gives a different answer than the full history.
 */

export type StructureSetup = {
  kind: "sweepChoch";
  /** Fractal size: bars each side of a swing point (research: 3). */
  swingBars: number;
  /** Hours a sweep waits for its change of character (research: 48). */
  setupHours: number;
  /** Take profit in multiples of the risk (research: 2). */
  takeProfitR: number;
};

/** The stop sits this far beyond the sweep's extreme (0.1%). */
export const STOP_BUFFER = 0.001;
/** No trade when the risk (entry to stop) is under 0.5% or over 10% of the price. */
export const MIN_RISK = 0.005;
export const MAX_RISK = 0.1;
/** Hours an agent replays before each decision (see the note above). */
export const STRUCTURE_REPLAY_HOURS = 400;

export type Bars = {
  high: readonly (number | null | undefined)[];
  low: readonly (number | null | undefined)[];
  close: readonly (number | null | undefined)[];
};

export type Side = "long" | "short";

type Pending = { extreme: number; level: number; at: number };

export type VirtualTrade = {
  side: Side;
  /** Bar index of the entry. */
  opened: number;
  entry: number;
  stop: number;
  takeProfit: number;
  risk: number;
  /** The setup behind it, for the decision text. */
  extreme: number;
  level: number;
};

export type StructureExit = { reason: "stop_loss" | "take_profit" | "max_hold"; price: number };

/** A change of character at the last bar that did not become a trade, and why. */
export type SkippedTrigger = { side: Side; extreme: number; level: number; why: "filter" | "risk" };

export type StructureReplay = {
  /** The bar replayed up to (the hour decided on). */
  at: number;
  /** The trade open when the last bar started, if any. */
  openBefore: VirtualTrade | null;
  /** How that trade ended in the last bar, if it did. */
  exit: StructureExit | null;
  /** The trade opened at the last bar's close, if any. */
  entry: VirtualTrade | null;
  /** Triggers at the last bar that were skipped. */
  skipped: SkippedTrigger[];
  /** Setups still waiting after the last bar. */
  pending: { long: Pending | null; short: Pending | null };
};

/**
 * Supplied by the engine. ready: bar t has the history the agent needs to trade (the research's "volatility and
 * average known"); a trigger on a bar that is not ready is not used up. allows: the trend filter lets `side` in at
 * bar t; a trigger it blocks is used up.
 */
export type MayTrade = { ready: (t: number) => boolean; allows: (t: number, side: Side) => boolean };

/** Stop and take profit for a trigger entered at `price`, or null when the risk is outside MIN_RISK..MAX_RISK. */
export function tradePlan(side: Side, extreme: number, price: number, takeProfitR: number): { stop: number; takeProfit: number; risk: number } | null {
  const sign = side === "long" ? 1 : -1;
  const stop = side === "long" ? extreme * (1 - STOP_BUFFER) : extreme * (1 + STOP_BUFFER);
  const risk = sign * (price - stop);
  if (risk < MIN_RISK * price || risk > MAX_RISK * price) return null;
  return { stop, takeProfit: price + sign * takeProfitR * risk, risk };
}

/**
 * Replays the setup over bars from..to (inclusive), starting flat with nothing known, and returns what happened
 * at bar `to`. `maxHoldHours` closes a trade at the close that many bars after entry (null: never). A bar with a
 * missing high, low or close drops the trade and the waiting setups (as the research does at a gap in the data).
 */
export function replayStructure(
  bars: Bars,
  setup: StructureSetup,
  to: number,
  mayTrade: MayTrade,
  maxHoldHours: number | null,
  from: number = Math.max(0, to - STRUCTURE_REPLAY_HOURS),
): StructureReplay {
  const n = setup.swingBars;
  const known = (i: number) => i >= 0 && bars.high[i] != null && bars.low[i] != null && bars.close[i] != null;
  let lastHigh: number | null = null;
  let lastLow: number | null = null;
  let long = null as Pending | null;
  let short = null as Pending | null;
  let trade = null as VirtualTrade | null;
  const result: StructureReplay = { at: to, openBefore: null, exit: null, entry: null, skipped: [], pending: { long: null, short: null } };

  for (let i = from; i <= to; i++) {
    const last = i === to;
    if (last) result.openBefore = trade;
    if (!known(i) || !known(i - 1)) {
      trade = null;
      long = null;
      short = null;
      continue;
    }
    // The swing at k = i - n is confirmed at this bar, when its whole fractal is known.
    const k = i - n;
    if (k - n >= from) {
      let isHigh = true;
      let isLow = true;
      for (let j = 1; j <= n; j++) {
        if (!known(k - j) || !known(k + j) || !known(k)) {
          isHigh = false;
          isLow = false;
          break;
        }
        if (!(bars.high[k]! > bars.high[k - j]! && bars.high[k]! >= bars.high[k + j]!)) isHigh = false;
        if (!(bars.low[k]! < bars.low[k - j]! && bars.low[k]! <= bars.low[k + j]!)) isLow = false;
      }
      if (isHigh) lastHigh = bars.high[k]!;
      if (isLow) lastLow = bars.low[k]!;
    }
    const high = bars.high[i]!;
    const low = bars.low[i]!;
    const close = bars.close[i]!;
    const previous = bars.close[i - 1]!;

    // Exits of the trade held into this bar: stop first, then take profit, then the holding time.
    if (trade) {
      let exit: StructureExit | null = null;
      if (trade.side === "long") {
        if (low <= trade.stop) exit = { reason: "stop_loss", price: Math.min(trade.stop, previous) };
        else if (high >= trade.takeProfit) exit = { reason: "take_profit", price: trade.takeProfit };
      } else {
        if (high >= trade.stop) exit = { reason: "stop_loss", price: Math.max(trade.stop, previous) };
        else if (low <= trade.takeProfit) exit = { reason: "take_profit", price: trade.takeProfit };
      }
      if (!exit && maxHoldHours !== null && i - trade.opened >= maxHoldHours) exit = { reason: "max_hold", price: close };
      if (exit) {
        if (last) result.exit = exit;
        trade = null;
      }
    }

    // Sweeps: a new sweep within the waiting time stretches the extreme and keeps the first level.
    if (lastLow !== null && lastHigh !== null && low < lastLow && close > lastLow && lastHigh > close) {
      long = long && i - long.at <= setup.setupHours ? { ...long, extreme: Math.min(long.extreme, low) } : { extreme: low, level: lastHigh, at: i };
    }
    if (lastHigh !== null && lastLow !== null && high > lastHigh && close < lastHigh && lastLow < close) {
      short = short && i - short.at <= setup.setupHours ? { ...short, extreme: Math.max(short.extreme, high) } : { extreme: high, level: lastLow, at: i };
    }
    if (long && (i - long.at > setup.setupHours || close < long.extreme)) long = null;
    if (short && (i - short.at > setup.setupHours || close > short.extreme)) short = null;

    // Entries, only while flat on a bar the agent may trade: long first, then short.
    if (trade || !mayTrade.ready(i)) continue;
    const tryEnter = (side: Side, pending: Pending): boolean => {
      if (!mayTrade.allows(i, side)) {
        if (last) result.skipped.push({ side, extreme: pending.extreme, level: pending.level, why: "filter" });
        return false;
      }
      const plan = tradePlan(side, pending.extreme, close, setup.takeProfitR);
      if (!plan) {
        if (last) result.skipped.push({ side, extreme: pending.extreme, level: pending.level, why: "risk" });
        return false;
      }
      trade = { side, opened: i, entry: close, ...plan, extreme: pending.extreme, level: pending.level };
      if (last) result.entry = trade;
      return true;
    };
    if (long && close > long.level) {
      const used = long;
      long = null;
      if (tryEnter("long", used)) {
        short = null;
        continue;
      }
    }
    if (short && close < short.level) {
      const used = short;
      short = null;
      if (tryEnter("short", used)) long = null;
    }
  }
  result.pending = { long, short };
  return result;
}
