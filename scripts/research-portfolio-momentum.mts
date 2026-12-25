/**
 * Research only (read-only, public data, no database): momentum as a many-coin portfolio, with leverage
 * (2026-11-25, owner: "go research again. jadilah ambisius. kamu boleh research dari source lain").
 * Sources: time-series momentum is the most robust crypto effect in the literature (e.g. VU journal 2026: ~32% a
 * year, beats cross-sectional); cross-sectional momentum (Liu, Tsyvinski & Wu, NBER w25882: ~3% a week long-short
 * 2014-2020) is disputed as fragile and outlier driven (Springer s11408-025-00474-9). The idea here: our one rule
 * that passed (Vol Trend) spread over many coins should cut the worst drop, which is what lets leverage be used.
 *
 * Everything below was fixed before the first run.
 *
 * Universe (19 Binance USDT pairs, hourly closes 2020-10-15 to now): BTC ETH SOL XRP NEAR ZEC ADA DOGE LINK AVAX
 *   DOT LTC BCH ATOM TRX UNI plus three that collapsed, so survivors do not flatter the result: LUNA (cut at
 *   2022-05-13 00:00 UTC, before the symbol was reused for a new token), FTT, SRM (until their data ends).
 *   Funding: Binance perp funding (data.binance.vision); a coin without funding data pays 10% a year on longs.
 * Costs: 0.05% a fill on every change of position (check: COST=0.001). Leverage L: the portfolio's hourly
 *   return is multiplied by L; if the account falls to 5% or less it is liquidated (hourly closes, optimistic).
 *
 * P1  Vol Trend portfolio: each coin runs the shipped rule (long when close > SMA(1200 h) x 1.03, exit below
 *     the SMA; 20% volatility target over 720 h, daily resize when > 25% off, 15% stop) long only, or long + short
 *     (short when close < SMA x 0.97 and 7 day funding >= 0). The portfolio holds every live coin in equal
 *     weight, rebalanced each hour (each coin's own hourly return, averaged). L 1, 2, 3 = 6 configurations.
 * P2  Cross-sectional momentum: every Monday 00:00 UTC rank the live coins by their return over the last LB days
 *     and hold the top K in equal weight; long + short variant also shorts the bottom K. Gate variant: hold longs
 *     only while BTC > its SMA(1200 h) and shorts only while BTC < it, else cash. LB 7 or 28 days x K 3 or 5 x
 *     gate on/off x long only / long + short = 16 rules x L 1, 2, 3 = 48.
 * Pass rule (portfolio): positive in at least 4 of the 6 years 2021-2026, worst drop under 30%, positive test
 *   (2024 to now), still positive at 2x costs. P2 selection first: train-OK = 2 of 2021-2023 positive and a
 *   training drop under 30%; lock the 3 best training returns. P1 has 6 configurations and is judged directly.
 *   Check (not selection): the same on two halves of the universe (HALF=a or HALF=b).
 *
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/research-portfolio-momentum.mts
 *
 * MODE=exits (2026-12-08, owner via the Lighter session: the live agent feels too slow, "terlalu jauh"; test a take
 * profit, a trailing stop, a faster trend and a dip re-entry). Fixed before the first run.
 * Rule: the P1 Vol Trend L+S sleeve (short only while 7 day funding >= 0, 15% stop from entry, daily resize at
 * 25%), equal weight over the 6 Lighter markets (LIST=BTC,ETH,SOL,XRP,NEAR,ZEC), portfolio leverage 2x.
 * Grid (one change at a time against the base):
 *   trend   SMA 1200 h (base), 600 h, 400 h (same +-3% entry offsets, exit back through the SMA)
 *   exit    none (base); take profit +15/+25/+40% from entry, selling all or half; trailing stop 8/12/20%
 *           from the best close since entry
 *   re-entry after a take profit or trail exit: "reset" = wait until price crosses back through the SMA and a new
 *           signal fires; "dip" = re-enter the same side when price pulls back 10% from its best close since the
 *           exit while still on the trend side of the SMA (for longs: the owner's dip long, only in an up trend)
 *   size    vol target 20% (Research) and 40% (the live agent since 2026-12-08)
 * Costs 0.05% a fill plus real funding; 2x costs as the check.
 * Verdict per variant against the base at the same size: BETTER only if it passes the usual rule (positive in 4 of
 * 6 years, worst drop under 30%, positive test 2024+, positive at 2x costs) AND has (a) a higher yearly compound
 * with a worst drop no larger, or (b) a worst drop at least 3 points smaller with at least 90% of the base's yearly
 * compound. Then it must keep that edge on the 19-coin universe (holdout, not used to choose).
 *
 * MODE=regime (2026-12-08, owner: "saya lebih butuh agent yang adaptive" -> "ganti gaya sesuai market"). Fixed before
 * the first run. Per coin and hour a regime is read from data up to that hour:
 *   CRASH  30 day realised volatility above k x its own average over the past year (k = 1.5, or off): be flat.
 *   TREND  price at least 3% from its SMA(1200 h) AND the SMA moved at least s over the last 168 h in the same
 *          direction (s = 0.5% or 1%): run the Vol Trend L+S rule (entry at +-3%, exit back through the SMA, shorts
 *          only while 7 day funding >= 0, 15% stop).
 *   RANGE  everything else: mean reversion on z = (price - 72 h mean) / 72 h deviation: long at z <= -Z, short at
 *          z >= +Z (Z = 2 or 2.5), exit when z crosses 0, 4% stop, 72 h max hold.
 *   A regime change closes a position opened under the other regime (its cost is charged; flips are counted).
 *   Size in every regime: vol target (20% or 40%), at most 1x per sleeve; portfolio leverage 2x; equal weight.
 * Grid: s x k x Z = 8 classifiers. Choice on the 6 Lighter markets by the best ratio of yearly compound to worst drop
 * over 2021-2023 (training); report 2024+ (test) and all years. PASS only if the chosen classifier: passes the usual
 * rule (4 of 6 years up, worst drop under 30%, positive test, positive at 2x costs), beats Vol Trend alone at the
 * same vol target on yearly compound / worst drop over all years, and does both again on each half of the 19-coin
 * universe (HALF=a and HALF=b; not used for the choice).
 *
 * MODE=equaldrop (2026-12-24, owner via the Lighter session: the live agent is too slow and has no take profit; they
 * want several trades a week, some of them closed). Fixed before the first run.
 * The 2026-12-08 study (MODE=exits) compared yearly return and drop one at a time, never at the same drop, and never
 * combined a faster trend with an exit. This mode does both.
 * Grid: trend SMA 1200 / 600 / 400 h x exit {none, take profit +25% on half, trailing stop 20%}, all with the "reset"
 *   re-entry = 9 variants (base = 1200 h, no exit). Five of them were already seen on 2026-12-08 on these 6 markets;
 *   the four combinations are new. With the 21 variants of that study: 25 different variants tried in total.
 * Sleeve, costs, funding and stop as in MODE=exits; L+S, equal weight, portfolio 2x (the live hard cap, never raised).
 * Equal drop: per variant, the vol target is raised in 0.5 point steps from 5% to 100% and the last one before the
 *   worst drop (hourly, 2020-10-15 to now, on the 6 Lighter markets) first exceeds 20% is used, refined to 0.01 point.
 *   The sleeve cap (size 1x) stays on; the share of in-position hours at the cap is printed, since scaling stops
 *   there. A variant that never reaches 20% keeps the 100% target.
 * Candidate: the one variant with the highest yearly return at that 20% drop on the 6 Lighter markets. Only this one
 *   can pass; the others are printed for information.
 * GO for a paper agent only if the candidate is not the base and, with its vol target frozen from the 6 markets:
 *   1. 6 markets: yearly return at least 1.10x the base's at the same 20% drop (a smaller lead is noise from one
 *      worst drop), and still above the base's at 2x costs; positive in 4 of 6 years, 2024+ positive.
 *   2. Holdout, on each of half a, half b and the 13 coins that are not on the 6 markets (NEW=1): worst drop under
 *      30%, positive at 2x costs, and yearly return per point of worst drop above the base's (base at its own frozen
 *      target). The halves contain the 6 markets (3 each), so the 13 coins are the only unseen data.
 *   Everything else is NO-GO.
 * For information: Sharpe (daily), a paired bootstrap (30 day blocks, 1,000 draws, fixed seed) of how often the variant
 *   has more return per point of drop than the base, and per variant: closes a week (full and partial apart, over all
 *   coins of the set; daily resizes counted apart), share of full closes in profit (whole trade, after costs and
 *   funding), green weeks (Monday to Sunday UTC), median holding time of full closes, and the last 2 and 1 years.
 * Owner's goal is judged apart from GO: "several trades a week, some closed" = at least 2 full or partial closes a
 *   week on the 6 markets.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";

import { binanceCloses, HOUR_MS } from "./binance-history.mts";

const ALL = ["BTC", "ETH", "SOL", "XRP", "NEAR", "ZEC", "ADA", "DOGE", "LINK", "AVAX", "DOT", "LTC", "BCH", "ATOM", "TRX", "UNI", "LUNA", "FTT", "SRM"];
const HALVES: Record<string, string[]> = { a: ALL.filter((_, i) => i % 2 === 0), b: ALL.filter((_, i) => i % 2 === 1) };
// Check only (added after the first run): LIST=BTC,ETH,... runs the portfolio on a chosen subset.
const COINS = process.env.NEW ? ALL.slice(6) : process.env.LIST ? process.env.LIST.split(",") : process.env.HALF ? HALVES[process.env.HALF] : ALL;
const START = Date.UTC(2020, 9, 15);
const TRAIN_END = Date.UTC(2024, 0, 1);
const YEARS = [2021, 2022, 2023, 2024, 2025, 2026];
const COST = Number(process.env.COST ?? 0.0005);
const LUNA_END = Date.UTC(2022, 4, 13);
const FUNDING_CACHE = process.env.FUNDING_CACHE ?? join(tmpdir(), "zolva-binance-funding");
const SMA_H = 1200;
const VOL_H = 720;

async function funding(coin: string, until: number): Promise<[number, number][] | null> {
  const file = join(FUNDING_CACHE, `${coin}USDT-funding.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  const rows: [number, number][] = [];
  for (let y = 2020, m = 8; Date.UTC(y, m, 1) < until; m === 11 ? (y++, (m = 0)) : m++) {
    const month = `${y}-${String(m + 1).padStart(2, "0")}`;
    const url = `https://data.binance.vision/data/futures/um/monthly/fundingRate/${coin}USDT/${coin}USDT-fundingRate-${month}.zip`;
    const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    if (!response.ok) continue;
    const zip = Buffer.from(await response.arrayBuffer());
    const cd = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    const start = 30 + zip.readUInt16LE(26) + zip.readUInt16LE(28);
    const body = zip.subarray(start, start + zip.readUInt32LE(cd + 20));
    for (const line of (zip.readUInt16LE(8) === 8 ? inflateRawSync(body) : body).toString("utf8").split(String.fromCharCode(10))) {
      const [time, , rate] = line.split(",");
      if (/^[0-9]+$/.test(time ?? "") && Number.isFinite(Number(rate))) rows.push([Number(time), Number(rate)]);
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  if (!rows.length) return null;
  rows.sort((a, b) => a[0] - b[0]);
  mkdirSync(FUNDING_CACHE, { recursive: true });
  writeFileSync(file, JSON.stringify(rows));
  return rows;
}

/** Per coin, aligned to `hours`: close (NaN before listing or after the end), funding paid this hour by a long. */
type Coin = { close: Float64Array; fund: Float64Array; live: Uint8Array };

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

