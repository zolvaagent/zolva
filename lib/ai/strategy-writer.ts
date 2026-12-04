/**
 * AI strategy writer: turns a plain words description ("buy big dips, sell
 * the rebound") into Custom rules the engine already runs and backtests.
 * Whatever rules cannot express comes back as notes, which the agent's AI
 * co-pilot follows on live hours.
 *
 * The model answers in a flat shape with no unions and no nulls (0 means
 * "not used"): nullable types in a strict schema make some models stall on
 * whitespace until the token limit. `toRules` maps it to Rules and `parseRules` validates
 * it exactly like rules built by hand.
 */
import { INDICATORS, MAX_CONDITIONS, parseRules, type IndicatorKind, type Rules } from "../engine/rules.ts";

export const STRATEGY_WRITER_MODEL = "anthropic/claude-haiku-5.5";
export const PROMPT_MIN_LENGTH = 10;
export const PROMPT_MAX_LENGTH = 600;
/** Strategy writer calls per account per 24 hours. */
/** Tries per account per day on the Free tier; ZOLVA holders get more (lib/tiers.ts). */
export const GENERATIONS_PER_DAY = 10;
/** Rules JSON plus notes; larger than a co-pilot review. */
export const WRITER_MAX_TOKENS = 1500;
/** Cap used for the credit and budget checks before a call. */
export const WRITER_MAX_INPUT_TOKENS = 3000;

const KINDS = Object.keys(INDICATORS) as IndicatorKind[];
const PRICE_KINDS = KINDS.filter((kind) => INDICATORS[kind].unit === "price");

/** "12, 24, 48, 72 or 168": the allowed periods, read from INDICATORS so the prompt never drifts from parseRules. */
function periodsText(kind: IndicatorKind): string {
  const periods = INDICATORS[kind].periods ?? [];
  return periods.length > 1 ? `${periods.slice(0, -1).join(", ")} or ${periods[periods.length - 1]}` : periods.join("");
}

const BASE_PROMPT = [
  "You turn a plain words trading idea into rules for an hourly paper trading agent on tokenized US stocks and crypto (ETH, BTC).",
  "Rules use hourly closing prices. Indicators (kind, allowed hours):",
  "- price: the current price (no hours)",
  `- sma: average price over ${periodsText("sma")} hours`,
  `- high / low: highest / lowest price of the previous ${periodsText("high")} hours`,
  `- change: percent change over ${periodsText("change")} hours (compare with a value, e.g. 3 means +3%)`,
  `- zscore: how unusual the price is versus its ${periodsText("zscore")} hour average (compare with a value, e.g. -2)`,
  `- rsi: relative strength over ${periodsText("rsi")} hours, 0 to 100 (compare with a value, e.g. 30)`,
  "168 hours is 7 days: use it for weekly averages, highs, lows and changes.",
  "A condition compares left with right using above, below, crossesAbove or crossesBelow.",
  "Price, sma, high and low may only be compared with price, sma, high or low (right_offset_pct shifts the right line, e.g. -3 means 3% below it).",
  "Change, zscore and rsi may only be compared with a value (right = value).",
  `Buy rules (entry) and sell rules (exit): at most ${MAX_CONDITIONS} each, joined by all or any.`,
  "SHORTS",
  "Always give a way out: sell rules, a take profit percent (1 to 500) or a max holding time in hours (1 to 720).",
  "Stop loss, position size and which stocks or coins to trade are set elsewhere: do not encode them, mention them in notes only if the user asked.",
  "Keep it simple and close to what the user described. Prefer common, sensible thresholds.",
  "Use 0 for any number that does not apply (hours of price, offset, value when comparing two lines, no take profit, no max holding time).",
  "notes: anything the user wants that rules cannot express (news, earnings, market hours, caution), written as short instructions for an AI that approves or passes each trade. Empty when nothing is left.",
  "summary: one or two plain sentences explaining the rules you made.",
  "Write notes and summary in the same language as the user's description.",
  "If the description is not a trading strategy, set possible to false and explain why in summary.",
];

/** Spot agents are long only: the short groups stay empty and funding is not available. */
const SPOT_LINES = ["This agent is long only: leave short_entry and short_exit empty, and never use funding7d."];

/** Perps agents (Lighter perps) may also short and read the 7 day funding rate. */
const PERPS_LINES = [
  "This agent trades perps: it may also open shorts. Use short_entry (when to short) and short_exit (when to cover), at most " + MAX_CONDITIONS + " each, only if the user wants shorts; otherwise leave them empty.",
  "With shorts, entry may be empty for a short only agent. A short needs a way out: short_exit, a take profit (on a short: the percent the price falls from the entry) or a max holding time.",
  "- funding7d: the average funding rate over the last 7 days, in percent a year (no hours, compare with a value). Positive: longs pay shorts. E.g. short only while funding7d is above 0.",
];

/** The system prompt for one venue. */
export function writerSystemPrompt(venue: "spot" | "perps" = "spot"): string {
  return BASE_PROMPT.flatMap((line) => (line === "SHORTS" ? (venue === "perps" ? PERPS_LINES : SPOT_LINES) : [line])).join("\n");
}

