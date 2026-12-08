/**
 * Lighter RH (perps on Robinhood Chain): the pure part of the real money executor. No network and no
 * signing here, so it is fully testable; workers/lighter/ does the I/O with these functions.
 *
 * Facts read from Lighter's API and the official signer source (lighter-go v1.0.12), 2026-11-15:
 * - Orders are integers: base = size x 10^size_decimals, price = price x 10^price_decimals (uint32).
 * - A market order is type 1 with time in force 0 (immediate or cancel); its price is the worst price
 *   we accept, so it doubles as the slippage limit.
 * - Every market has a minimum order: min_base_amount and min_quote_amount ($10 on RH today).
 * - tx_type: CreateOrder 14, UpdateLeverage 20. 1x leverage is initial margin fraction 10000;
 *   margin mode 1 is isolated.
 * - Positions come from GET /api/v1/account (public): `position` is unsigned, `sign` is 1 long, -1 short.
 */

export const LIGHTER_TX = { createOrder: 14, updateLeverage: 20 } as const;
export const ORDER_TYPE_MARKET = 1;
export const TIME_IN_FORCE_IOC = 0;
export const MARGIN_MODE_ISOLATED = 1;
/** Initial margin fraction for a leverage: 10000 / leverage (1x = 10000). */
export const marginFractionFor = (leverage: number) => Math.round(10000 / leverage);

export type LighterMarket = {
  marketId: number;
  symbol: string;
  status: string;
  sizeDecimals: number;
  priceDecimals: number;
  minBase: number;
  minQuote: number;
  /** Last trade price, the reference for sizing and the slippage limit. */
  lastPrice: number;
};

/** One market from GET /api/v1/orderBookDetails?market_id=…; null when the body is not a usable perp. */
export function parseMarket(body: unknown): LighterMarket | null {
  const raw = (body as { order_book_details?: Record<string, unknown>[] })?.order_book_details?.[0];
  if (!raw) return null;
  const market: LighterMarket = {
    marketId: Number(raw.market_id),
    symbol: String(raw.symbol),
    status: String(raw.status),
    sizeDecimals: Number(raw.size_decimals),
    priceDecimals: Number(raw.price_decimals),
    minBase: Number(raw.min_base_amount),
    minQuote: Number(raw.min_quote_amount),
    lastPrice: Number(raw.last_trade_price),
  };
  const numbers = [market.marketId, market.sizeDecimals, market.priceDecimals, market.minBase, market.minQuote, market.lastPrice];
  return numbers.every(Number.isFinite) && market.lastPrice > 0 ? market : null;
}

export type LighterPosition = {
  marketId: number;
  symbol: string;
  /** Signed size in base units: positive long, negative short. */
  size: number;
  avgEntryPrice: number;
  unrealizedPnl: number;
  /** 0 cross, 1 isolated. */
  marginMode: number;
};

export type LighterAccount = {
  index: number;
  collateral: number;
  available: number;
  /** Lighter's own account value: collateral plus unrealized P&L. The agent's equity. */
  totalValue: number;
  positions: LighterPosition[];
};

/** The account from GET /api/v1/account?by=index&value=…, with open positions only. */
export function parseAccount(body: unknown): LighterAccount | null {
  const raw = (body as { accounts?: Record<string, unknown>[] })?.accounts?.[0];
  if (!raw) return null;
  const positions = ((raw.positions as Record<string, unknown>[] | undefined) ?? [])
    .map((p) => ({
      marketId: Number(p.market_id),
      symbol: String(p.symbol),
      size: Number(p.position) * (Number(p.sign) < 0 ? -1 : 1),
      avgEntryPrice: Number(p.avg_entry_price),
      unrealizedPnl: Number(p.unrealized_pnl),
      marginMode: Number(p.margin_mode),
    }))
    .filter((p) => Number.isFinite(p.size) && p.size !== 0);
  const collateral = Number(raw.collateral);
  const reported = Number(raw.total_asset_value);
  const totalValue = Number.isFinite(reported) ? reported : collateral + positions.reduce((sum, p) => sum + p.unrealizedPnl, 0);
  return { index: Number(raw.index ?? raw.account_index), collateral, available: Number(raw.available_balance), totalValue, positions };
}

export type OrderRequest = {
  marketId: number;
  side: "buy" | "sell";
  /** Size in dollars (converted at the reference price) or in base units; base wins when both are set. */
  usd?: number;
  base?: number;
  /** Only shrink or close a position, never open or flip one (exits, covers and downsizing resizes). */
  reduceOnly: boolean;
  /** Worst price allowed, in basis points from the reference price. */
  maxSlippageBps: number;
};