/** Hourly return of one coin's Vol Trend sleeve (fraction of the sleeve), costs and funding included. */
function volTrendReturns(c: Coin, shorts: boolean, cost: number): Float64Array {
  const n = c.close.length;
  const out = new Float64Array(n);
  const sma = mean(c.close, SMA_H);
  const logr = new Float64Array(n).fill(NaN);
  for (let i = 1; i < n; i++) if (c.live[i] && c.live[i - 1]) logr[i] = Math.log(c.close[i] / c.close[i - 1]);
  const m1 = mean(logr, VOL_H);
  const sq = logr.map((v) => v * v);
  const m2 = mean(sq, VOL_H);
  const f7 = mean(c.fund, 168);
  let side = 0, size = 0, stopRef = 0;
  for (let i = 1; i < n; i++) {
    if (!c.live[i] || !c.live[i - 1]) {
      if (side !== 0 && c.live[i - 1] && !c.live[i]) out[i] = -size * cost; // closed at the last price
      side = 0; size = 0;
      continue;
    }
    const r = c.close[i] / c.close[i - 1] - 1;
    out[i] = side * size * r - (side !== 0 ? side * size * c.fund[i] : 0);
    const price = c.close[i];
    const vol = Math.sqrt(Math.max(0, m2[i] - m1[i] * m1[i]) * 8760);
    if (!Number.isFinite(sma[i]) || !(vol > 0)) continue;
    const wanted = Math.min(1, 0.2 / vol);
    let target = side;
    if (side === 1 && (price < sma[i] || price <= stopRef * 0.85)) target = 0;
    if (side === -1 && (price > sma[i] || price >= stopRef * 1.15 || f7[i] < 0)) target = 0;
    if (target === 0) {
      if (price > sma[i] * 1.03) target = 1;
      else if (shorts && price < sma[i] * 0.97 && f7[i] >= 0) target = -1;
      if (target === side) target = side; // unchanged
    }
    if (target !== side) {
      out[i] -= (size + (target !== 0 ? wanted : 0)) * cost;
      side = target;
      size = target !== 0 ? wanted : 0;
      stopRef = price;
    } else if (side !== 0 && i % 24 === 0 && Math.abs(size - wanted) > 0.25 * wanted) {
      out[i] -= Math.abs(size - wanted) * cost;
      size = wanted;
    }
  }
  return out;
}

