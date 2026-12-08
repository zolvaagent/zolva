import { describe, expect, it } from "vitest";

import { replayStructure, tradePlan, type Bars, type MayTrade, type StructureSetup } from "./structure";

const setup: StructureSetup = { kind: "sweepChoch", swingBars: 1, setupHours: 48, takeProfitR: 2 };
const always: MayTrade = { ready: () => true, allows: () => true };

// [high, low, close] per hour. Swing high 103 (hour 1), swing low 98 (hour 2), a sweep to 97 that closes back
// above 98 (hour 4), then a close above 103 (hour 6): the change of character.
const LONG: [number, number, number][] = [
  [101, 99, 100],
  [103, 100, 102],
  [102, 98, 99],
  [101, 99, 100],
  [100, 97, 99],
  [102, 98.5, 101],
  [104, 100.5, 103.5],
];
const STOP = 97 * 0.999;
const TAKE = 103.5 + 2 * (103.5 - STOP);

function toBars(rows: [number, number, number][]): Bars {
  return { high: rows.map((row) => row[0]), low: rows.map((row) => row[1]), close: rows.map((row) => row[2]) };
}
/** The same hours upside down (around 200): a long setup becomes a short one. */
function mirror(rows: [number, number, number][]): [number, number, number][] {
  return rows.map(([high, low, close]) => [200 - low, 200 - high, 200 - close]);
}

describe("replayStructure", () => {
  it("waits after a sweep of the last swing low, then goes long on a close above the swing high", () => {
    const bars = toBars(LONG);
    const waiting = replayStructure(bars, setup, 5, always, null);
    expect(waiting.entry).toBeNull();
    expect(waiting.pending.long).toEqual({ extreme: 97, level: 103, at: 4 });
    const fired = replayStructure(bars, setup, 6, always, null);
    expect(fired.entry).toMatchObject({ side: "long", opened: 6, entry: 103.5, extreme: 97, level: 103 });
    expect(fired.entry!.stop).toBeCloseTo(STOP, 9);
    expect(fired.entry!.takeProfit).toBeCloseTo(TAKE, 9);
    expect(fired.openBefore).toBeNull();
  });

  it("finds the mirror image as a short", () => {
    const fired = replayStructure(toBars(mirror(LONG)), setup, 6, always, null);
    expect(fired.entry).toMatchObject({ side: "short", extreme: 103, level: 97 });
  });

  it("knows the trade it holds, and exits at the stop first, then the take profit, then the holding time", () => {
    const held = replayStructure(toBars([...LONG, [106, 103, 105]]), setup, 7, always, null);
    expect(held.openBefore).toMatchObject({ side: "long", opened: 6 });
    expect(held.exit).toBeNull();
    const stopped = replayStructure(toBars([...LONG, [120, 96, 110]]), setup, 7, always, null);
    expect(stopped.exit).toEqual({ reason: "stop_loss", price: STOP });
    const won = replayStructure(toBars([...LONG, [120, 103, 110]]), setup, 7, always, null);
    expect(won.exit).toEqual({ reason: "take_profit", price: TAKE });
    const old = replayStructure(toBars([...LONG, [106, 103, 105], [106, 103, 104]]), setup, 8, always, 2);
    expect(old.exit).toEqual({ reason: "max_hold", price: 104 });
  });

  it("fills a stop the previous close was already past at that close", () => {
    const bars = toBars([...LONG, [106, 103, 105], [106, 95, 97]]);
    const gapped: Bars = { ...bars, close: bars.close.map((close, i) => (i === 7 ? 96 : close)) };
    // Hour 7 closes at 96 although its low (103) stayed above the stop, as can happen in odd data; hour 8 opens
    // there, below the stop, and its low reaches the stop: the exit is at 96, not at the stop.
    expect(replayStructure(gapped, setup, 8, always, null).exit).toEqual({ reason: "stop_loss", price: 96 });
  });

  it("uses a trigger up when the trend filter blocks it, but keeps it when the hour is not ready", () => {
    const blocked = replayStructure(toBars(LONG), setup, 6, { ready: () => true, allows: () => false }, null);
    expect(blocked.entry).toBeNull();
    expect(blocked.skipped).toEqual([{ side: "long", extreme: 97, level: 103, why: "filter" }]);
    expect(blocked.pending.long).toBeNull();
    const early = replayStructure(toBars(LONG), setup, 6, { ready: () => false, allows: () => true }, null);
    expect(early.entry).toBeNull();
    expect(early.pending.long).toEqual({ extreme: 97, level: 103, at: 4 });
  });

  it("cancels a setup on a close below the sweep's extreme, or when it waits too long", () => {
    const broken = toBars([...LONG.slice(0, 5), [99, 96, 96.5], [104, 100.5, 103.5]]);
    expect(replayStructure(broken, setup, 6, always, null).entry).toBeNull();
    expect(replayStructure(toBars(LONG), { ...setup, setupHours: 1 }, 6, always, null).entry).toBeNull();
  });

  it("drops the trade and the setups at a gap in the data", () => {
    const bars = toBars([...LONG, [106, 103, 105]]);
    const gapped: Bars = { ...bars, close: bars.close.map((close, i) => (i === 5 ? null : close)) };
    expect(replayStructure(gapped, setup, 6, always, null).entry).toBeNull();
  });
});

describe("tradePlan", () => {
  it("puts the stop 0.1% beyond the extreme and the take profit at 2R", () => {
    const plan = tradePlan("long", 97, 103.5, 2)!;
    expect(plan.stop).toBeCloseTo(STOP, 9);
    expect(plan.takeProfit).toBeCloseTo(TAKE, 9);
    const short = tradePlan("short", 103, 96.5, 2)!;
    expect(short.stop).toBeCloseTo(103.103, 9);
    expect(short.takeProfit).toBeCloseTo(96.5 - 2 * (103.103 - 96.5), 9);
  });

  it("skips a trade whose risk is under 0.5% or over 10% of the price", () => {
    expect(tradePlan("long", 103, 103.2, 2)).toBeNull();
    expect(tradePlan("long", 80, 103.5, 2)).toBeNull();
  });
});
