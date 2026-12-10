/**
 * "Test this range": how a range order (buy in steps as the price falls into a band below the price when it was
 * placed, or sell in steps as it rises into a band above) would have done had it been placed at every hour of a
 * past window. Built for links from Tidewell's Range Orders (docs/outreach-round6-dms.md).
 *
 * Plain price statistics on hourly closes, not an agent: no rules engine (runHour) is involved, because a range
 * order is not an agent strategy and the engine has no ladder fill. Limits, shown on the page:
 * - fills are judged on hourly closes, so a wick inside an hour that came back is missed;
 * - pieces are spaced evenly across the band; the shape (even, fast, far) sets how much money each piece holds, with
 *   linear weights (Tidewell's exact split may differ);
 * - Uniswap fees the order earns while it waits are not counted; neither are swap costs.
 */

export const RANGE_TEST_PLACEMENT_HOURS = 30 * 24;
/** How long each placed order may fill, and the end point both outcomes are compared at. */
export const RANGE_TEST_HORIZON_HOURS = 7 * 24;
/** Hours after the first fill at which "bounced or kept falling" is judged. */
export const RANGE_TEST_AFTER_HOURS = 24;
export const RANGE_TEST_MAX_PIECES = 20;
export const RANGE_TEST_MAX_PCT = 90;

export type RangeSide = "buy" | "sell";

export type RangeQuery = {
  side: RangeSide;
  /** Near edge of the band, % away from the price at placement (buy: below, sell: above). */
  fromPct: number;
  /** Far edge, % away; at least fromPct. */
  toPct: number;
  pieces: number;
  shape: RangeShape;
};

/**
 * How the order's money is split across the pieces (Tidewell's names): even = the same at every level; fast ("Fast in /
 * Fast out") = most near the current price; far ("Buy the dip / Sell the top") = most at the far edge.
 */
export type RangeShape = "even" | "fast" | "far";
export const RANGE_SHAPES: readonly RangeShape[] = ["even", "fast", "far"];

export type RangeTestResult = {
  /** Hours the order was placed at (each with a full horizon after it). */
  placements: number;
  /** Unix seconds of the first and last placement. */
  firstPlacement: number;
  lastPlacement: number;
  /** Placements where at least one piece filled, and where every piece filled. */
  filledAny: number;
  filledAll: number;
  /** Average share of the pieces filled, over all placements (0..1). */
  averageFilledShare: number;
  /** Median hours from placement to the first fill, over filled placements; null when none filled. */
  medianHoursToFill: number | null;
  /**
   * After the first fill, RANGE_TEST_AFTER_HOURS later: buy side "bounced" = the close is back above the first
   * piece's level, sell side "bounced" = back below it (the move reversed). Over filled placements that have those hours.
   */
  after: { judged: number; bounced: number; kept: number; averageChangePct: number | null };
  /**
   * At the horizon, as % of the order's money: the range order (filled pieces at their levels, the rest kept as
   * cash for a buy, kept as the token for a sell) against holding the token from placement (buying it all at once
   * for a buy, never selling for a sell).
   */
  outcome: { rangePct: number; holdPct: number; rangeBetter: number };
};

/** The query from link parameters, or an error in plain words. */
export function parseRangeQuery(input: { side?: string; from?: string; to?: string; pieces?: string; shape?: string }): { query: RangeQuery } | { error: string } {
  const side = (input.side ?? "buy").toLowerCase();
  if (side !== "buy" && side !== "sell") return { error: "side must be buy or sell." };
  // No "from" means the range starts at the current price, as every Tidewell range order does.
  const fromPct = input.from === undefined || input.from === "" ? 0 : Number(input.from);
  const toPct = input.to === undefined || input.to === "" ? Math.max(fromPct, 15) : Number(input.to);
  if (!Number.isFinite(fromPct) || !Number.isFinite(toPct) || fromPct < 0 || toPct <= 0) return { error: "from and to must be percentages, such as from=5&to=15." };
  if (fromPct > toPct) return { error: "from must be the near edge (the smaller %), to the far edge." };
  if (toPct > RANGE_TEST_MAX_PCT) return { error: `to can be at most ${RANGE_TEST_MAX_PCT}%.` };
  const pieces = input.pieces === undefined || input.pieces === "" || input.pieces === "auto" ? 4 : Number(input.pieces);
  if (!Number.isInteger(pieces) || pieces < 1 || pieces > RANGE_TEST_MAX_PIECES) return { error: `pieces must be a whole number from 1 to ${RANGE_TEST_MAX_PIECES}.` };
  const shape = (input.shape === undefined || input.shape === "" ? "even" : input.shape.toLowerCase()) as RangeShape;
  if (!RANGE_SHAPES.includes(shape)) return { error: "shape must be even, fast or far." };
  return { query: { side, fromPct, toPct, pieces, shape } };
}