type ExitOpts = { sma: number; tp: { level: number; share: number } | null; trail: number | null; reentry: "reset" | "dip"; target: number };

/** One sleeve's trades: full closes, partial closes (hour index) and daily resizes; hours in position and at the cap. */
type SleeveLog = { closes: { at: number; held: number; pnl: number }[]; partials: number[]; resizes: number[]; inHours: number; capHours: number; openPnl: number };
const newLog = (): SleeveLog => ({ closes: [], partials: [], resizes: [], inHours: 0, capHours: 0, openPnl: 0 });

/** The P1 L+S sleeve with an optional take profit / trailing stop / faster trend / re-entry (MODE=exits). */
function volTrendX(c: Coin, o: ExitOpts, cost: number, entries?: Uint32Array, log?: SleeveLog): Float64Array {
  const n = c.close.length;
  const out = new Float64Array(n);
  const sma = mean(c.close, o.sma);
  const logr = new Float64Array(n).fill(NaN);
  for (let i = 1; i < n; i++) if (c.live[i] && c.live[i - 1]) logr[i] = Math.log(c.close[i] / c.close[i - 1]);
  const m1 = mean(logr, VOL_H);
  const m2 = mean(logr.map((v) => v * v), VOL_H);
  const f7 = mean(c.fund, 168);
  let side = 0, size = 0, entry = 0, best = 0, mult = 1, tpDone = false;
  let blocked = 0; // side that may not re-enter until reset or dip
  let extreme = 0; // best close on the blocked side since the exit
  let opened = 0, pnl = 0; // the open trade, for the log only
  for (let i = 1; i < n; i++) {
    if (!c.live[i] || !c.live[i - 1]) {
      if (side !== 0 && c.live[i - 1] && !c.live[i]) {
        out[i] = -size * cost;
        log?.closes.push({ at: i, held: i - opened, pnl: pnl - size * cost });
        pnl = 0;
      }
      side = 0; size = 0; blocked = 0;
      continue;
    }
    const price = c.close[i];
    out[i] = side * size * (price / c.close[i - 1] - 1) - (side !== 0 ? side * size * c.fund[i] : 0);
    if (side !== 0) {
      pnl += out[i];
      if (log) { log.inHours++; if (size >= 1) log.capHours++; }
    }
    const vol = Math.sqrt(Math.max(0, m2[i] - m1[i] * m1[i]) * 8760);
    if (!Number.isFinite(sma[i]) || !(vol > 0)) continue;
    const wanted = Math.min(1, o.target / vol);
    const up = price > sma[i] * 1.03;
    const down = price < sma[i] * 0.97;
    const close = (reason: "regime" | "managed") => {
      out[i] -= size * cost;
      log?.closes.push({ at: i, held: i - opened, pnl: pnl - size * cost });
      pnl = 0;
      if (reason === "managed") { blocked = side; extreme = price; }
      side = 0; size = 0;
    };
    if (side !== 0) {
      best = side === 1 ? Math.max(best, price) : Math.min(best, price);
      const gain = side * (price / entry - 1);
      const regimeExit = side === 1 ? price < sma[i] : price > sma[i] || f7[i] < 0;
      if (regimeExit || gain <= -0.15) close("regime");
      else if (o.trail !== null && side * (price / best - 1) <= -o.trail) close("managed");
      else if (o.tp && !tpDone && gain >= o.tp.level) {
        if (o.tp.share >= 1) close("managed");
        else { out[i] -= size * o.tp.share * cost; pnl -= size * o.tp.share * cost; log?.partials.push(i); size *= 1 - o.tp.share; mult = 1 - o.tp.share; tpDone = true; }
      }
    }
    // A blocked side clears on a reset (price back through the SMA) or, in dip mode, on a 10% pullback.
    if (blocked !== 0) {
      if (blocked === 1 ? price < sma[i] : price > sma[i]) blocked = 0;
      else {
        extreme = blocked === 1 ? Math.max(extreme, price) : Math.min(extreme, price);
        if (o.reentry === "dip" && blocked * (price / extreme - 1) <= -0.1 && (blocked === 1 ? price > sma[i] : price < sma[i] && f7[i] >= 0)) {
          out[i] -= wanted * cost;
          side = blocked; size = wanted; entry = price; best = price; mult = 1; tpDone = false; blocked = 0;
          opened = i; pnl = -wanted * cost;
          if (entries) entries[i]++;
          continue;
        }
      }
    }
    if (side === 0) {
      let target = 0;
      if (up && blocked !== 1) target = 1;
      else if (down && f7[i] >= 0 && blocked !== -1) target = -1;
      if (target !== 0) {
        out[i] -= wanted * cost;
        side = target; size = wanted; entry = price; best = price; mult = 1; tpDone = false;
        opened = i; pnl = -wanted * cost;
        if (entries) entries[i]++;
      }
    } else if (i % 24 === 0 && Math.abs(size - wanted * mult) > 0.25 * wanted * mult) {
      out[i] -= Math.abs(size - wanted * mult) * cost;
      pnl -= Math.abs(size - wanted * mult) * cost;
      log?.resizes.push(i);
      size = wanted * mult;
    }
  }
  if (log) log.openPnl = pnl;
  return out;
}

type RegimeOpts = { slope: number; crashK: number | null; z: number; target: number };

