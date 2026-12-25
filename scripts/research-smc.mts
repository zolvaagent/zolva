/**
 * Research (read-only): mechanical ICT/SMC "sweep + change of character" setup on hourly bars, as a portfolio.
 *
 * Owner (2026-12-08, via the Lighter go-live session): "masih kekeh dengan bisa lebih fleksibel. tau konsep ICT/SMC ?"
 * Goal: an agent that catches reversals and bottoms (dip longs) and takes profit, unlike Vol Trend.
 *
 * PRE-REGISTERED (committed before the first run; nothing below changes after it):
 *   Data: Binance spot hourly OHLC (data-api.binance.vision), real Binance perp funding (data.binance.vision zips,
 *   same cache as research-portfolio-momentum.mts), 0.05% a fill, 2x costs as the stress check. 2020-10-15 to now.
 *   Swing points: fractal with N bars each side (swing high: high above the N highs before and at or above the N
 *   after); a swing is known only N bars after it (no look-ahead).
 *   Long setup:
 *     1. Sweep: a bar whose low goes below the last confirmed swing low and closes back above it. Its low is the sweep
 *        extreme (a later sweep bar before the entry lowers it). The CHoCH level is the most recent confirmed swing
 *        high at the sweep, which must be above the sweep bar's close.
 *     2. CHoCH: a close above the CHoCH level within 48 bars of the sweep. A close below the sweep extreme, or 48
 *        bars, cancels the setup.
 *     3. Entry on the CHoCH bar's close (no FVG retrace: one entry rule only).
 *     4. Stop 0.1% beyond the sweep extreme. Skip the trade when the risk (entry to stop) is under 0.5% or over 10%.
 *   Short setup: the mirror image (sweep above the last swing high, close below a higher low).
 *   Take profit: TP=2R (entry +- 2x risk), or TP=swing (the nearest confirmed opposite swing at entry, beyond the
 *   entry; the trade is skipped when that is under 1R away or there is none).
 *   Exit order within a bar: a gap through the stop exits at the open; stop before take profit when both are in the
 *   same bar (conservative); 240 bars max hold, out at the close. One position per coin.
 *   HTF filter: F=both (any setup) or F=trend (longs only when close > SMA 1200 h, shorts only when below).
 *   Size: vol target (20% over 720 h, also reported at 40%), at most 1x per sleeve, equal sleeves over live coins,
 *   portfolio 2x, funding paid or earned while held. Same as the Vol Trend portfolio.
 *   Grid: N in {3, 6, 12} x TP in {2R, swing} x F in {both, trend} = 12 variants.
 *   Choice: on the 6 Lighter markets (BTC ETH SOL XRP NEAR ZEC) at vol 20%, the best ratio of yearly compound to worst
 *   drop over 2020-10-15 to 2023-12-31, among variants with at least 100 trades in that period.
 *   GO (paper only, never live) when the chosen variant: passes the usual rule on the 6 markets (positive in at least
 *   4 of 6 years 2021-2026, worst drop under 30%, positive 2024+, positive overall at 2x costs), has a positive
 *   average R after costs in 2024+, and is positive overall with a worst drop under 30% on both 19-coin halves (not
 *   used for the choice). Everything else, including the 1 and 2 year windows, is reported for information.
 *
 *   npx tsx scripts/research-smc.mts                 (6 Lighter markets, choice + report)
 *   LIST=... or HALF=a|b or SET=all                   (other sets, same chosen variant via CHOSEN=N,tp,filter)
 *
 * MODE=tune (2026-12-25, owner via the Lighter session: improve SMC and make it "self improve"). PRE-REGISTERED, fixed
 * before the first run. Base = the variant chosen above (N 3, 2R, F=trend, 48 bar window, 240 bar max hold).
 * The test ends at 2026-12-01 00:00 UTC (END): the fixes were proposed after looking at the December paper trades.
 *
 * Part A, the settings (7, base included; sweep, CHoCH, stop place and 2R take profit never change):
 *   base; risk = size is risk share / stop distance instead of vol target; stop1 / stop1.5 = skip when the stop is
 *   closer than 1% / 1.5% (base 0.5%); strong = longs only above SMA x 1.03, shorts only below SMA x 0.97 with 7 day
 *   funding >= 0 (the Vol Trend entry condition); all1 / all1.5 = risk + stop1 or stop1.5 + strong.
 *   Every size stays capped at 1x of the sleeve; portfolio 2x. With the 12 variants of 2026-12-08: 18 fixed variants.
 *   Equal drop: per setting, the size multiplier (1 = vol target 20%, or 0.5% of the sleeve at risk) is raised in steps
 *   of 0.025 from 0.1 to 10 and the last one before the worst drop on the 6 Lighter markets first exceeds 20% is used
 *   (refined to 0.001), then frozen for every other set.
 *   Candidate: the highest yearly return at that drop on the 6 markets. Only this one can pass.
 *   GO for paper only if the candidate is not the base and:
 *     1. 6 markets: yearly return at least 1.10x the base's and at least 3 points above it, above the base's at 2x
 *        costs, 4 of 6 years up, 2024+ positive, average R after costs and funding in 2024+ positive.
 *     2. On the 13 other coins (SET=new, the deciding holdout), half a and half b: worst drop under 30%, positive at 2x
 *        costs, yearly return per point of worst drop above the base's.
 *
 * Part B, monthly self-tuning over the same 7 settings (walk-forward):
 *   On the 1st of each month (00:00 UTC) every setting is scored on the previous 24 months only. It starts on base and
 *   moves to the setting with the highest Sharpe (daily) when the lead is clear: the paired t value of the daily
 *   difference, both scaled to equal volatility in the window, is at least 1.5. Otherwise it stays.
 *   A switch applies to new entries; an open trade keeps its size, stop and take profit, so a switch forces no trade and
 *   its cost is only what the trades themselves pay (0.05% a fill, 2x as the check).
 *   Relative sizes: per setting the multiplier with a 20% worst drop on the 6 markets in 2020-10-15 to 2023-12-31.
 *   Judged on 2024-01-01 to 2026-12-01 only, since sizes and comparison (b) use the years before. Compared with (a) base
 *   and (b) the best fixed setting of Part A: the highest yearly return to 2023-12-31 at those sizes, 6 markets. Each of
 *   the three gets one overall multiplier for a 20% worst drop in 2024+ on the 6 markets, frozen for the other sets.
 *   On another set the tuner scores that set's own past returns (the procedure is what is tested).
 *   GO for paper only if against BOTH (a) and (b): on the 6 markets at least 1.10x and 3 points more a year, and more at
 *   2x costs; on the 13 coins and both halves more return per point of drop, with a drop under 30% and positive at 2x
 *   costs. The same tuner with a 12 month window is printed for information and cannot pass. Total: 20 tried.
 * For information in both parts: average R, win rate, closes a week, green weeks, longs and shorts apart, last 2 and 1
 *   years, Sharpe, paired bootstrap against the base (30 day blocks, 1,000 draws), base trades by stop distance, and
 *   Vol Trend at a 20% drop (MODE=equaldrop END=2026-12-01 in research-portfolio-momentum.mts).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";

const HOUR_MS = 3_600_000;
const ALL = ["BTC", "ETH", "SOL", "XRP", "NEAR", "ZEC", "ADA", "DOGE", "LINK", "AVAX", "DOT", "LTC", "BCH", "ATOM", "TRX", "UNI", "LUNA", "FTT", "SRM"];
const LIGHTER = ["BTC", "ETH", "SOL", "XRP", "NEAR", "ZEC"];
const HALVES: Record<string, string[]> = { a: ALL.filter((_, i) => i % 2 === 0), b: ALL.filter((_, i) => i % 2 === 1) };
const COINS = process.env.LIST ? process.env.LIST.split(",") : process.env.HALF ? HALVES[process.env.HALF] : process.env.SET === "all" ? ALL : process.env.SET === "new" ? ALL.slice(6) : LIGHTER;
const START = Date.UTC(2020, 9, 15);
const TRAIN_END = Date.UTC(2024, 0, 1);
const YEARS = [2021, 2022, 2023, 2024, 2025, 2026];
const COST = 0.0005;
const LUNA_END = Date.UTC(2022, 4, 13);
const SMA_H = 1200;
const VOL_H = 720;
const CACHE = process.env.BINANCE_CACHE ?? join(tmpdir(), "zolva-binance-cache");
const FUNDING_CACHE = process.env.FUNDING_CACHE ?? join(tmpdir(), "zolva-binance-funding");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** [open time, open, high, low, close] hourly, cached per symbol. */
async function ohlc(symbol: string, until: number): Promise<number[][]> {
  const file = join(CACHE, `${symbol}-1h-ohlc.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  const rows: number[][] = [];
  for (let from = Date.UTC(2020, 0, 1); from < until; ) {
    let page: unknown[][] = [];
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${symbol}&interval=1h&startTime=${from}&endTime=${until}&limit=1000`, { signal: AbortSignal.timeout(30_000) }).catch(() => null);
      if (res?.ok) { page = (await res.json()) as unknown[][]; break; }
      if (attempt >= 6) throw new Error(`${res?.status ?? "network"} ${symbol}`);
      await sleep(3000 * (attempt + 1));
    }
    if (!page.length) break;
    for (const r of page) rows.push([Number(r[0]), Number(r[1]), Number(r[2]), Number(r[3]), Number(r[4])]);
    from = Number(page[page.length - 1][0]) + HOUR_MS;
    await sleep(200);
  }
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(file, JSON.stringify(rows));
  return rows;
}