/** The spot prompt (the default venue). */
export const WRITER_SYSTEM_PROMPT = writerSystemPrompt("spot");


const CONDITION_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["left", "left_hours", "op", "right", "right_hours", "right_offset_pct", "value"],
  properties: {
    left: { type: "string", enum: [...KINDS, "funding7d"] },
    left_hours: { type: "integer" },
    op: { type: "string", enum: ["above", "below", "crossesAbove", "crossesBelow"] },
    right: { type: "string", enum: ["value", ...PRICE_KINDS] },
    right_hours: { type: "integer" },
    right_offset_pct: { type: "number" },
    value: { type: "number" },
  },
};

export const WRITER_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["possible", "entry_join", "entry", "exit_join", "exit", "short_entry_join", "short_entry", "short_exit_join", "short_exit", "take_profit_pct", "max_hold_hours", "notes", "summary"],
  properties: {
    possible: { type: "boolean" },
    entry_join: { type: "string", enum: ["all", "any"] },
    entry: { type: "array", items: CONDITION_SCHEMA },
    exit_join: { type: "string", enum: ["all", "any"] },
    exit: { type: "array", items: CONDITION_SCHEMA },
    short_entry_join: { type: "string", enum: ["all", "any"] },
    short_entry: { type: "array", items: CONDITION_SCHEMA },
    short_exit_join: { type: "string", enum: ["all", "any"] },
    short_exit: { type: "array", items: CONDITION_SCHEMA },
    take_profit_pct: { type: "number" },
    max_hold_hours: { type: "integer" },
    notes: { type: "string" },
    summary: { type: "string" },
  },
} as const;

type FlatCondition = {
  left?: string;
  left_hours?: number | null;
  op?: string;
  right?: string;
  right_hours?: number | null;
  right_offset_pct?: number | null;
  value?: number | null;
};

/** The allowed period closest to what the model wrote (it sometimes says 50 for 48). */
function snapHours(kind: string, hours: number | null | undefined): number | undefined {
  const periods = INDICATORS[kind as IndicatorKind]?.periods;
  if (!periods) return undefined;
  const wanted = Number(hours);
  if (!Number.isFinite(wanted)) return periods[0];
  return periods.reduce((best, period) => (Math.abs(period - wanted) < Math.abs(best - wanted) ? period : best));
}

function toCondition(flat: FlatCondition) {
  const left = { kind: flat.left, hours: snapHours(flat.left ?? "", flat.left_hours) };
  const right =
    flat.right === "value"
      ? { kind: "value", value: flat.value }
      : { kind: flat.right, hours: snapHours(flat.right ?? "", flat.right_hours), offsetPct: flat.right_offset_pct || undefined };
  return { left, op: flat.op, right };
}

export type WriterResult =
  | { ok: true; rules: Rules; notes: string; summary: string }
  | { ok: false; error: string; summary: string };

/** Reads the model's answer into validated rules for the agent's venue, or a message for the user. */
export function toRules(answer: string, venue: "spot" | "perps" = "spot"): WriterResult {
  let raw: {
    possible?: boolean;
    entry_join?: string;
    entry?: FlatCondition[];
    exit_join?: string;
    exit?: FlatCondition[];
    short_entry_join?: string;
    short_entry?: FlatCondition[];
    short_exit_join?: string;
    short_exit?: FlatCondition[];
    take_profit_pct?: number | null;
    max_hold_hours?: number | null;
    notes?: string;
    summary?: string;
  };
  try {
    raw = JSON.parse(answer.trim().replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    return { ok: false, error: "The AI answer could not be read. Please try again.", summary: "" };
  }
  const summary = typeof raw.summary === "string" ? raw.summary.slice(0, 400) : "";
  if (raw.possible === false) return { ok: false, error: summary || "That does not read like a trading strategy.", summary };

  const parsed = parseRules({
    entry: { join: raw.entry_join, conditions: (raw.entry ?? []).map(toCondition) },
    exit: { join: raw.exit_join, conditions: (raw.exit ?? []).map(toCondition) },
    // Empty short groups are no short rules, so a spot answer with empty ones passes.
    ...(raw.short_entry?.length ? { shortEntry: { join: raw.short_entry_join, conditions: raw.short_entry.map(toCondition) } } : {}),
    ...(raw.short_exit?.length ? { shortExit: { join: raw.short_exit_join, conditions: raw.short_exit.map(toCondition) } } : {}),
    // 0 means "not used".
    takeProfitPct: raw.take_profit_pct || null,
    maxHoldHours: raw.max_hold_hours || null,
  }, { venue });
  if (!parsed.rules) return { ok: false, error: `The AI made rules that do not work: ${parsed.errors[0]} Try describing it differently.`, summary };

  const notes = typeof raw.notes === "string" ? raw.notes.trim().slice(0, PROMPT_MAX_LENGTH) : "";
  return { ok: true, rules: parsed.rules, notes, summary };
}