/** Regime switching sleeve (MODE=regime): CRASH flat, TREND Vol Trend L+S, RANGE mean reversion. */
function volRegime(c: Coin, o: RegimeOpts, cost: number, flips: { n: number }, entries?: Uint32Array): Float64Array {
  const n = c.close.length;
  const out = new Float64Array(n);
  const sma = mean(c.close, SMA_H);
  const logr = new Float64Array(n).fill(NaN);
  for (let i = 1; i < n; i++) if (c.live[i] && c.live[i - 1]) logr[i] = Math.log(c.close[i] / c.close[i - 1]);
  const m1 = mean(logr, VOL_H);
  const m2 = mean(logr.map((v) => v * v), VOL_H);
  const vol = m1.map((m, i) => Math.sqrt(Math.max(0, m2[i] - m * m) * 8760));
  const volAvg = mean(vol, 8760);
  const f7 = mean(c.fund, 168);
  const mean72 = mean(c.close, 72);
  const sq72 = mean(c.close.map((v) => v * v), 72);
  let side = 0, size = 0, entry = 0, opened = 0;
  let mode: "trend" | "range" | null = null;
  let trendSide = 0; // Vol Trend hysteresis, tracked in every regime
  let lastRegime = "";
  for (let i = 1; i < n; i++) {
    if (!c.live[i] || !c.live[i - 1]) {
      if (side !== 0 && c.live[i - 1] && !c.live[i]) out[i] = -size * cost;
      side = 0; size = 0; mode = null;
      continue;
    }
    const price = c.close[i];
    out[i] = side * size * (price / c.close[i - 1] - 1) - (side !== 0 ? side * size * c.fund[i] : 0);
    if (!Number.isFinite(sma[i]) || !(vol[i] > 0) || i < 168 || !Number.isFinite(sma[i - 168])) continue;
    const wanted = Math.min(1, o.target / vol[i]);
    if (trendSide === 1 && price < sma[i]) trendSide = 0;
    if (trendSide === -1 && (price > sma[i] || f7[i] < 0)) trendSide = 0;
    if (trendSide === 0) {
      if (price > sma[i] * 1.03) trendSide = 1;
      else if (price < sma[i] * 0.97 && f7[i] >= 0) trendSide = -1;
    }
    const slope = sma[i] / sma[i - 168] - 1;
    const crash = o.crashK !== null && Number.isFinite(volAvg[i]) && vol[i] > o.crashK * volAvg[i];
    const trend = Math.abs(price / sma[i] - 1) >= 0.03 && Math.abs(slope) >= o.slope && Math.sign(slope) === Math.sign(price - sma[i]);
    const regime = crash ? "crash" : trend ? "trend" : "range";
    if (regime !== lastRegime && lastRegime !== "") flips.n++;
    lastRegime = regime;
    const flat = () => {
      out[i] -= size * cost;
      side = 0;
      size = 0;
      mode = null;
    };
    // A position opened under another regime is closed when the regime changes.
    if (side !== 0 && (regime === "crash" || (mode === "trend" && regime !== "trend") || (mode === "range" && regime !== "range"))) flat();
    if (side !== 0 && mode === "trend" && (side * (price / entry - 1) <= -0.15 || trendSide !== side)) flat();
    const sd = Math.sqrt(Math.max(0, sq72[i] - mean72[i] * mean72[i]));
    const z = sd > 0 ? (price - mean72[i]) / sd : 0;
    if (side !== 0 && mode === "range" && (side * (price / entry - 1) <= -0.04 || i - opened >= 72 || (side === 1 ? z >= 0 : z <= 0))) flat();
    if (side === 0 && regime === "trend" && trendSide !== 0) {
      out[i] -= wanted * cost;
      side = trendSide;
      size = wanted;
      entry = price;
      opened = i;
      mode = "trend";
      if (entries) entries[i]++;
    } else if (side === 0 && regime === "range" && Number.isFinite(z)) {
      const want = z <= -o.z ? 1 : z >= o.z ? -1 : 0;
      if (want !== 0) {
        out[i] -= wanted * cost;
        side = want;
        size = wanted;
        entry = price;
        opened = i;
        mode = "range";
        if (entries) entries[i]++;
      }
    } else if (side !== 0 && mode === "trend" && i % 24 === 0 && Math.abs(size - wanted) > 0.25 * wanted) {
      out[i] -= Math.abs(size - wanted) * cost;
      size = wanted;
    }
  }
  return out;
}

type Weights = (i: number) => Map<number, number>;

/** Cross-sectional momentum: returns the portfolio's hourly return directly. */
function crossSectional(coins: Coin[], btc: Coin, lb: number, k: number, gate: boolean, shorts: boolean, hours: number[], cost: number): Float64Array {
  const n = hours.length;
  const out = new Float64Array(n);
  const btcSma = mean(btc.close, SMA_H);
  let weights = new Map<number, number>();
  for (let i = 1; i < n; i++) {
    // return of the held book over this hour
    let r = 0;
    for (const [j, w] of weights) {
      const c = coins[j];
      if (c.live[i] && c.live[i - 1]) r += w * (c.close[i] / c.close[i - 1] - 1) - w * c.fund[i];
    }
    out[i] = r;
    for (const [j] of weights) if (!coins[j].live[i]) weights.delete(j); // a dead coin leaves the book
    const d = new Date(hours[i]);
    if (d.getUTCDay() !== 1 || d.getUTCHours() !== 0) continue;
    const back = i - lb * 24;
    if (back < 0) continue;
    const ranked = coins
      .map((c, j) => ({ j, ret: c.live[i] && c.live[back] ? c.close[i] / c.close[back] - 1 : NaN }))
      .filter((x) => Number.isFinite(x.ret))
      .sort((a, b) => b.ret - a.ret);
    if (ranked.length < 2 * k) continue;
    const up = btc.close[i] > btcSma[i];
    const next = new Map<number, number>();
    const longOk = !gate || up;
    const shortOk = shorts && (!gate || !up);
    const legs = (longOk ? 1 : 0) + (shortOk ? 1 : 0);
    if (longOk) for (const x of ranked.slice(0, k)) next.set(x.j, 1 / k / Math.max(1, legs));
    if (shortOk) for (const x of ranked.slice(-k)) next.set(x.j, (next.get(x.j) ?? 0) - 1 / k / Math.max(1, legs));
    let turnover = 0;
    for (const j of new Set([...weights.keys(), ...next.keys()])) turnover += Math.abs((next.get(j) ?? 0) - (weights.get(j) ?? 0));
    out[i] -= turnover * cost;
    weights = next;
  }
  return out;
}