async function funding(coin: string, until: number): Promise<[number, number][] | null> {
  const file = join(FUNDING_CACHE, `${coin}USDT-funding.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  const rows: [number, number][] = [];
  for (let y = 2020, m = 8; Date.UTC(y, m, 1) < until; m === 11 ? (y++, (m = 0)) : m++) {
    const month = `${y}-${String(m + 1).padStart(2, "0")}`;
    const res = await fetch(`https://data.binance.vision/data/futures/um/monthly/fundingRate/${coin}USDT/${coin}USDT-fundingRate-${month}.zip`, { signal: AbortSignal.timeout(30_000) }).catch(() => null);
    if (!res?.ok) continue;
    const zip = Buffer.from(await res.arrayBuffer());
    const cd = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    const start = 30 + zip.readUInt16LE(26) + zip.readUInt16LE(28);
    const body = zip.subarray(start, start + zip.readUInt32LE(cd + 20));
    for (const line of (zip.readUInt16LE(8) === 8 ? inflateRawSync(body) : body).toString("utf8").split(String.fromCharCode(10))) {
      const [time, , rate] = line.split(",");
      if (/^[0-9]+$/.test(time ?? "") && Number.isFinite(Number(rate))) rows.push([Number(time), Number(rate)]);
    }
    await sleep(120);
  }
  if (!rows.length) return null;
  rows.sort((a, b) => a[0] - b[0]);
  mkdirSync(FUNDING_CACHE, { recursive: true });
  writeFileSync(file, JSON.stringify(rows));
  return rows;
}

