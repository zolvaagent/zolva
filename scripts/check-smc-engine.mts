/**
 * Development check (read-only, no database): runs the real engine (lib/engine `simulate`, the same code as the
 * hourly tick) with the Lab structure setup (AgentParams.structure, lib/engine/structure.ts) on Research's
 * Binance history, to compare with scripts/research-smc.mts (docs/perps-research.md, "ICT/SMC sweep + CHoCH"):
 * the chosen variant (3 bar swings, 2R, with the 1,200 hour trend), portfolio 2x, vol target 20% and 40%.
 *
 *   [LIST=BTC,ETH,SOL,XRP,NEAR,ZEC] [TARGETS=20,40] [COST_SCALE=1] [CONVERGENCE=500 [CONVERGENCE_ONLY=1]] node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/check-smc-engine.mts
 *
 * Reads Research's cached hourly OHLC (BINANCE_CACHE, <COIN>USDT-1h-ohlc.json) and funding (FUNDING_CACHE) from
 * the OS temp folder; run scripts/research-smc.mts first if they are missing. Differences to expect: the engine's
 * setups do not depend on its positions (see structure.ts), it resizes each sleeve once a day (Research rebalances
 * every hour), margins each sleeve on its own, and pays costs on every resize.
 *
 * CONVERGENCE=n: also replays n random hours per coin from the start of the data (the research's whole-history
 * replay) and counts the hours where the agent's 400 hour replay gives a different trade, exit or held trade.
 */
import { existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { maxDrawdown, realisedVolatility, simulate, type AgentParams } from "../lib/engine/engine.ts";
import { checkRuleGroup } from "../lib/engine/rules.ts";
import { replayStructure, type MayTrade, type StructureSetup } from "../lib/engine/structure.ts";
import type { Rules } from "../lib/engine/rules.ts";

const HOUR_MS = 3_600_000;
const COINS = (process.env.LIST ?? "BTC,ETH,SOL,XRP,NEAR,ZEC").split(",");
const START = Date.UTC(2020, 9, 15);
const WARMUP_HOURS = 1400;
const CACHE = process.env.BINANCE_CACHE ?? join(tmpdir(), "zolva-binance-cache");
const FUNDING_CACHE = process.env.FUNDING_CACHE ?? join(tmpdir(), "zolva-binance-funding");
const COST_SCALE = Number(process.env.COST_SCALE ?? 1);
const TARGETS = (process.env.TARGETS ?? "20,40").split(",").map(Number);

/** The pre-registered trend filter: longs only above the 1,200 hour average, shorts only below it. */
export const SMC_TREND_RULES: Rules = {
  entry: { join: "all", conditions: [{ left: { kind: "price" }, op: "above", right: { kind: "sma", hours: 1200 } }] },
  exit: { join: "any", conditions: [] },
  shortEntry: { join: "all", conditions: [{ left: { kind: "price" }, op: "below", right: { kind: "sma", hours: 1200 } }] },
  shortExit: { join: "any", conditions: [] },
  takeProfitPct: null,
  maxHoldHours: 240,
};

function cached<T>(file: string): T {
  if (!existsSync(file)) throw new Error(`Missing ${file}: run scripts/research-smc.mts first`);
  return JSON.parse(readFileSync(file, "utf8")) as T;
}

function main() {
  const bars: Record<string, Map<number, number[]>> = {};
  let last = START;
  for (const coin of COINS) {
    const rows = cached<number[][]>(join(CACHE, `${coin}USDT-1h-ohlc.json`));
    bars[coin] = new Map(rows.map((row) => [row[0], row]));
    last = Math.max(last, rows[rows.length - 1][0]);
  }
  const hours: number[] = [];
  for (let hour = START - WARMUP_HOURS * HOUR_MS; hour <= last; hour += HOUR_MS) hours.push(hour);
  const fromIndex = WARMUP_HOURS;

  const series: Record<string, (number | null)[]> = {};
  const ranges: Record<string, { high: (number | null)[]; low: (number | null)[] }> = {};
  const funding: Record<string, number[]> = {};
  for (const coin of COINS) {
    // A missing hour is a flat bar at the last close, as in the research script.
    let previous: number[] | null = null;
    const rows = hours.map((hour) => {
      const row = bars[coin].get(hour);
      if (row) previous = row;
      return row ?? (previous ? [hour, previous[4], previous[4], previous[4], previous[4]] : null);
    });
    series[coin] = rows.map((row) => row?.[4] ?? null);
    ranges[coin] = { high: rows.map((row) => row?.[2] ?? null), low: rows.map((row) => row?.[3] ?? null) };
    const byHour = new Map<number, number>();
    const fundingFile = join(FUNDING_CACHE, `${coin}USDT-funding.json`);
    for (const [time, rate] of existsSync(fundingFile) ? cached<[number, number][]>(fundingFile) : []) {
      const hour = Math.floor(time / HOUR_MS) * HOUR_MS;
      byHour.set(hour, (byHour.get(hour) ?? 0) + rate);
    }
    funding[coin] = hours.map((hour) => byHour.get(hour) ?? 0);
  }
  const times = hours.map((hour) => hour / 1000);

  if (process.env.CONVERGENCE) {
    const samples = Number(process.env.CONVERGENCE);
    const setup: StructureSetup = { kind: "sweepChoch", swingBars: 3, setupHours: 48, takeProfitR: 2 };
    let state = 12345;
    const random = () => ((state = (state * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32);
    for (const coin of COINS) {
      const closes = series[coin];
      const bars = { high: ranges[coin].high, low: ranges[coin].low, close: closes };
      // Computed once per hour (the whole-history replays read every hour many times).
      const readyAt: boolean[] = [];
      const longAt: boolean[] = [];
      const shortAt: boolean[] = [];
      for (let t = 0; t < closes.length; t++) {
        if (t < 1201) {
          readyAt.push(false);
          longAt.push(false);
          shortAt.push(false);
          continue;
        }
        const window = closes.slice(t - 1201, t + 1);
        readyAt.push(!window.some((value) => value == null) && realisedVolatility(window as number[], 720) > 0);
        longAt.push(readyAt[t] && checkRuleGroup(SMC_TREND_RULES.entry, window as number[]).met);
        shortAt.push(readyAt[t] && checkRuleGroup(SMC_TREND_RULES.shortEntry!, window as number[]).met);
      }
      const may: MayTrade = { ready: (t) => readyAt[t] ?? false, allows: (t, side) => (side === "long" ? longAt[t] : shortAt[t]) ?? false };
      const key = (r: ReturnType<typeof replayStructure>) => JSON.stringify([r.openBefore?.opened ?? null, r.openBefore?.side ?? null, r.exit, r.entry?.side ?? null, r.entry?.stop ?? null]);
      let differ = 0;
      let busy = 0;
      for (let n = 0; n < samples; n++) {
        const t = 1601 + Math.floor(random() * (closes.length - 1602));
        const windowed = replayStructure(bars, setup, t, may, 240);
        const full = replayStructure(bars, setup, t, may, 240, 0);
        if (full.openBefore || full.entry || full.exit) busy += 1;
        if (key(windowed) !== key(full)) differ += 1;
      }
      console.log(`Convergence ${coin}: ${differ} of ${samples} sampled hours differ from the whole-history replay (${busy} of them in or entering a trade)`);
    }
  }

  if (process.env.CONVERGENCE_ONLY) return;
  console.log(`Engine, structure setup (3 bar swings, 2R, 1200h trend), ${COINS.join(" ")}, ${new Date(START).toISOString().slice(0, 10)} to ${new Date(last).toISOString().slice(0, 10)}, cost x${COST_SCALE}, portfolio 2x`);
  for (const target of TARGETS) {
    const params: AgentParams = {
      strategy: "custom",
      rules: SMC_TREND_RULES,
      maxPositionPct: 100,
      stopLossPct: 15,
      venue: "perps",
      sizing: { kind: "volTarget", targetPct: target, hours: 720 },
      portfolio: { leverage: 2 },
      structure: { kind: "sweepChoch", swingBars: 3, setupHours: 48, takeProfitR: 2 },
    };
    const result = simulate({ series, params, capital: 10_000, fromIndex, times, funding, ranges, costScale: COST_SCALE });
    const equity = result.runs.map((run) => run.equity);
    const span = (fromMs: number) => {
      const runs = result.runs.filter((run) => hours[run.index] >= fromMs);
      const startIndex = result.runs.indexOf(runs[0]);
      const before = startIndex > 0 ? result.runs[startIndex - 1].equity : 10_000;
      const values = runs.map((run) => run.equity);
      const total = values[values.length - 1] / before - 1;
      const years = (hours[hours.length - 1] - fromMs) / (365 * 24 * HOUR_MS);
      return { total, yearly: Math.pow(1 + total, 1 / years) - 1, drop: maxDrawdown([before, ...values]) };
    };
    const whole = span(START);
    const byYear: string[] = [];
    for (const year of [2021, 2022, 2023, 2024, 2025, 2026]) {
      const inYear = result.runs.filter((run) => new Date(hours[run.index]).getUTCFullYear() === year);
      if (!inYear.length) continue;
      const startIndex = result.runs.indexOf(inYear[0]);
      const from = startIndex > 0 ? result.runs[startIndex - 1].equity : 10_000;
      byYear.push(`${year} ${((inYear[inYear.length - 1].equity / from - 1) * 100).toFixed(0)}%`);
    }
    const entries = result.fills.filter((fill) => fill.reason === "signal" && (fill.side === "buy" || fill.side === "short"));
    const exits = result.fills.filter((fill) => fill.reason !== "resize" && fill.reason !== "signal");
    const count = (reason: string) => exits.filter((fill) => fill.reason === reason).length;
    console.log(`\nVol ${target}%: yearly ${(whole.yearly * 100).toFixed(1)}%, worst drop ${(whole.drop * 100).toFixed(1)}%, win rate ${result.winRatePct?.toFixed(0)}%`);
    console.log(`  ${byYear.join(" | ")}`);
    console.log(`  entries ${entries.length} (long ${entries.filter((fill) => fill.side === "buy").length}, short ${entries.filter((fill) => fill.side === "short").length}); exits: stop ${count("stop_loss")}, take profit ${count("take_profit")}, max hold ${count("max_hold")}; min cash ${Math.min(...result.runs.map((run) => run.cash)).toFixed(2)}`);
    for (const days of [730, 365]) {
      const window = span(hours[hours.length - 1] - days * 24 * HOUR_MS);
      console.log(`  last ${days} d: total ${(window.total * 100).toFixed(0)}%, per year ${(window.yearly * 100).toFixed(0)}%, drop ${(window.drop * 100).toFixed(0)}%`);
    }
    void equity;
  }
}

main();