type Stats = { years: number[]; drop: number; trainRet: number; trainDrop: number; testRet: number; total: number; cagr: number; liquidated: boolean };

function leveraged(hourly: Float64Array, lev: number, hours: number[]): Stats {
  const n = hours.length;
  const eq = new Float64Array(n);
  let e = 1;
  let liquidated = false;
  for (let i = 0; i < n; i++) {
    if (hours[i] >= START && !liquidated) {
      e *= 1 + lev * hourly[i];
      if (e <= 0.05) { e = 0; liquidated = true; }
    }
    eq[i] = e;
  }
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
  return { years, drop: whole.drop, trainRet: tr.ret, trainDrop: tr.drop, testRet: span(idx(TRAIN_END) - 1, n - 1).ret, total: whole.ret, cagr: Math.pow(Math.max(0, 1 + whole.ret), 1 / yrs) - 1, liquidated };
}

const pct = (v: number) => (Number.isFinite(v) ? `${v >= 0 ? "+" : ""}${(v * 100).toFixed(0)}%` : "-").padStart(6);
const line = (name: string, s: Stats, s2: Stats) =>
  `  ${name.padEnd(36)}${s.years.map(pct).join("")}  drop ${pct(-s.drop)}  test ${pct(s.testRet)}  cagr ${pct(s.cagr)}  $/wk/$1k ${((1000 * s.cagr) / 52).toFixed(1).padStart(5)}  2x-cost cagr ${pct(s2.cagr)}${s.liquidated ? "  LIQUIDATED" : ""}  ${passes(s, s2) ? "PASS" : "fail"}`;
const passes = (s: Stats, s2: Stats) => s.years.filter((v) => v > 0).length >= 4 && s.drop < 0.3 && s.testRet > 0 && s2.total > 0;