type Coin = { name: string; open: Float64Array; high: Float64Array; low: Float64Array; close: Float64Array; fund: Float64Array; live: Uint8Array };
/** r: after trading costs (in MODE=tune also funding); gross: before both; dist: stop distance as a share of the entry. */
type Trade = { at: number; side: number; r: number; gross: number; dist: number; capped: boolean };
/** MODE=tune: how a setup is filtered and sized. k scales the size (1 = vol target 20%, or 0.5% of the sleeve at risk). */
type Setting = { name: string; size: "vol" | "risk"; minStop: number; strong: boolean; k: number };
type Variant = { n: number; tp: "2R" | "swing"; filter: "both" | "trend" };

function mean(values: Float64Array, window: number): Float64Array {
  const out = new Float64Array(values.length).fill(NaN);
  let sum = 0, count = 0;
  for (let i = 0; i < values.length; i++) {
    if (Number.isFinite(values[i])) { sum += values[i]; count++; }
    if (i >= window && Number.isFinite(values[i - window])) { sum -= values[i - window]; count--; }
    if (count === window) out[i] = sum / window;
  }
  return out;
}

/** Hourly sleeve return of one coin, plus its closed trades (R after costs). */
function smc(c: Coin, v: Variant, target: number, cost: number, hours: number[], pick?: (i: number) => Setting): { ret: Float64Array; trades: Trade[] } {
  const n = c.close.length;
  const ret = new Float64Array(n);
  const trades: Trade[] = [];
  const sma = mean(c.close, SMA_H);
  const logr = new Float64Array(n).fill(NaN);
  for (let i = 1; i < n; i++) if (c.live[i] && c.live[i - 1]) logr[i] = Math.log(c.close[i] / c.close[i - 1]);
  const m1 = mean(logr, VOL_H);
  const m2 = mean(logr.map((x) => x * x), VOL_H);
  const f7 = mean(c.fund, 168);
  const N = v.n;
  // Confirmed swings, newest last: [bar index, price].
  const highs: [number, number][] = [];
  const lows: [number, number][] = [];
  let side = 0, size = 0, entry = 0, stop = 0, take = 0, risk = 0, opened = 0, paid = 0;
  // Pending setups: long (after a sweep of a low) and short (after a sweep of a high).
  let longSetup: { extreme: number; level: number; at: number } | null = null;
  let shortSetup: { extreme: number; level: number; at: number } | null = null;
  for (let i = 1; i < n; i++) {
    if (!c.live[i] || !c.live[i - 1]) {
      if (side !== 0 && c.live[i - 1] && !c.live[i]) ret[i] = -size * cost;
      side = 0; size = 0; longSetup = null; shortSetup = null;
      continue;
    }
    // Swing at bar k = i - N is confirmed now.
    const k = i - N;
    if (k - N >= 0 && c.live[k - N]) {
      let isHigh = true, isLow = true;
      for (let j = 1; j <= N; j++) {
        if (!(c.high[k] > c.high[k - j] && c.high[k] >= c.high[k + j])) isHigh = false;
        if (!(c.low[k] < c.low[k - j] && c.low[k] <= c.low[k + j])) isLow = false;
      }
      if (isHigh) highs.push([k, c.high[k]]);
      if (isLow) lows.push([k, c.low[k]]);
    }
    const prev = c.close[i - 1];
    const price = c.close[i];
    // Mark to market, then exits within this bar.
    if (side !== 0) {
      let exit = NaN;
      if (side === 1) {
        if (c.open[i] <= stop) exit = c.open[i];
        else if (c.low[i] <= stop) exit = stop;
        else if (c.high[i] >= take) exit = take;
      } else {
        if (c.open[i] >= stop) exit = c.open[i];
        else if (c.high[i] >= stop) exit = stop;
        else if (c.low[i] <= take) exit = take;
      }
      if (!Number.isFinite(exit) && i - opened >= 240) exit = price;
      const mark = Number.isFinite(exit) ? exit : price;
      ret[i] = side * size * (mark / prev - 1) - side * size * c.fund[i];
      paid += side * c.fund[i];
      if (Number.isFinite(exit)) {
        ret[i] -= size * cost;
        const gross = (side * (exit - entry)) / risk;
        trades.push({ at: hours[i], side, r: gross - ((2 * cost + (pick ? paid : 0)) * entry) / risk, gross, dist: risk / entry, capped: size >= 1 });
        side = 0; size = 0;
      }
    }
    const vol = Math.sqrt(Math.max(0, m2[i] - m1[i] * m1[i]) * 8760);
    const lastLow = lows[lows.length - 1];
    const lastHigh = highs[highs.length - 1];
    // Sweeps (a new sweep bar extends the extreme of a pending setup).
    if (lastLow && c.low[i] < lastLow[1] && price > lastLow[1] && lastHigh && lastHigh[1] > price) {
      longSetup = longSetup && i - longSetup.at <= 48 ? { extreme: Math.min(longSetup.extreme, c.low[i]), level: longSetup.level, at: longSetup.at } : { extreme: c.low[i], level: lastHigh[1], at: i };
    }
    if (lastHigh && c.high[i] > lastHigh[1] && price < lastHigh[1] && lastLow && lastLow[1] < price) {
      shortSetup = shortSetup && i - shortSetup.at <= 48 ? { extreme: Math.max(shortSetup.extreme, c.high[i]), level: shortSetup.level, at: shortSetup.at } : { extreme: c.high[i], level: lastLow[1], at: i };
    }
    if (longSetup && (i - longSetup.at > 48 || price < longSetup.extreme)) longSetup = null;
    if (shortSetup && (i - shortSetup.at > 48 || price > shortSetup.extreme)) shortSetup = null;
    if (side !== 0 || !(vol > 0) || !Number.isFinite(sma[i])) continue;
    const setting = pick?.(i);
    const tryEnter = (s: number, extreme: number): boolean => {
      if (v.filter === "trend" && (s === 1 ? price <= sma[i] : price >= sma[i])) return false;
      if (setting?.strong && (s === 1 ? price <= sma[i] * 1.03 : price >= sma[i] * 0.97 || !(f7[i] >= 0))) return false;
      const st = s === 1 ? extreme * 0.999 : extreme * 1.001;
      const rk = s * (price - st);
      if (rk < (setting?.minStop ?? 0.005) * price || rk > 0.1 * price) return false;
      let tp = price + s * 2 * rk;
      if (v.tp === "swing") {
        const pool = s === 1 ? highs : lows;
        let best = NaN;
        for (const [, p] of pool) if (s * (p - price) > 0 && !(s * (p - best) >= 0)) best = p;
        if (!Number.isFinite(best) || s * (best - price) < rk) return false;
        tp = best;
      }
      const wanted = Math.min(1, !setting ? target / vol : setting.size === "vol" ? (0.2 * setting.k) / vol : (0.005 * setting.k) / (rk / price));
      ret[i] -= wanted * cost;
      side = s; size = wanted; entry = price; stop = st; take = tp; risk = rk; opened = i; paid = 0;
      return true;
    };
    if (longSetup && price > longSetup.level) { const e = longSetup.extreme; longSetup = null; if (tryEnter(1, e)) { shortSetup = null; continue; } }
    if (shortSetup && price < shortSetup.level) { const e = shortSetup.extreme; shortSetup = null; if (tryEnter(-1, e)) longSetup = null; }
  }
  return { ret, trades };
}

