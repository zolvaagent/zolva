import { describe, expect, it } from "vitest";

import { compareTwins } from "./twin.ts";

const H = 3600;

describe("compareTwins", () => {
  it("compares only the hours both twins recorded since the live start", () => {
    const paper = [
      { ts: 0, equity: 50 }, // before live: ignored
      { ts: H, equity: 100 },
      { ts: 2 * H, equity: 110 }, // live missed this hour: ignored
      { ts: 3 * H, equity: 90 },
      { ts: 4 * H, equity: 120 },
    ];
    const live = [
      { ts: H, equity: 500 },
      { ts: 3 * H, equity: 450 },
      { ts: 4 * H, equity: 550 },
    ];
    const result = compareTwins(paper, live, H);
    expect(result).not.toBeNull();
    expect(result!.hours).toBe(3);
    expect(result!.from).toBe(H);
    expect(result!.to).toBe(4 * H);
    expect(result!.paper.returnPct).toBeCloseTo(20);
    expect(result!.paper.worstDropPct).toBeCloseTo(10);
    expect(result!.live.returnPct).toBeCloseTo(10);
    expect(result!.live.worstDropPct).toBeCloseTo(10);
    expect(result!.gapPts).toBeCloseTo(-10);
  });

  it("returns null with fewer than 2 shared hours", () => {
    expect(compareTwins([{ ts: H, equity: 1 }], [{ ts: H, equity: 1 }], 0)).toBeNull();
    expect(compareTwins([], [], 0)).toBeNull();
  });
});
