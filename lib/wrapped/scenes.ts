/**
 * Where every dot of /2026 goes. One dot is one hour the engine ran, and each scene places the same number
 * of dots, so the canvas can move them from one figure to the next. Pure: no canvas or DOM here.
 */
import type { Outcome, WrappedData, WrappedTrade } from "./types.ts";

export type Rgb = [number, number, number];
export type Dot = { x: number; y: number; r: number; c: Rgb };
export type Label = { x: number; y: number; text: string; align: "left" | "right" };
export type Scene = { dots: Dot[]; labels: Label[] };
/** The window, and where the scene's words end (px from the top). */
export type Frame = { width: number; height: number; copyEnd: number };
/** Points spread evenly inside a figure, in 0..1, and the distance between them. */
export type Points = { points: [number, number][]; step: number };

export const INK: Rgb = [18, 17, 22];
export const WHITE: Rgb = [246, 247, 244];
export const LAVENDER: Rgb = [152, 150, 255];
export const GREEN: Rgb = [1, 208, 98];
export const ORANGE: Rgb = [255, 122, 69];
const PURPLE: Rgb = [128, 117, 255];
const GREY_ON_WHITE: Rgb = [205, 204, 212];
const GREY_ON_INK: Rgb = [98, 96, 107];

export const OUTCOME_COLOR: Record<Outcome, Rgb> = { both: GREEN, money: LAVENDER, beat: WHITE, neither: GREY_ON_INK };
export const OUTCOMES: Outcome[] = ["both", "money", "beat", "neither"];

/** Matches the breakpoint in Wrapped.module.css. */
const PHONE_MAX = 820;
/** Room for the footer (note and arrows) under the dots. */
const FOOT = 112;
const DOT = 0.36;