type Stats = { years: number[]; drop: number; trainCagr: number; trainDrop: number; testRet: number; total: number; cagr: number };

function leveraged(hourly: Float64Array, lev: number, hours: number[]): Stats {
  const n = hours.length;
  const eq = new Float64Array(n);
  let e = 1;
  for (let i = 0; i < n; i++) { if (hours[i] >= START) e = Math.max(0, e * (1 + lev * hourly[i])); eq[i] = e; }
  const idx = (t: number) => { const k = hours.findIndex((h) => h >= t); return k < 0 ? n - 1 : k; };
  const span = (a: number, b: number) => {
    let peak = eq[a], worst = 0;
    for (let i = a; i <= b; i++) { peak = Math.max(peak, eq[i]); if (peak > 0) worst = Math.max(worst, 1 - eq[i] / peak); }
    return { ret: eq[a] > 0 ? eq[b] / eq[a] - 1 : -1, drop: worst };
  };
  const s0 = idx(START);
  const years = YEARS.map((y) => span(Math.max(s0, idx(Date.UTC(y, 0, 1)) - 1), Math.min(n - 1, idx(Date.UTC(y + 1, 0, 1)) - 1)).ret);
  const tr = span(s0, idx(TRAIN_END) - 1);
  const whole = span(s0, n - 1);
  const yrs = (hours[n - 1] - START) / (365 * 24 * HOUR_MS);
  const trainYrs = (TRAIN_END - START) / (365 * 24 * HOUR_MS);
  return { years, drop: whole.drop, trainCagr: Math.pow(Math.max(0, 1 + tr.ret), 1 / trainYrs) - 1, trainDrop: tr.drop, testRet: span(idx(TRAIN_END) - 1, n - 1).ret, total: whole.ret, cagr: Math.pow(Math.max(0, 1 + whole.ret), 1 / yrs) - 1 };
}

