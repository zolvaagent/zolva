/**
 * Position sizing settings a user may pick for a paper agent with custom rules, next to its rules:
 * volatility sizing (any venue) and leverage (perps only). One place, so the Studio, agent creation,
 * the robustness check and the public API/MCP accept exactly the same values. The engine already
 * runs both (lib/engine/engine.ts); these are the bounds users get.
 */
import { LIQUIDATION_LOSS, USER_MAX_LEVERAGE, type VolTargetSizing } from "../engine/engine.ts";

/**
 * Volatility sizing for users. The window is 3 or 7 days: the Studio's 30 day backtest loads 900
 * hours, so a longer window would leave the replay waiting for history (the Lab's 30 day window
 * stays Lab only). The target is a yearly swing in percent.
 */
export const USER_SIZING = {
  minTargetPct: 5,
  maxTargetPct: 50,
  defaultTargetPct: 20,
  hours: [72, 168] as const,
  defaultHours: 168,
} as const;

/** Leverage choices in the Studio: 1x (none) up to the user cap. */
export const LEVERAGE_CHOICES: number[] = Array.from({ length: USER_MAX_LEVERAGE }, (_, i) => i + 1);

export type PositionSettingsInput = { sizing?: unknown; leverage?: unknown };
export type PositionSettingsContext = { strategy: string; perps: boolean; live: boolean };
export type PositionSettings = { sizing?: VolTargetSizing; leverage?: number };

/**
 * Checks untrusted sizing and leverage. Missing, null, false or 1x means "not used". Returns the
 * settings in canonical form, or the first problem in plain words.
 */
export function parsePositionSettings(input: PositionSettingsInput, context: PositionSettingsContext): { ok: true; value: PositionSettings } | { ok: false; error: string } {
  const value: PositionSettings = {};

  if (input.sizing !== undefined && input.sizing !== null && input.sizing !== false) {
    if (context.strategy !== "custom") return { ok: false, error: "Volatility sizing works with custom rules only." };
    if (context.live) return { ok: false, error: "Volatility sizing is for paper agents for now." };
    const raw = (typeof input.sizing === "object" ? input.sizing : {}) as { targetPct?: unknown; hours?: unknown };
    const targetPct = Number(raw.targetPct);
    const hours = Number(raw.hours);
    if (!Number.isInteger(targetPct) || targetPct < USER_SIZING.minTargetPct || targetPct > USER_SIZING.maxTargetPct) {
      return { ok: false, error: `The volatility target must be a whole number from ${USER_SIZING.minTargetPct}% to ${USER_SIZING.maxTargetPct}% a year.` };
    }
    if (!(USER_SIZING.hours as readonly number[]).includes(hours)) return { ok: false, error: `Measure volatility over ${USER_SIZING.hours.join(" or ")} hours.` };
    value.sizing = { kind: "volTarget", targetPct, hours };
  }

  if (input.leverage !== undefined && input.leverage !== null) {
    const leverage = Number(input.leverage);
    if (!Number.isInteger(leverage) || leverage < 1 || leverage > USER_MAX_LEVERAGE) return { ok: false, error: `Leverage must be 1x to ${USER_MAX_LEVERAGE}x.` };
    if (leverage > 1) {
      if (!context.perps) return { ok: false, error: "Leverage is for perps agents only. Switch Markets to trade to Perps." };
      if (context.strategy !== "custom") return { ok: false, error: "Leverage works with custom rules only." };
      if (context.live) return { ok: false, error: "Leverage is for paper agents only." };
      value.leverage = leverage;
    }
  }

  return { ok: true, value };
}

/**
 * What leverage means for this agent, in plain words, with its liquidation line. A position is
 * leverage x the cash it puts in; it closes at the stop, or is liquidated earlier once it has lost
 * LIQUIDATION_LOSS of that cash.
 */
export function leverageText(leverage: number, stopLossPct: number): string {
  if (leverage <= 1) return "No leverage: a position is the cash it puts in, so a 1% price move is 1% of that cash.";
  const liquidationMovePct = (LIQUIDATION_LOSS / leverage) * 100;
  const lossAtStop = Math.min(stopLossPct * leverage, LIQUIDATION_LOSS * 100);
  const first =
    stopLossPct < liquidationMovePct
      ? `Your ${stopLossPct}% stop loss comes first and closes it at about a ${round(lossAtStop)}% loss of that cash.`
      : `That line comes before your ${stopLossPct}% stop loss, so the position closes there, not at the stop.`;
  return (
    `At ${leverage}x a position is ${leverage} times the cash it puts in, so every 1% price move is ${leverage}% of that cash. ` +
    `Liquidation line: a ${round(liquidationMovePct)}% move against the position loses ${LIQUIDATION_LOSS * 100}% of that cash and closes it. ${first} ` +
    "Prices are checked once an hour, so a fast move can go past either line. Paper money only."
  );
}

const round = (value: number) => Number(value.toFixed(1));
