import { describe, expect, it } from "vitest";

import raw from "./2026.json";
import { between, boardScene, figureScene, GREEN, gridPoints, hoursScene, INK, priceScene, saidNoScene, tradedDots, type Frame, type Scene } from "./scenes";
import type { WrappedData } from "./types";

const data = raw as unknown as WrappedData;
const FRAMES: Record<string, Frame> = {
  desktop: { width: 1440, height: 810, copyEnd: 295 },
  laptop: { width: 1024, height: 640, copyEnd: 230 },
  phone: { width: 375, height: 740, copyEnd: 350 },
};
const disc = gridPoints((x, y) => Math.hypot(x - 200, y - 200) < 180, 400, data.hours);

const scenes = (frame: Frame): Record<string, Scene> => ({
  figure: figureScene(frame, disc, () => INK),
  hours: hoursScene(frame, data, () => ({ c: INK, scale: 1 })),
  saidNo: saidNoScene(frame, data),
  best: priceScene(frame, data.best, data.hours, GREEN),
  worst: priceScene(frame, data.worst, data.hours, GREEN),
  board: boardScene(frame, data.board, data.hours),
});

describe.each(Object.entries(FRAMES))("scenes on a %s", (_, frame) => {
  it.each(Object.entries(scenes(frame)))("%s keeps one dot per hour, inside the window", (_name, scene) => {
    expect(scene.dots).toHaveLength(data.hours);
    for (const { x, y, r } of scene.dots) {
      expect(x - r).toBeGreaterThanOrEqual(0);
      expect(x + r).toBeLessThanOrEqual(frame.width);
      expect(y - r).toBeGreaterThanOrEqual(0);
      expect(y + r).toBeLessThanOrEqual(frame.height);
    }
  });

  it.each(["best", "worst"] as const)("%s keeps its two labels apart", (name) => {
    const [bought, sold] = scenes(frame)[name].labels;
    const left = (label: typeof bought) => (label.align === "left" ? label.x : label.x - 112);
    const overlap = Math.abs(left(bought) - left(sold)) < 112 && Math.abs(bought.y - sold.y) < 18;
    expect(overlap).toBe(false);
  });
});

describe("the frozen year", () => {
  it("adds up", () => {
    expect((Date.parse(data.to) - Date.parse(data.from)) / 3_600_000 + 1).toBe(data.hours);
    for (const trade of [data.best, data.worst]) {
      expect(trade.closes[0][0]).toBeLessThanOrEqual(trade.from);
      expect(trade.closes.at(-1)![0]).toBeGreaterThanOrEqual(trade.to);
    }
    expect(data.best.pnlUsd).toBeGreaterThan(0);
    expect(data.worst.pnlUsd).toBeLessThan(0);
    expect(data.worst.ranks[0]).toBe(data.worst.agent);
  });

  it("lights the right share of dots for decisions that became trades", () => {
    expect(tradedDots(1676, 99.4).size).toBe(17);
  });
});

describe("between", () => {
  const from = [{ x: 0, y: 0, r: 1, c: INK }];
  const to = [{ x: 100, y: 50, r: 3, c: GREEN }];
  it("starts at the old scene and ends exactly on the new one", () => {
    expect(between(from, to, 0, 1000, 500)[0]).toMatchObject({ x: 0, y: 0, r: 1 });
    expect(between(from, to, 1500, 1000, 500)[0]).toEqual(to[0]);
  });
});