const pct = (v: number) => (Number.isFinite(v) ? `${v >= 0 ? "+" : ""}${(v * 100).toFixed(0)}%` : "-").padStart(6);
const tradeStats = (t: Trade[], from = -Infinity, to = Infinity) => {
  const s = t.filter((x) => x.at >= from && x.at < to);
  const win = s.filter((x) => x.r > 0).length;
  return `trades ${String(s.length).padStart(5)}  win ${s.length ? ((100 * win) / s.length).toFixed(0).padStart(3) : "  -"}%  avg R ${s.length ? (s.reduce((a, x) => a + x.r, 0) / s.length).toFixed(2).padStart(5) : "    -"}`;
};

/** MODE=tune: Part A (fixes at equal drop) and Part B (monthly self-tuning), see the header. */
function tune(data: Coin[], lighter: Coin[], hours: number[]) {
  const BASE: Variant = { n: 3, tp: "2R", filter: "trend" };
  const settings: Setting[] = [
    { name: "base", size: "vol", minStop: 0.005, strong: false, k: 1 },
    { name: "risk", size: "risk", minStop: 0.005, strong: false, k: 1 },
    { name: "stop1", size: "vol", minStop: 0.01, strong: false, k: 1 },
    { name: "stop1.5", size: "vol", minStop: 0.015, strong: false, k: 1 },
    { name: "strong", size: "vol", minStop: 0.005, strong: true, k: 1 },
    { name: "all1", size: "risk", minStop: 0.01, strong: true, k: 1 },
    { name: "all1.5", size: "risk", minStop: 0.015, strong: true, k: 1 },
  ];
  const end = hours.length;
  const at = (t: number) => { const i = hours.findIndex((h) => h >= t); return i < 0 ? end : i; };
  const first = at(START), split = at(TRAIN_END);
  const book = (set: Coin[], pick: (i: number) => Setting, cost: number) => {
    const runs = set.map((c) => smc(c, BASE, 0.2, cost, hours, pick));
    const out = new Float64Array(end);
    for (let i = 0; i < end; i++) {
      let sum = 0, count = 0;
      for (let j = 0; j < set.length; j++) if (set[j].live[i]) { sum += runs[j].ret[i]; count++; }
      out[i] = count ? sum / count : 0;
    }
    return { out, trades: runs.flatMap((r) => r.trades) };
  };
  const curve = (out: Float64Array, from: number, to: number) => {
    let e = 1, peak = 1, drop = 0;
    const weeks = new Map<number, number>();
    for (let i = from; i < to; i++) {
      e = Math.max(0, e * (1 + 2 * out[i])); peak = Math.max(peak, e); drop = Math.max(drop, 1 - e / peak);
      const week = Math.floor((hours[i] - Date.UTC(2020, 0, 6)) / (168 * HOUR_MS)); // 2020-01-06 is a Monday
      weeks.set(week, (weeks.get(week) ?? 1) * (1 + 2 * out[i]));
    }
    return { yearly: Math.pow(e, 8760 / (to - from)) - 1, drop, green: [...weeks.values()].filter((v) => v > 1).length / weeks.size };
  };
  /** Largest multiplier before the worst drop first exceeds 20%. */
  const fit = (run: (k: number) => Float64Array, from: number, to: number) => {
    const ok = (k: number) => curve(run(k), from, to).drop <= 0.2;
    let good = 0.1;
    for (let step = 5; step <= 400; step++) {
      if (ok(step / 40)) { good = step / 40; continue; }
      let lo = good, hi = step / 40;
      while (hi - lo > 0.001) { const mid = (lo + hi) / 2; if (ok(mid)) lo = mid; else hi = mid; }
      return lo;
    }
    return good;
  };
  const daily = (out: Float64Array, from: number, to: number) => {
    const days: number[] = [];
    for (let i = from; i + 24 <= to; i += 24) { let e = 1; for (let k = i; k < i + 24; k++) e *= 1 + 2 * out[k]; days.push(e - 1); }
    return days;
  };
  const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  const sd = (a: number[]) => { const m = avg(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };
  const sharpe = (a: number[]) => (sd(a) > 0 ? (avg(a) / sd(a)) * Math.sqrt(365) : 0);
  const winShare = (a: number[], b: number[]) => {
    let seed = 20261225;
    const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    const perDrop = (days: number[], order: Int32Array) => {
      let e = 1, peak = 1, worst = 0;
      for (const d of order) { e *= 1 + days[d]; peak = Math.max(peak, e); worst = Math.max(worst, 1 - e / peak); }
      return (Math.pow(e, 365 / order.length) - 1) / worst;
    };
    let wins = 0;
    const order = new Int32Array(a.length);
    for (let draw = 0; draw < 1000; draw++) {
      for (let k = 0; k < order.length; ) { const from = Math.floor(random() * a.length); for (let j = 0; j < 30 && k < order.length; j++) order[k++] = (from + j) % a.length; }
      if (perDrop(a, order) > perDrop(b, order)) wins++;
    }
    return wins / 1000;
  };
  const one = (v: number) => `${v >= 0 ? "+" : ""}${(v * 100).toFixed(1)}%`;
  const tradeLine = (t: Trade[]) => `${t.length} trades, won ${((100 * t.filter((x) => x.r > 0).length) / t.length).toFixed(0)}%, avg R ${avg(t.map((x) => x.r)).toFixed(3)}`;
  const report = (name: string, b: { out: Float64Array; trades: Trade[] }, dbl: Float64Array, from: number, baseDays: number[]) => {
    const w = curve(b.out, from, end), w2 = curve(dbl, from, end);
    const t = b.trades.filter((x) => x.at >= hours[from]);
    const recent = b.trades.filter((x) => x.at >= TRAIN_END);
    const days = daily(b.out, from, end);
    const years = YEARS.map((y) => { const a = Math.max(from, at(Date.UTC(y, 0, 1))), z = at(Date.UTC(y + 1, 0, 1)); return z > a ? b.out.slice(a, z).reduce((e, r) => e * (1 + 2 * r), 1) - 1 : NaN; });
    console.log(`\n${name}`);
    console.log(`  years ${years.map(pct).join("")}  yearly ${one(w.yearly)}  drop ${one(w.drop)}  per point ${(w.yearly / w.drop).toFixed(2)}  2x costs ${one(w2.yearly)}  Sharpe ${sharpe(days).toFixed(2)}  beats base in ${pct(winShare(days, baseDays))} of draws`);
    console.log(`  ${tradeLine(t)}; 2024+ ${tradeLine(recent)}; closes/wk ${(t.length / ((end - from) / 168)).toFixed(2)}; green weeks ${pct(w.green)}; at cap ${pct(t.filter((x) => x.capped).length / t.length)}`);
    console.log(`  longs ${tradeLine(t.filter((x) => x.side === 1))}; shorts ${tradeLine(t.filter((x) => x.side === -1))}`);
    for (const y of [2, 1]) { const a = end - y * 8760, l = curve(b.out, a, end), lt = b.trades.filter((x) => x.at >= hours[a]); console.log(`  last ${y} y: yearly ${one(l.yearly)}  drop ${one(l.drop)}  green weeks ${pct(l.green)}  ${tradeLine(lt)}`); }
    return { w, w2, years, recentR: avg(recent.map((x) => x.r)) };
  };
  const isLighter = data.length === lighter.length && data.every((c, j) => c === lighter[j]);
  const yes = (checks: Record<string, boolean>) => console.log(`  checks: ${Object.entries(checks).map(([k, ok]) => `${k} ${ok ? "yes" : "NO"}`).join(", ")}`);
  type R = ReturnType<typeof report>;
  const against = (r: R, b: R): Record<string, boolean> => isLighter
    ? { "1.10x and +3 points": r.w.yearly >= 1.1 * b.w.yearly && r.w.yearly >= b.w.yearly + 0.03, "2x costs above": r.w2.yearly > b.w2.yearly }
    : { "drop < 30%": r.w.drop < 0.3, "2x costs positive": r.w2.yearly > 0, "return/drop above": r.w.yearly / r.w.drop > b.w.yearly / b.w.drop };

  console.log(`\nSet ${data.map((c) => c.name).join(" ")}, to ${new Date(hours[end - 1] + HOUR_MS).toISOString().slice(0, 16)}Z`);
  // Base at multiplier 1 (vol target 20%), the 2026-12-08 definition: trades by stop distance, before and after costs.
  const plain = book(data, () => settings[0], COST);
  const p = curve(plain.out, first, end);
  console.log(`Base at vol target 20%: yearly ${one(p.yearly)}, drop ${one(p.drop)}, ${tradeLine(plain.trades)}`);
  for (const [a, z] of [[0.005, 0.01], [0.01, 0.015], [0.015, 0.025], [0.025, 0.1]]) {
    const t = plain.trades.filter((x) => x.dist >= a && x.dist < z);
    console.log(`  stop ${a * 100}-${z * 100}%: ${tradeLine(t)}, before costs and funding ${avg(t.map((x) => x.gross)).toFixed(3)}, cost ${avg(t.map((x) => (2 * COST) / x.dist)).toFixed(3)} R`);
  }

  console.log("\n=== Part A: 20% worst drop on the 6 Lighter markets, sizes frozen there ===");
  let aBase: R | null = null, aDays: number[] = [];
  for (const s of settings) {
    const k = fit((m) => book(lighter, () => ({ ...s, k: m }), COST).out, first, end);
    const set = { ...s, k };
    const b = book(data, () => set, COST);
    if (!aBase) aDays = daily(b.out, first, end);
    const r = report(`${s.name}: ${s.size === "vol" ? `vol target ${(k * 20).toFixed(1)}%` : `risk ${(k * 0.5).toFixed(2)}% of the sleeve a trade`}`, b, book(data, () => set, COST * 2).out, first, aDays);
    aBase ??= r;
    yes({ ...against(r, aBase), ...(isLighter ? { "4 of 6 years": r.years.filter((y) => y > 0).length >= 4, "2024+": curve(b.out, split, end).yearly > 0, "avg R 2024+": r.recentR > 0 } : {}) });
  }

  console.log("\n=== Part B: judged on 2024-01-01 onward, 20% worst drop in that period on the 6 Lighter markets ===");
  const sized = settings.map((s) => ({ ...s, k: fit((m) => book(lighter, () => ({ ...s, k: m }), COST).out, first, split) }));
  const trained = sized.map((s) => curve(book(lighter, () => s, COST).out, first, split).yearly);
  const fixed = sized[trained.indexOf(Math.max(...trained))];
  console.log(`Training to 2023 at 20% drop: ${sized.map((s, j) => `${s.name} ${one(trained[j])}`).join(", ")} -> best fixed: ${fixed.name}`);
  const schedule = (set: Coin[], months: number) => {
    const runs = sized.map((s) => book(set, () => s, COST).out);
    const chosen = new Array<Setting>(end).fill(sized[0]);
    const log: string[] = [];
    let now = 0;
    for (let i = first; i < end; i++) {
      const d = new Date(hours[i]);
      if (d.getUTCDate() === 1 && d.getUTCHours() === 0) {
        const from = at(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - months, 1));
        if (Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - months, 1) >= START) {
          const days = runs.map((r) => daily(r, from, i)); // bars before this hour only
          const best = days.reduce((b, x, j) => (sharpe(x) > sharpe(days[b]) ? j : b), now);
          if (best !== now) {
            const a = days[best], b = days[now], sa = sd(a), sb = sd(b);
            const diff = a.map((x, j) => x / sa - b[j] / sb);
            if ((avg(diff) / sd(diff)) * Math.sqrt(diff.length) >= 1.5) { now = best; log.push(`${d.toISOString().slice(0, 7)} ${sized[now].name}`); }
          }
        }
      }
      chosen[i] = sized[now];
    }
    return { chosen, log };
  };
  const contenders = [
    { name: "(a) base", of: () => ({ chosen: new Array<Setting>(end).fill(sized[0]), log: [] as string[] }) },
    { name: `(b) best fixed: ${fixed.name}`, of: () => ({ chosen: new Array<Setting>(end).fill(fixed), log: [] as string[] }) },
    { name: "tuner, 24 months", of: (set: Coin[]) => schedule(set, 24) },
    { name: "tuner, 12 months (information only)", of: (set: Coin[]) => schedule(set, 12) },
  ];
  const results: R[] = [];
  let bDays: number[] = [];
  for (const c of contenders) {
    const home = c.of(lighter);
    const m = fit((k) => book(lighter, (i) => ({ ...home.chosen[i], k: home.chosen[i].k * k }), COST).out, split, end);
    const { chosen, log } = c.of(data);
    const pick = (i: number) => ({ ...chosen[i], k: chosen[i].k * m });
    const b = book(data, pick, COST);
    if (!results.length) bDays = daily(b.out, split, end);
    const r = report(`${c.name}: overall multiplier ${m.toFixed(2)}`, b, book(data, pick, COST * 2).out, split, bDays);
    if (results.length >= 2) {
      console.log(`  switches: ${log.join(", ") || "none"}`);
      yes(against(r, results[0]));
      yes(against(r, results[1]));
    }
    results.push(r);
  }
}