export type OrderPlan =
  | { ok: true; baseAmount: number; price: number; base: number; worstPrice: number; notionalUsd: number }
  | { ok: false; reason: string };

/**
 * The integers to sign for a market order. Sizes round down (never more than asked), the worst price
 * rounds away from the market (buy up, sell down) so it never tightens the limit.
 */
export function planOrder(request: OrderRequest, market: LighterMarket, referencePrice = market.lastPrice): OrderPlan {
  if (market.status !== "active") return { ok: false, reason: `${market.symbol} is ${market.status} on Lighter` };
  if (!(referencePrice > 0)) return { ok: false, reason: "no reference price" };
  if (!(request.maxSlippageBps > 0 && request.maxSlippageBps <= 500)) return { ok: false, reason: "slippage limit must be between 0 and 5%" };
  const wanted = request.base ?? (request.usd !== undefined ? request.usd / referencePrice : NaN);
  if (!(wanted > 0)) return { ok: false, reason: "order size must be above zero" };

  const sizeScale = 10 ** market.sizeDecimals;
  const baseAmount = Math.floor(wanted * sizeScale + 1e-9);
  const base = baseAmount / sizeScale;
  const notionalUsd = base * referencePrice;
  if (base < market.minBase || notionalUsd < market.minQuote) {
    return { ok: false, reason: `below Lighter's minimum order (${market.minBase} ${market.symbol} and $${market.minQuote})` };
  }

  const priceScale = 10 ** market.priceDecimals;
  const slip = request.maxSlippageBps / 10000;
  const worstPrice = request.side === "buy" ? referencePrice * (1 + slip) : referencePrice * (1 - slip);
  const price = request.side === "buy" ? Math.ceil(worstPrice * priceScale - 1e-9) : Math.floor(worstPrice * priceScale + 1e-9);
  if (price <= 0 || price > 0xffffffff) return { ok: false, reason: "price does not fit Lighter's price field" };
  return { ok: true, baseAmount, price, base, worstPrice: price / priceScale, notionalUsd };
}

export type FillCheck = { status: "filled" | "partial" | "none"; filledBase: number };

/**
 * Compares the position before and after an order. Lighter's sendTx only says the tx was accepted;
 * the account is the truth. A buy should raise the signed size, a sell should lower it.
 */
export function checkFill(before: number, after: number, side: "buy" | "sell", plannedBase: number, sizeDecimals: number): FillCheck {
  const moved = side === "buy" ? after - before : before - after;
  const tolerance = 0.5 / 10 ** sizeDecimals;
  if (moved <= tolerance) return { status: "none", filledBase: 0 };
  return { status: moved >= plannedBase - tolerance ? "filled" : "partial", filledBase: moved };
}

export type SentOrder = { token: string; side: "buy" | "sell"; plannedBase: number };

/**
 * Settles orders that were sent without waiting for their fill (the hourly runner sends every order
 * first, then reads the account once). Each market's size change between the two reads is handed to
 * that market's orders in the order they were sent, each taking at most its planned size, so one
 * read settles several orders and never credits more than Lighter moved.
 * Returns one result per order, in the same order as `orders`.
 */
export function attributeFills(orders: SentOrder[], sizeBefore: Map<string, number>, sizeAfter: Map<string, number>): FillCheck[] {
  const left = new Map<string, number>();
  return orders.map((order) => {
    const moved = left.get(order.token) ?? (sizeAfter.get(order.token) ?? 0) - (sizeBefore.get(order.token) ?? 0);
    const direction = order.side === "buy" ? 1 : -1;
    const taken = Math.min(Math.max(moved * direction, 0), order.plannedBase);
    left.set(order.token, moved - direction * taken);
    // Sizes are rounded to the market's size decimals on both sides, so a millionth of the order is noise.
    const tolerance = order.plannedBase * 1e-6;
    if (taken <= tolerance) return { status: "none", filledBase: 0 };
    return { status: taken >= order.plannedBase - tolerance ? "filled" : "partial", filledBase: taken };
  });
}

/** Lighter's client order index: unique per account across markets, at most 2^48 - 1. Milliseconds fit for millennia. */
/**
 * The average price each order really filled at, from Lighter's trade list for the account
 * (`/api/v1/trades?account_index=…`). A market order can fill against several resting orders, so one
 * transaction may have several trades: the price is their size-weighted average. Only transactions in
 * `txHashes` are returned; a hash with no trade yet (Lighter has not listed it) is simply missing.
 */