export const css = (color: Rgb) => `rgb(${Math.round(color[0])},${Math.round(color[1])},${Math.round(color[2])})`;
export const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** A steady pseudo random number in 0..1 for dot `index`, the same on every visit. */
export function noise(index: number): number {
  const value = Math.sin(index * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}

/**
 * At most `count` points on the densest honeycomb grid that fits inside a size x size figure; the few dots left
 * over share a spot, because dropping points instead would leave holes. Also inlined by scripts/wrapped-card.mjs.
 */
export function gridPoints(inside: (x: number, y: number) => boolean, size: number, count: number): Points {
  const grid = (step: number) => {
    const points: [number, number][] = [];
    for (let y = step / 2, row = 0; y < size; y += step * 0.866, row += 1) {
      for (let x = step / 2 + (row % 2) * (step / 2); x < size; x += step) if (inside(x, y)) points.push([x / size, y / size]);
    }
    return points;
  };
  let low = 2;
  let high = size / 10;
  for (let pass = 0; pass < 18; pass += 1) {
    const middle = (low + high) / 2;
    if (grid(middle).length > count) low = middle;
    else high = middle;
  }
  const found = grid(high);
  return { points: Array.from({ length: count }, (_, index) => found[index % found.length]), step: high / size };
}

type Box = { x: number; y: number; width: number; height: number };
const gutter = (width: number) => Math.min(72, Math.max(20, width * 0.05));

/** Words on the left, a square figure on the right; below the words on a phone. */
function figureBox({ width, height, copyEnd }: Frame): Box {
  const edge = gutter(width);
  if (width > PHONE_MAX) {
    const side = Math.min(width * 0.44, height - 240);
    return { x: width - edge - side, y: (height - side) / 2, width: side, height: side };
  }
  const y = copyEnd + 32;
  const side = Math.max(120, Math.min(width - edge * 2, height - FOOT - y));
  return { x: (width - side) / 2, y, width: side, height: side };
}

/** Words on top, the dots across the whole width below. */
function wideBox({ width, height, copyEnd }: Frame): Box {
  const edge = gutter(width);
  const y = Math.max(copyEnd + 32, width > PHONE_MAX ? height * 0.46 : 0);
  return { x: edge, y, width: width - edge * 2, height: Math.max(80, height - FOOT - y) };
}

export function figureScene(frame: Frame, figure: Points, color: (index: number) => Rgb): Scene {
  const box = figureBox(frame);
  const r = figure.step * box.width * DOT;
  return { dots: figure.points.map(([x, y], index) => ({ x: box.x + x * box.width, y: box.y + y * box.height, r, c: color(index) })), labels: [] };
}

/** Every hour since the first run. Wide screens: a column per day, a row per hour (UTC). Phones: a row per two days. */
export function hoursScene(frame: Frame, data: Pick<WrappedData, "from" | "hours">, paint: (index: number) => { c: Rgb; scale: number }): Scene {
  const box = wideBox(frame);
  const startHour = new Date(data.from).getUTCHours();
  const phone = frame.width <= PHONE_MAX;
  const run = phone ? 48 : 24;
  const runs = Math.ceil((startHour + data.hours) / run);
  const dx = box.width / (phone ? run : runs);
  const dy = box.height / (phone ? runs : run);
  const dots = Array.from({ length: data.hours }, (_, index) => {
    const at = startHour + index;
    const [column, row] = phone ? [at % run, Math.floor(at / run)] : [Math.floor(at / run), at % run];
    const { c, scale } = paint(index);
    return { x: box.x + (column + 0.5) * dx, y: box.y + (row + 0.5) * dy, r: Math.min(dx, dy) * DOT * scale, c };
  });
  return { dots, labels: [] };
}

/** The share of dots that stands for the decisions that became a trade: the ratio, not the hours of real trades. */
export function tradedDots(hours: number, oneIn: number): Set<number> {
  const count = Math.max(1, Math.round(hours / oneIn));
  return new Set(Array.from({ length: count }, (_, index) => Math.floor(((index + 0.15 + noise(index + 3) * 0.7) * hours) / count)));
}

export function saidNoScene(frame: Frame, data: Pick<WrappedData, "from" | "hours" | "decisions" | "trades">): Scene {
  const traded = tradedDots(data.hours, data.decisions / data.trades);
  return hoursScene(frame, data, (index) => (traded.has(index) ? { c: PURPLE, scale: 2.6 } : { c: GREY_ON_WHITE, scale: 0.8 }));
}

const LABEL_WIDTH = 112;
const LABEL_LINE = 22;

/** The price as a dotted area, each column a slice of time, dark while the agent held. */
export function priceScene(frame: Frame, trade: WrappedTrade, count: number, background: Rgb): Scene {
  const box = wideBox(frame);
  const columns = frame.width > PHONE_MAX ? 128 : 48;
  const values = trade.closes.map(([, close]) => close);
  const low = Math.min(...values);
  const range = Math.max(...values) - low || 1;
  const dx = box.width / columns;
  const roof = LABEL_LINE * 2;
  const bars = Array.from({ length: columns }, (_, index) => {
    const [time, close] = trade.closes[Math.round((index / (columns - 1)) * (trade.closes.length - 1))];
    return { x: box.x + (index + 0.5) * dx, y: box.y + roof + (1 - (close - low) / range) * (box.height - roof) * 0.82, held: time >= trade.from && time <= trade.to };
  });

  // The closest rows that need no more dots than there are, but never so close that a column reads as a line.
  const base = box.y + box.height;
  const needed = (step: number) => bars.reduce((sum, bar) => sum + Math.floor((base - bar.y) / step) + 1, 0);
  let near = 1;
  let far = 60;
  for (let pass = 0; pass < 24; pass += 1) {
    const middle = (near + far) / 2;
    if (needed(middle) > count) near = middle;
    else far = middle;
  }
  const step = Math.max(far, dx * 0.85);
  const r = Math.min(dx * DOT, step * 0.42, 5);
  const faded = mix(background, INK, 0.24);
  const dots: Dot[] = [];
  for (const bar of bars) {
    for (let y = bar.y, row = 0; y <= base && dots.length < count; y += step, row += 1) dots.push({ x: bar.x, y, r: row === 0 && bar.held ? r * 1.25 : r, c: bar.held ? INK : faded });
  }
  // Dots this chart has no room for wait, invisible, on the ones it shows.
  for (let index = 0, shown = dots.length; dots.length < count; index += 1) dots.push({ ...dots[index % shown], r: 0 });

  const held = bars.filter((bar) => bar.held);
  const first = held[0];
  const last = held[held.length - 1];
  // A label sits above every column it covers.
  const label = (bar: { x: number }, text: string, align: Label["align"]): Label => {
    const left = align === "left" ? bar.x : bar.x - LABEL_WIDTH;
    return { x: bar.x, y: Math.min(...bars.filter((other) => other.x >= left - dx && other.x <= left + LABEL_WIDTH + dx).map((other) => other.y)) - 18, text, align };
  };
  const bought = label(first, `Bought $${trade.entry.toFixed(2)}`, first.x < frame.width * 0.4 ? "left" : "right");
  const sold = label(last, `Sold $${trade.exit.toFixed(2)}`, last.x > frame.width * 0.7 ? "right" : "left");
  if (last.x - first.x < LABEL_WIDTH * 2.2 && Math.abs(bought.y - sold.y) < LABEL_LINE) bought.y = sold.y - LABEL_LINE;
  return { dots, labels: [bought, sold] };
}

/** One cluster of dots per public agent, grouped by how its year went. */
export function boardScene(frame: Frame, board: WrappedData["board"], count: number): Scene {
  const box = figureBox(frame);
  const agents = OUTCOMES.flatMap((outcome) => Array.from({ length: board[outcome] }, () => outcome));
  const columns = Math.ceil(Math.sqrt(agents.length));
  const cell = box.width / columns;
  const dots = agents.flatMap((outcome, agent) => {
    const size = Math.floor(count / agents.length) + (agent < count % agents.length ? 1 : 0);
    const x = box.x + ((agent % columns) + 0.5) * cell;
    const y = box.y + (Math.floor(agent / columns) + 0.5) * cell;
    // Sunflower order (the golden angle) fills each circle evenly.
    return Array.from({ length: size }, (_, index) => {
      const radius = Math.sqrt((index + 0.5) / size) * cell * 0.36;
      return { x: x + Math.cos(index * 2.39996) * radius, y: y + Math.sin(index * 2.39996) * radius, r: cell * 0.052, c: OUTCOME_COLOR[outcome] };
    });
  });
  return { dots, labels: [] };
}

/** `to` with every dot part of the way from `from`: dots leave a little apart, by their own noise. */
export function between(from: Dot[], to: Dot[], elapsedMs: number, moveMs: number, spreadMs: number): Dot[] {
  return to.map((dot, index) => {
    const start = from[index] ?? dot;
    const progress = Math.min(1, Math.max(0, (elapsedMs - noise(index) * spreadMs) / moveMs));
    const t = 1 - (1 - progress) ** 4;
    return { x: start.x + (dot.x - start.x) * t, y: start.y + (dot.y - start.y) * t, r: start.r + (dot.r - start.r) * t, c: mix(start.c, dot.c, t) };
  });
}
