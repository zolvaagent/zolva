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
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";

const HOUR_MS = 3_600_000;
const ALL = ["BTC", "ETH", "SOL", "XRP", "NEAR", "ZEC", "ADA", "DOGE", "LINK", "AVAX", "DOT", "LTC", "BCH", "ATOM", "TRX", "UNI", "LUNA", "FTT", "SRM"];
const LIGHTER = ["BTC", "ETH", "SOL", "XRP", "NEAR", "ZEC"];
const HALVES: Record<string, string[]> = { a: ALL.filter((_, i) => i % 2 === 0), b: ALL.filter((_, i) => i % 2 === 1) };
const COINS = process.env.LIST ? process.env.LIST.split(",") : process.env.HALF ? HALVES[process.env.HALF] : process.env.SET === "all" ? ALL : LIGHTER;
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
type Trade = { at: number; side: number; r: number };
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
function smc(c: Coin, v: Variant, target: number, cost: number, hours: number[]): { ret: Float64Array; trades: Trade[] } {
  const n = c.close.length;
  const ret = new Float64Array(n);
  const trades: Trade[] = [];
  const sma = mean(c.close, SMA_H);
  const logr = new Float64Array(n).fill(NaN);
  for (let i = 1; i < n; i++) if (c.live[i] && c.live[i - 1]) logr[i] = Math.log(c.close[i] / c.close[i - 1]);
  const m1 = mean(logr, VOL_H);
  const m2 = mean(logr.map((x) => x * x), VOL_H);
  const N = v.n;
  // Confirmed swings, newest last: [bar index, price].
  const highs: [number, number][] = [];
  const lows: [number, number][] = [];
  let side = 0, size = 0, entry = 0, stop = 0, take = 0, risk = 0, opened = 0;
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
      if (Number.isFinite(exit)) {
        ret[i] -= size * cost;
        trades.push({ at: hours[i], side, r: (side * (exit - entry) - 2 * cost * entry) / risk });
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
    const wanted = Math.min(1, target / vol);
    const tryEnter = (s: number, extreme: number): boolean => {
      if (v.filter === "trend" && (s === 1 ? price <= sma[i] : price >= sma[i])) return false;
      const st = s === 1 ? extreme * 0.999 : extreme * 1.001;
      const rk = s * (price - st);
      if (rk < 0.005 * price || rk > 0.1 * price) return false;
      let tp = price + s * 2 * rk;
      if (v.tp === "swing") {
        const pool = s === 1 ? highs : lows;
        let best = NaN;
        for (const [, p] of pool) if (s * (p - price) > 0 && !(s * (p - best) >= 0)) best = p;
        if (!Number.isFinite(best) || s * (best - price) < rk) return false;
        tp = best;
      }
      ret[i] -= wanted * cost;
      side = s; size = wanted; entry = price; stop = st; take = tp; risk = rk; opened = i;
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

async function main() {
  const now = Math.floor(Date.now() / HOUR_MS) * HOUR_MS;
  const hours: number[] = [];
  for (let h = START - (SMA_H + 200) * HOUR_MS; h < now; h += HOUR_MS) hours.push(h);
  const load = async (name: string): Promise<Coin> => {
    const rows = await ohlc(`${name}USDT`, now);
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