export function fillPricesByTx(body: unknown, txHashes: string[]): Map<string, number> {
  const wanted = new Set(txHashes.map((hash) => hash.toLowerCase()));
  const totals = new Map<string, { size: number; quote: number }>();
  const trades = (body as { trades?: unknown } | null)?.trades;
  if (!Array.isArray(trades)) return new Map();
  for (const trade of trades as Record<string, unknown>[]) {
    const hash = typeof trade.tx_hash === "string" ? trade.tx_hash.toLowerCase() : "";
    const size = Number(trade.size);
    const price = Number(trade.price);
    if (!wanted.has(hash) || !(size > 0) || !(price > 0)) continue;
    const total = totals.get(hash) ?? { size: 0, quote: 0 };
    total.size += size;
    total.quote += size * price;
    totals.set(hash, total);
  }
  return new Map([...totals].map(([hash, total]) => [hash, total.quote / total.size]));
}

export function clientOrderIndex(nowMs: number): number {
  return Math.floor(nowMs) % 2 ** 48;
}

/** How an engine fill becomes a Lighter order: shorts are sells that open, covers are buys that only reduce. */
export function lighterOrderFor(side: "buy" | "sell" | "short" | "cover"): { side: "buy" | "sell"; reduceOnly: boolean } {
  if (side === "buy") return { side: "buy", reduceOnly: false };
  if (side === "short") return { side: "sell", reduceOnly: false };
  if (side === "cover") return { side: "buy", reduceOnly: true };
  return { side: "sell", reduceOnly: true };
}

export type EnginePositionRow = {
  token_address: string;
  quantity: number;
  avg_entry_price: number;
  opened_at: string | null;
  side: "long" | "short";
  stop_price: number | null;
  /** Lab portfolio agents only: the margin the engine values the position on (see engineStateFromLighter). */
  margin?: number | null;
};

/**
 * A Lighter account as the engine's state: positions (long, or short with its entry) and cash chosen so
 * that cash plus the positions' engine value equals Lighter's account value. The engine values a long at
 * quantity x price and a 1x short at quantity x (2 x entry - price), so cash absorbs funding, fees and
 * anything else Lighter booked. Opened times and short stop prices are kept from the previous rows.
 */
export function engineStateFromLighter(
  account: LighterAccount,
  tokenOfMarket: ReadonlyMap<number, string>,
  prices: Readonly<Record<string, number>>,
  previous: readonly EnginePositionRow[],
  nowIso: string,
  /**
   * Lab portfolio agents (engine AgentParams.portfolio): every position is margined at this leverage.
   * Its margin is derived from Lighter each hour, |size| x entry / leverage (what an isolated position
   * at that leverage locks), so nothing Zolva stored can drift from the exchange; it is valued like the
   * engine's margined positions, and the stop stays at the first entry (kept from the previous rows).
   */
  portfolioLeverage?: number,
): { cash: number; positions: EnginePositionRow[]; unknownMarkets: number[] } {
  const positions: EnginePositionRow[] = [];
  const unknownMarkets: number[] = [];
  let held = 0;
  for (const position of account.positions) {
    const token = tokenOfMarket.get(position.marketId);
    if (!token) {
      unknownMarkets.push(position.marketId);
      continue;
    }
    const side = position.size < 0 ? "short" : "long";
    const quantity = Math.abs(position.size);
    const before = previous.find((row) => row.token_address === token && row.side === side);
    const price = prices[token] ?? position.avgEntryPrice;
    if (portfolioLeverage !== undefined) {
      const margin = (quantity * position.avgEntryPrice) / portfolioLeverage;
      const gain = side === "long" ? quantity * (price - position.avgEntryPrice) : quantity * (position.avgEntryPrice - price);
      held += Math.max(0, margin + gain);
      positions.push({
        token_address: token,
        quantity,
        avg_entry_price: position.avgEntryPrice,
        opened_at: before?.opened_at ?? nowIso,
        side,
        stop_price: before?.stop_price ?? position.avgEntryPrice,
        margin,
      });
      continue;
    }
    held += side === "long" ? quantity * price : quantity * (2 * position.avgEntryPrice - price);
    positions.push({
      token_address: token,
      quantity,
      avg_entry_price: position.avgEntryPrice,
      opened_at: before?.opened_at ?? nowIso,
      side,
      stop_price: side === "short" ? (before?.stop_price ?? position.avgEntryPrice) : null,
    });
  }
  return { cash: account.totalValue - held, positions, unknownMarkets };
}