async function main() {
  // END=2026-12-01 stops the test there (used as the Vol Trend reference for MODE=tune in research-smc.mts).
  const now = process.env.END ? Date.parse(process.env.END) : Math.floor(Date.now() / HOUR_MS) * HOUR_MS;
  const hours: number[] = [];
  for (let h = START - (SMA_H + 200) * HOUR_MS; h < now; h += HOUR_MS) hours.push(h);
  const data: Coin[] = [];
  const allData = new Map<string, Coin>();
  let btc: Coin | null = null;
  for (const coin of ALL) {
    const rows = await binanceCloses(`${coin}USDT`, now);
    const at = new Map<number, number>(rows);
    const last = coin === "LUNA" ? LUNA_END : rows[rows.length - 1][0];
    const close = new Float64Array(hours.length).fill(NaN);
    const live = new Uint8Array(hours.length);
    let prev = NaN;
    for (let i = 0; i < hours.length; i++) {
      const v = at.get(hours[i]);
      if (v !== undefined) prev = v;
      if (hours[i] >= rows[0][0] && hours[i] <= last && Number.isFinite(prev)) { close[i] = prev; live[i] = 1; }
    }
    const fund = new Float64Array(hours.length);
    const f = await funding(coin, now);
    if (f) for (const [t, rate] of f) { const k = Math.floor((t - hours[0]) / HOUR_MS); if (k >= 0 && k < hours.length) fund[k] += rate; }
    else for (let i = 0; i < hours.length; i++) fund[i] = 0.1 / 8760;
    const c = { close, fund, live };
    if (coin === "BTC") btc = c;
    allData.set(coin, c);
    if (COINS.includes(coin)) data.push(c);
    console.log(`  ${coin}: ${rows.length} hours${f ? "" : " (no funding data: 10%/yr assumed)"}${coin === "LUNA" ? " (cut 2022-05-13)" : ""}`);
  }
  console.log(`\nUniverse ${COINS.join(" ")}; cost ${COST * 100}% a fill; years ${YEARS.join(" ")}\n`);

  const portfolio = (shorts: boolean, cost: number) => {
    const sleeves = data.map((c) => volTrendReturns(c, shorts, cost));
    const out = new Float64Array(hours.length);
    for (let i = 0; i < hours.length; i++) {
      let sum = 0, count = 0;
      for (let j = 0; j < data.length; j++) if (data[j].live[i]) { sum += sleeves[j][i]; count++; }
      out[i] = count ? sum / count : 0;
    }
    return out;
  };
  if (process.env.MODE === "window") {
    // Informational only (2026-12-08, owner via the Lighter session: "coba ambil data 2 tahun atau 1 tahun terakhir
    // saja"). Same detector as MODE=regime: chosen on the 6 Lighter markets by the 2021-2023 training ratio, never
    // re-fitted on the short window. Reports the last 365 and 730 days only.
    const LIGHTER = ["BTC", "ETH", "SOL", "XRP", "NEAR", "ZEC"];
    const lighter = LIGHTER.map((s) => allData.get(s)!);
    const bookOf = (set: Coin[], f: (c: Coin, j: number) => Float64Array) => {
      const sleeves = set.map(f);
      const out = new Float64Array(hours.length);
      for (let i = 0; i < hours.length; i++) {
        let sum = 0, count = 0;
        for (let j = 0; j < set.length; j++) if (set[j].live[i]) { sum += sleeves[j][i]; count++; }
        out[i] = count ? sum / count : 0;
      }
      return out;
    };
    const holdBook = bookOf(data, (c) => { const r = new Float64Array(hours.length); for (let i = 1; i < hours.length; i++) if (c.live[i] && c.live[i - 1]) r[i] = c.close[i] / c.close[i - 1] - 1; return r; });
    const windowStats = (hourly: Float64Array, lev: number, from: number, entries?: Uint32Array[]) => {
      const a = hours.findIndex((h) => h >= from);
      let e = 1, peak = 1, drop = 0;
      const yearly = new Map<number, number>();
      let yStart = 1, year = new Date(hours[a]).getUTCFullYear();
      for (let i = a + 1; i < hours.length; i++) {
        const y = new Date(hours[i]).getUTCFullYear();
        if (y !== year) { yearly.set(year, e / yStart - 1); yStart = e; year = y; }
        e *= 1 + lev * hourly[i];
        peak = Math.max(peak, e);
        drop = Math.max(drop, 1 - e / peak);
      }
      yearly.set(year, e / yStart - 1);
      const days = (hours[hours.length - 1] - hours[a]) / (24 * HOUR_MS);
      let trades = 0;
      if (entries) for (const en of entries) for (let i = a + 1; i < hours.length; i++) trades += en[i];
      return { total: e - 1, perYear: Math.pow(Math.max(0, e), 365 / days) - 1, drop, yearly, trades };
    };
    const show = (name: string, w: ReturnType<typeof windowStats>, w2?: ReturnType<typeof windowStats>) =>
      `  ${name.padEnd(34)} total ${pct(w.total)}  per yr ${pct(w.perYear)}  drop ${pct(-w.drop)}  ${[...w.yearly].map(([y, v]) => `${y} ${pct(v)}`).join(" ")}  trades ${String(w.trades).padStart(4)}${w2 ? `  2x-cost per yr ${pct(w2.perYear)}` : ""}`;
    for (const target of [0.2, 0.4]) {
      // Pick the detector exactly as MODE=regime did: best 2021-2023 training ratio on the 6 Lighter markets.
      let pick: RegimeOpts | null = null, bestRatio = -Infinity;
      for (const slope of [0.005, 0.01]) for (const crashK of [null, 1.5]) for (const z of [2, 2.5]) {
        const o: RegimeOpts = { slope, crashK, z, target };
        const s = leveraged(bookOf(lighter, (c) => volRegime(c, o, COST, { n: 0 })), 2, hours);
        const trainCagr = Math.pow(Math.max(0, 1 + s.trainRet), 1 / 3.2) - 1;
        const r = s.trainDrop > 0 ? trainCagr / s.trainDrop : 0;
        if (r > bestRatio) { bestRatio = r; pick = o; }
      }
      const o = pick!;
      const vtOpts: ExitOpts = { sma: 1200, tp: null, trail: null, reentry: "reset", target };
      const vtEntries = data.map(() => new Uint32Array(hours.length));
      const rgEntries = data.map(() => new Uint32Array(hours.length));
      const vt = bookOf(data, (c, j) => volTrendX(c, vtOpts, COST, vtEntries[j]));
      const vt2 = bookOf(data, (c) => volTrendX(c, vtOpts, COST * 2));
      const rg = bookOf(data, (c, j) => volRegime(c, o, COST, { n: 0 }, rgEntries[j]));
      const rg2 = bookOf(data, (c) => volRegime(c, o, COST * 2, { n: 0 }));
      console.log(`\nVol target ${target * 100}%, portfolio 2x. Detector (from 2021-2023 on the 6 Lighter markets): slope ${o.slope * 100}% crash ${o.crashK ?? "off"} z ${o.z}`);
      for (const days of [730, 365]) {
        const from = hours[hours.length - 1] - days * 24 * HOUR_MS;
        console.log(` Last ${days} days (from ${new Date(from).toISOString().slice(0, 10)}):`);
        console.log(show("Vol Trend L+S", windowStats(vt, 2, from, vtEntries), windowStats(vt2, 2, from)));
        console.log(show("Regime switching", windowStats(rg, 2, from, rgEntries), windowStats(rg2, 2, from)));
        if (target === 0.2) {
          console.log(show("Buy and hold, equal weight 1x", windowStats(holdBook, 1, from)));
          const a = hours.findIndex((h) => h >= from);
          const per = data.map((c, j) => `${ALL.filter((x) => COINS.includes(x))[j]} ${pct(c.live[a] ? c.close[c.live.lastIndexOf(1)] / c.close[a] - 1 : NaN)}`).join("  ");
          let below = 0, count = 0;
          const smas = data.map((c) => mean(c.close, SMA_H));
          for (let i = a; i < hours.length; i++) for (let j = 0; j < data.length; j++) if (data[j].live[i] && Number.isFinite(smas[j][i])) { count++; if (data[j].close[i] < smas[j][i]) below++; }
          console.log(`    per coin: ${per}`);
          console.log(`    share of coin-hours below SMA 1200 h: ${((100 * below) / count).toFixed(0)}%`);
        }
      }
    }
    return;
  }
  if (process.env.MODE === "regime") {
    const book = (f: (c: Coin) => Float64Array) => {
      const sleeves = data.map(f);
      const out = new Float64Array(hours.length);
      for (let i = 0; i < hours.length; i++) {
        let sum = 0, count = 0;
        for (let j = 0; j < data.length; j++) if (data[j].live[i]) { sum += sleeves[j][i]; count++; }
        out[i] = count ? sum / count : 0;
      }
      return out;
    };
    const passesRule = (s: Stats, s2: Stats) => s.years.filter((v) => v > 0).length >= 4 && s.drop < 0.3 && s.testRet > 0 && s2.total > 0;
    const ratio = (s: Stats) => (s.drop > 0 ? s.cagr / s.drop : Infinity);
    for (const target of [0.2, 0.4]) {
      const vtOpts: ExitOpts = { sma: 1200, tp: null, trail: null, reentry: "reset", target };
      const vt = leveraged(book((c) => volTrendX(c, vtOpts, COST)), 2, hours);
      const vt2 = leveraged(book((c) => volTrendX(c, vtOpts, COST * 2)), 2, hours);
      console.log(`\nVol target ${target * 100}%, portfolio 2x. Vol Trend alone:`);
      console.log(`${line("Vol Trend L+S", vt, vt2)}  ratio ${ratio(vt).toFixed(2)}`);
      const rows: { name: string; s: Stats; s2: Stats; flips: number; trainRatio: number }[] = [];
      for (const slope of [0.005, 0.01]) for (const crashK of [null, 1.5]) for (const z of [2, 2.5]) {
        const o: RegimeOpts = { slope, crashK, z, target };
        const flips = { n: 0 };
        const s = leveraged(book((c) => volRegime(c, o, COST, flips)), 2, hours);
        const s2 = leveraged(book((c) => volRegime(c, o, COST * 2, { n: 0 })), 2, hours);
        // Training (2020-10-15 to 2023-12-31, about 3.2 years): yearly compound over worst drop.
        const trainCagr = Math.pow(Math.max(0, 1 + s.trainRet), 1 / 3.2) - 1;
        rows.push({ name: `slope ${slope * 100}% crash ${crashK ?? "off"} z ${z}`, s, s2, flips: flips.n, trainRatio: s.trainDrop > 0 ? trainCagr / s.trainDrop : 0 });
      }
      rows.sort((a, b) => b.trainRatio - a.trainRatio);
      for (const r of rows) console.log(`${line(r.name, r.s, r.s2)}  ratio ${ratio(r.s).toFixed(2)}  train ratio ${r.trainRatio.toFixed(2)}  flips ${(r.flips / data.length / 6).toFixed(0)}/coin/yr`);
      const pick = rows[0];
      const ok = passesRule(pick.s, pick.s2) && ratio(pick.s) > ratio(vt);
      console.log(`  CHOSEN (best training ratio): ${pick.name} -> ${ok ? "passes and beats Vol Trend per point of drop; check both halves" : "NO-GO (fails the rule or does not beat Vol Trend per point of drop)"}`);
    }
    return;
  }
  if (process.env.MODE === "equaldrop") {
    const DROP = 0.2;
    const LIGHTER = ["BTC", "ETH", "SOL", "XRP", "NEAR", "ZEC"].map((name) => allData.get(name)!);
    const first = hours.findIndex((h) => h >= START);
    const end = hours.length;
    const book = (set: Coin[], o: ExitOpts, cost: number, logs?: SleeveLog[]) => {
      const sleeves = set.map((c, j) => volTrendX(c, o, cost, undefined, logs?.[j]));
      const out = new Float64Array(end);
      for (let i = 0; i < end; i++) {
        let sum = 0, count = 0;
        for (let j = 0; j < set.length; j++) if (set[j].live[i]) { sum += sleeves[j][i]; count++; }
        out[i] = count ? sum / count : 0;
      }
      // Self-check: the logged trades must add up to the sleeve's own return.
      logs?.forEach((l, j) => {
        const gap = Math.abs(l.closes.reduce((a, t) => a + t.pnl, 0) + l.openPnl - sleeves[j].reduce((a, v) => a + v, 0));
        if (gap > 1e-6) throw new Error(`trade log does not match the sleeve return (${gap})`);
      });
      return out;
    };
    const dropOf = (hourly: Float64Array) => {
      let e = 1, peak = 1, worst = 0;
      for (let i = first; i < end; i++) { e *= 1 + 2 * hourly[i]; if (e > peak) peak = e; else if (1 - e / peak > worst) worst = 1 - e / peak; }
      return worst;
    };
    type V = { name: string; o: Omit<ExitOpts, "target"> };
    const variants: V[] = [];
    for (const sma of [1200, 600, 400]) {
      variants.push({ name: `${sma}h, no exit`, o: { sma, tp: null, trail: null, reentry: "reset" } });
      variants.push({ name: `${sma}h, TP +25% half`, o: { sma, tp: { level: 0.25, share: 0.5 }, trail: null, reentry: "reset" } });
      variants.push({ name: `${sma}h, trail 20%`, o: { sma, tp: null, trail: 0.2, reentry: "reset" } });
    }
    const targetFor = (set: Coin[], v: V) => {
      const at = (target: number) => dropOf(book(set, { ...v.o, target }, COST));
      let ok = 0.05;
      for (let k = 11; k <= 200; k++) {
        if (at(k / 200) <= DROP) { ok = k / 200; continue; }
        let lo = ok, hi = k / 200;
        while (hi - lo > 0.0001) { const mid = (lo + hi) / 2; if (at(mid) <= DROP) lo = mid; else hi = mid; }
        return lo;
      }
      return ok;
    };
    // Daily portfolio returns, for the Sharpe and the bootstrap.
    const daily = (hourly: Float64Array) => {
      const days: number[] = [];
      for (let i = first; i + 24 <= end; i += 24) { let e = 1; for (let k = i; k < i + 24; k++) e *= 1 + 2 * hourly[k]; days.push(e - 1); }
      return days;
    };
    const perDrop = (days: number[], order: Int32Array) => {
      let e = 1, peak = 1, worst = 0;
      for (const d of order) { e *= 1 + days[d]; peak = Math.max(peak, e); worst = Math.max(worst, 1 - e / peak); }
      return (Math.pow(e, 365 / order.length) - 1) / worst;
    };
    const winShare = (a: number[], b: number[]) => {
      let seed = 20261224;
      const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
      let wins = 0;
      const order = new Int32Array(a.length);
      for (let draw = 0; draw < 1000; draw++) {
        for (let k = 0; k < order.length; ) { const from = Math.floor(random() * a.length); for (let j = 0; j < 30 && k < order.length; j++) order[k++] = (from + j) % a.length; }
        if (perDrop(a, order) > perDrop(b, order)) wins++;
      }
      return wins / 1000;
    };
    const windowOf = (hourly: Float64Array, logs: SleeveLog[], from: number) => {
      let e = 1, peak = 1, drop = 0;
      const weeks = new Map<number, number>();
      for (let i = from; i < end; i++) {
        e *= 1 + 2 * hourly[i]; peak = Math.max(peak, e); drop = Math.max(drop, 1 - e / peak);
        const week = Math.floor((hours[i] - Date.UTC(2020, 0, 6)) / (168 * HOUR_MS)); // 2020-01-06 is a Monday
        weeks.set(week, (weeks.get(week) ?? 1) * (1 + 2 * hourly[i]));
      }
      const span = (end - from) / 168;
      const closes = logs.flatMap((l) => l.closes.filter((t) => t.at >= from));
      const held = closes.map((t) => t.held).sort((a, b) => a - b);
      const count = (pick: (l: SleeveLog) => number[]) => logs.reduce((a, l) => a + pick(l).filter((i) => i >= from).length, 0) / span;
      return {
        yearly: Math.pow(e, 8760 / (end - from)) - 1, drop, closes: closes.length / span, partials: count((l) => l.partials), resizes: count((l) => l.resizes),
        won: closes.filter((t) => t.pnl > 0).length / closes.length, green: [...weeks.values()].filter((v) => v > 1).length / weeks.size, heldDays: held[Math.floor(held.length / 2)] / 24,
      };
    };
    const activity = (w: ReturnType<typeof windowOf>) => `closes/wk ${w.closes.toFixed(2)} + ${w.partials.toFixed(2)} partial (resizes ${w.resizes.toFixed(1)})  won ${pct(w.won)}  green weeks ${pct(w.green)}  median hold ${w.heldDays.toFixed(1)} d`;
    const isLighter = COINS.join() === "BTC,ETH,SOL,XRP,NEAR,ZEC";
    console.log("Vol targets frozen on the 6 Lighter markets at a 20% worst drop:");
    let base: { days: number[]; s: Stats; s2: Stats } | null = null;
    for (const v of variants) {
      const target = targetFor(LIGHTER, v);
      const logs = data.map(() => newLog());
      const out = book(data, { ...v.o, target }, COST, logs);
      const s = leveraged(out, 2, hours);
      const s2 = leveraged(book(data, { ...v.o, target }, COST * 2), 2, hours);
      const days = daily(out);
      base ??= { days, s, s2 };
      const avg = days.reduce((a, d) => a + d, 0) / days.length;
      const sharpe = (avg / Math.sqrt(days.reduce((a, d) => a + (d - avg) ** 2, 0) / days.length)) * Math.sqrt(365);
      const cap = logs.reduce((a, l) => a + l.capHours, 0) / logs.reduce((a, l) => a + l.inHours, 0);
      const four = s.years.filter((y) => y > 0).length >= 4;
      const checks = isLighter
        ? { "1.10x base": s.cagr >= 1.1 * base.s.cagr, "2x costs above base": s2.cagr > base.s2.cagr, "4 of 6 years": four, "2024+": s.testRet > 0 }
        : { "drop < 30%": s.drop < 0.3, "2x costs positive": s2.total > 0, "return/drop above base": s.cagr / s.drop > base.s.cagr / base.s.drop };
      console.log(`\n${v.name}: vol target ${(target * 100).toFixed(1)}%, at cap ${pct(cap)} of hours`);
      console.log(`  years ${s.years.map(pct).join("")}  yearly ${(s.cagr * 100).toFixed(1)}%  drop ${(s.drop * 100).toFixed(1)}%  per point ${(s.cagr / s.drop).toFixed(2)}  2024+ ${pct(s.testRet)}  2x costs ${(s2.cagr * 100).toFixed(1)}%  Sharpe ${sharpe.toFixed(2)}  beats base in ${pct(winShare(days, base.days))} of draws`);
      console.log(`  ${activity(windowOf(out, logs, first))}`);
      for (const years of [2, 1]) { const w = windowOf(out, logs, end - years * 8760); console.log(`  last ${years} y: yearly ${(w.yearly * 100).toFixed(1)}%  drop ${(w.drop * 100).toFixed(1)}%  ${activity(w)}`); }
      console.log(`  checks: ${Object.entries(checks).map(([k, ok]) => `${k} ${ok ? "yes" : "NO"}`).join(", ")}`);
    }
    return;
  }
  if (process.env.MODE === "exits") {
    const book = (o: ExitOpts, cost: number) => {
      const sleeves = data.map((c) => volTrendX(c, o, cost));
      const out = new Float64Array(hours.length);
      for (let i = 0; i < hours.length; i++) {
        let sum = 0, count = 0;
        for (let j = 0; j < data.length; j++) if (data[j].live[i]) { sum += sleeves[j][i]; count++; }
        out[i] = count ? sum / count : 0;
      }
      return out;
    };
    const variants: { name: string; o: Omit<ExitOpts, "target"> }[] = [];
    for (const sma of [1200, 600, 400]) variants.push({ name: `trend ${sma}h`, o: { sma, tp: null, trail: null, reentry: "reset" } });
    for (const reentry of ["reset", "dip"] as const) {
      for (const level of [0.15, 0.25, 0.4]) for (const share of [1, 0.5]) variants.push({ name: `TP +${level * 100}% ${share === 1 ? "all" : "half"} ${reentry}`, o: { sma: 1200, tp: { level, share }, trail: null, reentry } });
      for (const trail of [0.08, 0.12, 0.2]) variants.push({ name: `trail ${trail * 100}% ${reentry}`, o: { sma: 1200, tp: null, trail, reentry } });
    }
    const passes = (s: Stats, s2: Stats) => s.years.filter((v) => v > 0).length >= 4 && s.drop < 0.3 && s.testRet > 0 && s2.total > 0;
    for (const target of [0.2, 0.4]) {
      console.log(`\nVol target ${target * 100}%, portfolio 2x:`);
      let base: Stats | null = null;
      for (const v of variants) {
        const o = { ...v.o, target };
        const s = leveraged(book(o, COST), 2, hours);
        const s2 = leveraged(book(o, COST * 2), 2, hours);
        base ??= s;
        const ok = passes(s, s2);
        const better = v.name !== "trend 1200h" && ok && ((s.cagr > base.cagr && s.drop <= base.drop) || (s.drop <= base.drop - 0.03 && s.cagr >= 0.9 * base.cagr));
        console.log(`${line(v.name, s, s2)}${v.name === "trend 1200h" ? "  (base)" : better ? "  BETTER" : ""}`);
      }
    }
    return;
  }
  console.log("P1 Vol Trend portfolio (judged directly):");
  for (const shorts of [false, true]) {
    const base = portfolio(shorts, COST);
    const dbl = portfolio(shorts, COST * 2);
    for (const lev of [1, 2, 3]) console.log(line(`${shorts ? "L+S" : "long"} ${lev}x`, leveraged(base, lev, hours), leveraged(dbl, lev, hours)));
  }

  console.log("\nP2 cross-sectional momentum (train, train drop, test; train-OK):");
  const rows: { name: string; s: Stats; s2: Stats; ok: boolean }[] = [];
  for (const lb of [7, 28]) for (const k of [3, 5]) for (const gate of [false, true]) for (const shorts of [false, true]) {
    const base = crossSectional(data, btc!, lb, k, gate, shorts, hours, COST);
    const dbl = crossSectional(data, btc!, lb, k, gate, shorts, hours, COST * 2);
    for (const lev of [1, 2, 3]) {
      const s = leveraged(base, lev, hours);
      const s2 = leveraged(dbl, lev, hours);
      const ok = s.years.slice(0, 3).filter((v) => v > 0).length >= 2 && s.trainDrop < 0.3;
      const name = `lb${lb}d top${k} ${gate ? "gate" : "nogate"} ${shorts ? "L+S" : "long"} ${lev}x`;
      rows.push({ name, s, s2, ok });
      console.log(`  ${name.padEnd(36)} train ${pct(s.trainRet)} trainDrop ${pct(-s.trainDrop)} test ${pct(s.testRet)} worst ${pct(-s.drop)} ${ok ? "train-OK" : ""}${s.liquidated ? " LIQUIDATED" : ""}`);
    }
  }
  const locked = rows.filter((r) => r.ok).sort((a, b) => b.s.trainRet - a.s.trainRet).slice(0, 3);
  console.log(`\nP2 locked: ${locked.length ? "" : "none"}`);
  for (const r of locked) console.log(line(r.name, r.s, r.s2));
}

main().catch((cause) => {
  console.error(cause instanceof Error ? cause.message : cause);
  process.exit(1);
});