async function main() {
  const now = process.env.END ? Date.parse(process.env.END) : process.env.MODE === "tune" ? Date.UTC(2026, 11, 1) : Math.floor(Date.now() / HOUR_MS) * HOUR_MS;
  const hours: number[] = [];
  for (let h = START - (SMA_H + 200) * HOUR_MS; h < now; h += HOUR_MS) hours.push(h);
  const load = async (name: string): Promise<Coin> => {
    const rows = await ohlc(`${name}USDT`, Math.floor(Date.now() / HOUR_MS) * HOUR_MS);
    const at = new Map<number, number[]>(rows.map((r) => [r[0], r]));
    const last = name === "LUNA" ? LUNA_END : rows[rows.length - 1][0];
    const m = hours.length;
    const c: Coin = { name, open: new Float64Array(m).fill(NaN), high: new Float64Array(m).fill(NaN), low: new Float64Array(m).fill(NaN), close: new Float64Array(m).fill(NaN), fund: new Float64Array(m), live: new Uint8Array(m) };
    let prev: number[] | null = null;
    for (let i = 0; i < m; i++) {
      const r = at.get(hours[i]);
      const bar = r ?? (prev ? [hours[i], prev[4], prev[4], prev[4], prev[4]] : null); // missing hour: flat bar
      if (r) prev = r;
      if (bar && hours[i] >= rows[0][0] && hours[i] <= last) { c.open[i] = bar[1]; c.high[i] = bar[2]; c.low[i] = bar[3]; c.close[i] = bar[4]; c.live[i] = 1; }
    }
    const f = await funding(name, now);
    if (f) for (const [t, rate] of f) { const k = Math.floor((t - hours[0]) / HOUR_MS); if (k >= 0 && k < m) c.fund[k] += rate; }
    else for (let i = 0; i < m; i++) c.fund[i] = 0.1 / 8760;
    console.log(`  ${name}: ${rows.length} bars${f ? "" : " (no funding: 10%/yr assumed)"}`);
    return c;
  };
  const lighter: Coin[] = [];
  for (const s of LIGHTER) lighter.push(await load(s));
  const data: Coin[] = [];
  for (const s of COINS) data.push(lighter.find((c) => c.name === s) ?? (await load(s)));

  if (process.env.MODE === "tune") return tune(data, lighter, hours);

  const book = (set: Coin[], v: Variant, target: number, cost: number) => {
    const runs = set.map((c) => smc(c, v, target, cost, hours));
    const out = new Float64Array(hours.length);
    for (let i = 0; i < hours.length; i++) {
      let sum = 0, count = 0;
      for (let j = 0; j < set.length; j++) if (set[j].live[i]) { sum += runs[j].ret[i]; count++; }
      out[i] = count ? sum / count : 0;
    }
    return { out, trades: runs.flatMap((r) => r.trades) };
  };

  // Choice on the 6 Lighter markets at vol 20%.
  const variants: Variant[] = [];
  for (const n of [3, 6, 12]) for (const tp of ["2R", "swing"] as const) for (const filter of ["both", "trend"] as const) variants.push({ n, tp, filter });
  const name = (v: Variant) => `N ${v.n} TP ${v.tp} F ${v.filter}`;
  console.log(`\nChoice: 6 Lighter markets, vol 20%, portfolio 2x, training 2020-10-15 to 2023-12-31`);
  let chosen: Variant | null = null, best = -Infinity;
  for (const v of variants) {
    const b = book(lighter, v, 0.2, COST);
    const s = leveraged(b.out, 2, hours);
    const trainTrades = b.trades.filter((t) => t.at < TRAIN_END).length;
    const ratio = s.trainDrop > 0 ? s.trainCagr / s.trainDrop : 0;
    console.log(`  ${name(v).padEnd(26)} train cagr ${pct(s.trainCagr)}  drop ${pct(-s.trainDrop)}  ratio ${ratio.toFixed(2).padStart(6)}  train trades ${trainTrades}  | all yrs ${s.years.map(pct).join("")}`);
    if (trainTrades >= 100 && ratio > best) { best = ratio; chosen = v; }
  }
  if (process.env.CHOSEN) { const [n, tp, filter] = process.env.CHOSEN.split(","); chosen = { n: Number(n), tp: tp as Variant["tp"], filter: filter as Variant["filter"] }; }
  if (!chosen) { console.log("No variant has 100 training trades: NO-GO"); return; }
  console.log(`CHOSEN: ${name(chosen)}`);

  console.log(`\nSet ${COINS.join(" ")}; cost ${COST * 100}% a fill; years ${YEARS.join(" ")}`);
  const last = hours[hours.length - 1];
  for (const target of [0.2, 0.4]) {
    const b = book(data, chosen, target, COST);
    const s = leveraged(b.out, 2, hours);
    const s2 = leveraged(book(data, chosen, target, COST * 2).out, 2, hours);
    const pass = s.years.filter((x) => x > 0).length >= 4 && s.drop < 0.3 && s.testRet > 0 && s2.total > 0;
    console.log(`\nVol ${target * 100}%: ${s.years.map(pct).join("")}  drop ${pct(-s.drop)}  test ${pct(s.testRet)}  cagr ${pct(s.cagr)}  2x-cost total ${pct(s2.total)}  ${pass ? "PASS" : "fail"}`);
    console.log(`  all:  ${tradeStats(b.trades)}`);
    console.log(`  2024+: ${tradeStats(b.trades, TRAIN_END)}`);
    console.log(`  longs ${tradeStats(b.trades.filter((t) => t.side === 1))}   shorts ${tradeStats(b.trades.filter((t) => t.side === -1))}`);
    for (const days of [730, 365]) {
      const from = last - days * 24 * HOUR_MS;
      const a = hours.findIndex((h) => h >= from);
      let e = 1, peak = 1, drop = 0;
      for (let i = a + 1; i < hours.length; i++) { e *= 1 + 2 * b.out[i]; peak = Math.max(peak, e); drop = Math.max(drop, 1 - e / peak); }
      console.log(`  last ${days} d: total ${pct(e - 1)}  per yr ${pct(Math.pow(e, 365 / days) - 1)}  drop ${pct(-drop)}  ${tradeStats(b.trades, from)}`);
    }
  }
}

main();