export type Mismatch = { token: string; zolva: number; lighter: number };

/**
 * Positions that differ between Zolva and Lighter by more than `tolerance` (a share of the larger size),
 * as signed sizes. Any mismatch outside a pending order pauses the agent: real money never runs on a
 * state Zolva does not understand.
 */
export function reconcile(
  zolva: readonly EnginePositionRow[],
  account: LighterAccount,
  tokenOfMarket: ReadonlyMap<number, string>,
  tolerance = 0.01,
): Mismatch[] {
  const signed = new Map<string, { zolva: number; lighter: number }>();
  for (const row of zolva) signed.set(row.token_address, { zolva: (row.side === "short" ? -1 : 1) * Number(row.quantity), lighter: 0 });
  for (const position of account.positions) {
    const token = tokenOfMarket.get(position.marketId) ?? `market:${position.marketId}`;
    signed.set(token, { zolva: signed.get(token)?.zolva ?? 0, lighter: position.size });
  }
  const mismatches: Mismatch[] = [];
  for (const [token, { zolva: ours, lighter }] of signed) {
    const scale = Math.max(Math.abs(ours), Math.abs(lighter));
    if (scale > 0 && Math.abs(ours - lighter) > tolerance * scale) mismatches.push({ token, zolva: ours, lighter });
  }
  return mismatches;
}

/** Hard limits on a live Lab portfolio, enforced in code whatever the strategy wants (Research, 2026-11-25). */
export const PORTFOLIO_LIVE_LIMITS = {
  /** Account exposure (sum of |size| x price) may not pass leverage x equity. */
  maxAccountLeverage: 2,
  /** One market's exposure may not pass (equity x leverage / markets) x this. */
  perMarketSlack: 1.1,
  /** Pause when equity is this far below its peak (the backtest's worst was 20%). */
  pauseDrawdown: 0.25,
} as const;

export type ExposureCheck = { allowedBase: number; reason: string | null };

/**
 * Clamps a risk-increasing order (a buy that grows a long, a short that grows a short) so that afterwards
 * neither the market's exposure nor the account's breaks the hard limits. Risk-reducing orders are never
 * limited. Returns the base amount that may be sent (0 when nothing fits) and why it was cut.
 */
export function limitPortfolioOrder(input: {
  /** The market's signed size now (positive long, negative short). */
  currentSize: number;
  /** Signed size change the engine wants (positive buys, negative sells). */
  change: number;
  price: number;
  equity: number;
  leverage: number;
  markets: number;
  /** Sum of |size| x price over the other markets. */
  otherExposure: number;
}): ExposureCheck {
  const { currentSize, change, price, equity, markets, otherExposure } = input;
  const leverage = Math.min(input.leverage, PORTFOLIO_LIVE_LIMITS.maxAccountLeverage);
  const wanted = Math.abs(change);
  const grows = Math.abs(currentSize + change) > Math.abs(currentSize) + 1e-12;
  if (!grows || !(price > 0)) return { allowedBase: wanted, reason: null };
  if (!(equity > 0)) return { allowedBase: 0, reason: "no equity" };
  const marketCap = ((equity * leverage) / Math.max(1, markets)) * PORTFOLIO_LIVE_LIMITS.perMarketSlack;
  const accountCap = equity * leverage;
  const room = Math.min(marketCap - Math.abs(currentSize) * price, accountCap - otherExposure - Math.abs(currentSize) * price);
  const allowed = Math.max(0, Math.min(wanted, room / price));
  if (allowed >= wanted - 1e-12) return { allowedBase: wanted, reason: null };
  const which = marketCap - Math.abs(currentSize) * price <= accountCap - otherExposure - Math.abs(currentSize) * price ? "per-market limit" : "account leverage limit";
  return { allowedBase: allowed, reason: `cut to the ${which}` };
}

/** Whether a live portfolio should pause: equity down PORTFOLIO_LIVE_LIMITS.pauseDrawdown or more from its peak. */
export function drawdownPause(peak: number, equity: number): { pause: boolean; drawdown: number } {
  const top = Math.max(peak, equity);
  const drawdown = top > 0 ? (top - equity) / top : 0;
  return { pause: drawdown >= PORTFOLIO_LIVE_LIMITS.pauseDrawdown, drawdown };
}
