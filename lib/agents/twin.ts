/**
 * Paper and live twin: the same rule run on paper and with real money. The proof page compares the two over the
 * hours both recorded since the live twin went live, so the gap between paper and real fills is visible.
 *
 * Pure; lib/data/twin.ts loads the runs. Imports stay relative (scripts import lib/agents).
 */
import { worstDropPct } from "./proof.ts";

export type TwinRun = { ts: number; equity: number };

export type TwinSide = { returnPct: number; worstDropPct: number };

export type TwinComparison = {
  /** First and last hour both twins recorded (unix seconds). */
  from: number;
  to: number;
  hours: number;
  paper: TwinSide;
  live: TwinSide;
  /** Live return minus paper return, in percentage points. */
  gapPts: number;
};

function side(equity: readonly number[]): TwinSide {
  const first = equity[0];
  const last = equity[equity.length - 1];
  return { returnPct: first > 0 ? (last / first - 1) * 100 : 0, worstDropPct: worstDropPct(equity) };
}

/**
 * Compares the twins on the hours both recorded from `since` on (an hour one of them missed is left out of
 * both, so neither gets a head start). Null with fewer than 2 shared hours.
 */
export function compareTwins(paper: readonly TwinRun[], live: readonly TwinRun[], since: number): TwinComparison | null {
  const liveByTs = new Map(live.filter((run) => run.ts >= since).map((run) => [run.ts, run.equity]));
  const shared = paper.filter((run) => run.ts >= since && liveByTs.has(run.ts)).sort((a, b) => a.ts - b.ts);
  if (shared.length < 2) return null;
  const paperSide = side(shared.map((run) => run.equity));
  const liveSide = side(shared.map((run) => liveByTs.get(run.ts) as number));
  return {
    from: shared[0].ts,
    to: shared[shared.length - 1].ts,
    hours: shared.length,
    paper: paperSide,
    live: liveSide,
    gapPts: liveSide.returnPct - paperSide.returnPct,
  };
}