/** Price levels of the pieces, from the near edge to the far edge, for a placement at `price`. */
export function pieceLevels(price: number, query: RangeQuery): number[] {
  const sign = query.side === "buy" ? -1 : 1;
  const step = query.pieces === 1 ? 0 : (query.toPct - query.fromPct) / (query.pieces - 1);
  // One piece sits at the middle of the band.
  const pcts = query.pieces === 1 ? [(query.fromPct + query.toPct) / 2] : Array.from({ length: query.pieces }, (_, i) => query.fromPct + step * i);
  return pcts.map((pct) => price * (1 + (sign * pct) / 100));
}

/** Share of the order's money (buy) or tokens (sell) in each piece, near edge first; sums to 1. */
export function pieceWeights(query: RangeQuery): number[] {
  const n = query.pieces;
  // Linear: fast gives the near piece n parts and the far piece 1, far the reverse.
  const raw = Array.from({ length: n }, (_, i) => (query.shape === "fast" ? n - i : query.shape === "far" ? i + 1 : 1));
  const total = raw.reduce((a, b) => a + b, 0);
  return raw.map((weight) => weight / total);
}

const median = (values: number[]) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/**
 * Tests `query` on hourly `closes` (oldest first, null = no close that hour; startTs is the first hour). The order
 * is placed at each of the last `placementHours` hours that still have a full horizon after them, so the window
 * ends RANGE_TEST_HORIZON_HOURS before the newest close. null when there are not enough closes.
 */
export function testRange(closes: readonly (number | null)[], startTs: number, query: RangeQuery, placementHours = RANGE_TEST_PLACEMENT_HOURS): RangeTestResult | null {
  const horizon = RANGE_TEST_HORIZON_HOURS;
  const lastPlacement = closes.length - 1 - horizon;
  const firstPlacement = Math.max(0, lastPlacement - placementHours + 1);
  if (lastPlacement < 0) return null;

  const buy = query.side === "buy";
  const weights = pieceWeights(query);
  // A buy piece fills when a close is at or below its level; a sell piece when a close is at or above it.
  const reached = (close: number, level: number) => (buy ? close <= level : close >= level);
  let placements = 0;
  let filledAny = 0;
  let filledAll = 0;
  let filledShareSum = 0;
  const hoursToFill: number[] = [];
  let judged = 0;
  let bounced = 0;
  const afterChanges: number[] = [];
  let rangeSum = 0;
  let holdSum = 0;
  let rangeBetter = 0;

  for (let i = firstPlacement; i <= lastPlacement; i++) {
    const price = closes[i];
    const end = closes[i + horizon];
    if (price == null || end == null) continue;
    placements += 1;
    const levels = pieceLevels(price, query);
    const filled = new Array<boolean>(levels.length).fill(false);
    let firstFill: number | null = null;
    for (let j = i + 1; j <= i + horizon; j++) {
      const close = closes[j];
      if (close == null) continue;
      levels.forEach((level, k) => {
        if (!filled[k] && reached(close, level)) {
          filled[k] = true;
          if (firstFill === null) firstFill = j;
        }
      });
    }
    const filledCount = filled.filter(Boolean).length;
    filledShareSum += filledCount / levels.length;
    if (filledCount > 0 && firstFill !== null) {
      filledAny += 1;
      if (filledCount === levels.length) filledAll += 1;
      hoursToFill.push(firstFill - i);
      const later = closes[firstFill + RANGE_TEST_AFTER_HOURS];
      if (later != null && firstFill + RANGE_TEST_AFTER_HOURS < closes.length) {
        judged += 1;
        const firstLevel = levels[filled.indexOf(true)];
        if (buy ? later > firstLevel : later < firstLevel) bounced += 1;
        afterChanges.push((later / firstLevel - 1) * 100);
      }
    }

    // Each piece holds its shape's share of the order's money (buy) or of the tokens (sell).
    let rangeValue = 0;
    levels.forEach((level, k) => {
      const share = weights[k];
      if (buy) rangeValue += filled[k] ? (share / level) * end : share; // tokens bought at the level, or cash kept
      else rangeValue += filled[k] ? (share * level) / price : (share * end) / price; // sold at the level, or still held
    });
    const rangePct = (rangeValue - 1) * 100;
    // Holding the token from placement: bought all at once (buy side), or simply never sold (sell side).
    const holdPct = (end / price - 1) * 100;
    rangeSum += rangePct;
    holdSum += holdPct;
    if (rangePct > holdPct) rangeBetter += 1;
  }
  if (!placements) return null;

  return {
    placements,
    firstPlacement: startTs + firstPlacement * 3600,
    lastPlacement: startTs + lastPlacement * 3600,
    filledAny,
    filledAll,
    averageFilledShare: filledShareSum / placements,
    medianHoursToFill: median(hoursToFill),
    after: { judged, bounced, kept: judged - bounced, averageChangePct: afterChanges.length ? afterChanges.reduce((a, b) => a + b, 0) / afterChanges.length : null },
    outcome: { rangePct: rangeSum / placements, holdPct: holdSum / placements, rangeBetter },
  };
}
