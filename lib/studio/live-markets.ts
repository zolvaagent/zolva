/**
 * Which picked markets a real money agent can trade. Live orders go through Uniswap v3 pools only (lib/live/executor.ts),
 * so a market on a v4 pool, such as META or SPY, stays paper only. Pure, so it is unit tested.
 */

/** The picks split in two, in their own order: what real money can buy, and what it leaves out. */
export function splitLiveMarkets(picked: readonly string[], liveSymbols: ReadonlySet<string>): { traded: string[]; leftOut: string[] } {
  return { traded: picked.filter((symbol) => liveSymbols.has(symbol)), leftOut: picked.filter((symbol) => !liveSymbols.has(symbol)) };
}

const names = (symbols: readonly string[]) => (symbols.length < 2 ? symbols.join("") : `${symbols.slice(0, -1).join(", ")} and ${symbols.at(-1)}`);

/** What the Studio says about the markets real money leaves out, or null when it takes them all. */
export function leftOutNote({ traded, leftOut }: { traded: readonly string[]; leftOut: readonly string[] }): string | null {
  if (!leftOut.length) return null;
  const reason = `${names(leftOut)} can't be bought with real money yet`;
  return traded.length ? `${reason}, so this agent trades ${names(traded)}.` : `${reason}. Pick another market.`;
}
