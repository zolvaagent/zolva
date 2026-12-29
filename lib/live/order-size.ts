/**
 * How much a live order moves (lib/live/runner.ts). Pure, so it is unit tested.
 *
 * - A full exit (signal, stop loss, take profit, max hold, manual) sells everything the agent holds.
 * - A daily resize (volatility sizing) sells only the part the engine asked for.
 * Either way never more than the wallet holds; the caller caps it at the on-chain balance.
 */

/** Live orders under this many dollars are skipped (gas and slippage would be a large share), except full exits. */
export const MIN_LIVE_ORDER_USD = 5;

/** Tokens to sell: the fill's own quantity for a resize, the whole holding otherwise. */
export function liveSellQuantity(fill: { quantity: number; reason: string }, held: number | null): number {
  if (fill.reason === "resize") return held === null ? fill.quantity : Math.min(fill.quantity, held);
  return held ?? fill.quantity;
}

/**
 * Why a live order is too small to send, or null. A full exit always goes out, however small, so a
 * stop loss or an exit rule is never held back.
 */
export function tooSmallReason(order: { side: "buy" | "sell"; reason: string; usd: number }): string | null {
  const fullExit = order.side === "sell" && order.reason !== "resize";
  // Compared in cents, so a $5 buy that computes to 4.9999999 still goes out.
  if (fullExit || Math.round(order.usd * 100) >= MIN_LIVE_ORDER_USD * 100) return null;
  return `order of $${order.usd.toFixed(2)} is under the $${MIN_LIVE_ORDER_USD} live minimum`;
}

/** The most equal DCA buys a real money amount covers at the live minimum, each split over all its markets. */
export function liveDcaBuys(capitalUsd: number, markets: number): number {
  return Math.floor(Math.round(capitalUsd * 100) / (Math.max(1, markets) * MIN_LIVE_ORDER_USD * 100));
}

/** Smallest "max per token" the Studio offers a real money agent: 20% above the minimum, so a small loss does not stop its buys. */
export function liveMinPositionPct(capitalUsd: number): number {
  return Math.min(100, Math.max(10, Math.ceil((MIN_LIVE_ORDER_USD * 1.2 * 100) / capitalUsd)));
}

/** Why a new real money agent could never buy, or null. The runner skips any buy under MIN_LIVE_ORDER_USD. */
export function liveBuyProblem(agent: { capitalUsd: number; markets: number; maxPositionPct: number; buys: number | null }): string | null {
  if (agent.buys === null) {
    if (agent.capitalUsd * agent.maxPositionPct >= MIN_LIVE_ORDER_USD * 100) return null;
    return `Real money buys are at least $${MIN_LIVE_ORDER_USD}. With $${agent.capitalUsd}, raise the max per token to ${Math.ceil((MIN_LIVE_ORDER_USD * 100) / agent.capitalUsd)}% or more.`;
  }
  if (agent.buys <= liveDcaBuys(agent.capitalUsd, agent.markets)) return null;
  return `Each real money buy is at least $${MIN_LIVE_ORDER_USD} per market. ${agent.buys} buys over ${agent.markets} market${agent.markets === 1 ? "" : "s"} need $${agent.buys * agent.markets * MIN_LIVE_ORDER_USD}.`;
}

/**
 * Base units from an exact decimal string (a numeric column read as text, such as "12.345678").
 * Digits past `decimals` are cut, never rounded up, so the result never exceeds the recorded amount.
 * numeric is always read as text: PostgREST returns it as a JSON number, which loses precision past
 * about 16 digits and can come back in exponent form ("1e-7"), which parseUnits rejects.
 */
export function unitsFromDecimal(text: string, decimals: number): bigint {
  const match = /^(\d+)(?:\.(\d*))?$/.exec(text.trim());
  if (!match) throw new Error(`not a plain decimal amount: ${text}`);
  const fraction = (match[2] ?? "").slice(0, decimals).padEnd(decimals, "0");
  return BigInt(match[1]) * 10n ** BigInt(decimals) + BigInt(fraction || "0");
}
