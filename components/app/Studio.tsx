"use client";

import { fundingEnabled, invalidateFunding, studioSessionChanged } from "@/lib/live/funding-session";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { useAuth, useToast } from "@/components/ui/Providers";
import { LineChart } from "@/components/ui/LineChart";
import { Select, type SelectOption } from "@/components/ui/Select";
import { TickerAvatar } from "@/components/ui/TickerAvatar";
import { PromptWriter, type CustomMode, type Generated } from "@/components/app/PromptWriter";
import { AiCopilotPicker, type CreditsView, type LimitDraft } from "@/components/app/AiCopilot";
import { LiveSetup, liveReady, type LiveStatusView } from "@/components/app/LiveSetup";
import { DEFAULT_EXPIRY_DAYS, parseAiLimit, suggestedLimitUsd } from "@/lib/ai/limits";
import { aiModel } from "@/lib/ai/models";
import { buyAndHold, simulate, type VolTargetSizing } from "@/lib/engine/engine";
import { liveDcaBuys, liveMinPositionPct, MIN_LIVE_ORDER_USD } from "@/lib/live/order-size";
import { LEVERAGE_CHOICES, leverageText, USER_SIZING } from "@/lib/agents/position-settings";
import { FUNDING_HOURS, indicatorMeta, MAX_CONDITIONS, OPERATORS, parseRules, RULE_TEMPLATES, rulesLookback, type Condition, type IndicatorKind, type Operator, type RuleGroup, type Rules } from "@/lib/engine/rules";
import { presetLookback, type StrategyKey } from "@/lib/engine/strategies";
import { launchFixLabel, parseLaunchFix, type LaunchFix } from "@/lib/agents/launch-fix";
import { leftOutNote, splitLiveMarkets } from "@/lib/studio/live-markets";
import { BACKTEST_HOURS, hoursNeeded, hoursText, tooNewReason } from "@/lib/studio/history";
import { describeAgent } from "@/lib/engine/summary";
import { RulesSummary } from "@/components/app/RulesSummary";
import { RobustnessCheck } from "@/components/app/RobustnessCheck";
import { dayAt, percent, STRATEGY_NAMES, usd } from "@/lib/format";
import { track } from "@/lib/funnel";
import { openingPreset, PRESET_DCA, PRESET_MAX_POSITION_PCT, PRESET_STOP_LOSS_PCT, scorePresets, suggestedName, type ScoredPreset } from "@/lib/studio/presets";
import { PRESET_YEARS, STRATEGY_YEARS_LINE, YEARS_DISCLAIMER, type YearTable } from "@/lib/studio/preset-years";
import type { Market } from "@/lib/data/market";
import { DCA_BUYS, DCA_CADENCES, dcaEveryText, dcaSpanText, LIVE_DCA_BUYS, maxMarketsFor, strategyNeedsPerps, type StudioStrategy } from "@/lib/agents/copy";

const MAX_ACTIVE = 5;
/**
 * Backtests above this many trades a week get a cost warning. Zolva's busiest agents trade about 12 a
 * week and have not beaten holding (2026-11-19), so the warning starts at one trade a day.
 */
const BUSY_TRADES_PER_WEEK = 7;
/** The market picker's tabs. One agent may hold stocks and crypto together; perps never mix with them. */
const MARKET_TABS = [
  ["stock", "Stocks"],
  ["crypto", "Crypto"],
  ["perps", "Perps"],
] as const;
type MarketTab = (typeof MARKET_TABS)[number][0];

type Strategy = StudioStrategy;
type Venue = "spot" | "perps";

/** Every strategy the Studio builds, under "More strategies". */
const STRATEGY_CHOICES: { value: Strategy; title: string; text: string }[] = [
  { value: "momentum", title: "Momentum", text: "Buys after a rise of more than 3% in a day, sells when the trend breaks." },
  { value: "mean_reversion", title: "Mean reversion", text: "Buys unusual dips and sells the rebound once the price is back to normal." },
  { value: "dca", title: "DCA", text: "Buys the same amount on a schedule. Never sells." },
  { value: "dip_hunter", title: "Dip hunter", text: "Watches up to 8 markets and buys only the deepest dip, one at a time. Paper only." },
  { value: "spike_fade", title: "Spike fade", text: "Shorts the strongest spike among up to 8 perps, one at a time. Paper only." },
  { value: "custom", title: "Custom", text: "Write your own buy and sell rules, or describe them in words." },
];

const sameMarkets = (a: string[], b: string[]) => a.length === b.length && a.every((symbol) => b.includes(symbol));

const BLANK_RULES: Rules = {
  entry: { join: "all", conditions: [{ left: { kind: "price" }, op: "crossesAbove", right: { kind: "sma", hours: 24 } }] },
  exit: { join: "any", conditions: [{ left: { kind: "price" }, op: "crossesBelow", right: { kind: "sma", hours: 24 } }] },
  takeProfitPct: null,
  maxHoldHours: null,
};

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** A published agent to start from ("Copy to Studio" on /agents and agent pages). */
export type StudioTemplate = {
  id: string;
  name: string;
  /** A line shown under "Starting from the rules of", e.g. how a preset differs from the agent it is shaped on. */
  note?: string;
  strategy: Strategy;
  venue?: Venue;
  rules: Rules | null;
  symbols: string[];
  maxPositionPct: number;
  stopLossPct: number;
  /** A DCA agent's plan, copied as is (it may be one the Studio's quick choices don't list). */
  dca?: { buys: number; everyHours: number } | null;
  /** Custom rules: volatility sizing and (perps) leverage, when the Studio can set them. */
  sizing?: VolTargetSizing | null;
  leverage?: number | null;
};

/**
 * The agent being built, kept in sessionStorage while a logged-out visitor logs in from Launch.
 * Normally the Studio keeps its state through a login; this covers a login that reloads the page
 * (an OAuth redirect), so the visitor comes back to their agent with the launch dialog open.
 */
const DRAFT_KEY = "zolva_studio_draft";
/** An older draft is an abandoned login, not one coming back. */
const DRAFT_MAX_AGE_MS = 30 * 60 * 1000;

type StudioDraft = {
  savedAt: number;
  name: string;
  nameTouched: boolean;
  strategy: Strategy;
  rules: Rules;
  symbols: string[];
  venue: Venue;
  capital: number;
  mode: "paper" | "live";
  liveCapital: number;
  maxPositionPct: number;
  stopLossPct: number;
  aiModelId: string | null;
  aiLimit: LimitDraft;
  aiLimitTouched: boolean;
  customMode: CustomMode;
  generated: Generated | null;
  /** DCA schedule; missing on drafts saved before DCA. */
  dcaBuys?: number;
  dcaEveryHours?: number;
  /** Position sizing; missing on older drafts. */
  sizing?: VolTargetSizing | null;
  leverage?: number;
  /** The starting point the agent came from; missing on older drafts. */
  startId?: string | null;
};

function saveDraft(draft: Omit<StudioDraft, "savedAt">): void {
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ ...draft, savedAt: Date.now() }));
  } catch {
    // Storage blocked: a login without a reload still keeps the agent in memory.
  }
}

function clearDraft(): void {
  try {
    sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    // Nothing saved.
  }
}

/**
 * The saved draft if it is recent and still names markets that trade here. It stays saved until
 * the launch dialog opens or the login window is closed, because the Studio can mount more than
 * once while the page loads.
 */
function readDraft(market: Market): StudioDraft | null {
  let draft: StudioDraft | null = null;
  try {
    draft = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? "null") as StudioDraft | null;
  } catch {
    return null;
  }
  if (!draft || typeof draft.savedAt !== "number" || Date.now() - draft.savedAt > DRAFT_MAX_AGE_MS) {
    clearDraft();
    return null;
  }
  if (!Array.isArray(draft.symbols) || !draft.rules) return null;
  const symbols = draft.symbols.filter((symbol) => market.tokens.some((token) => token.symbol === symbol));
  return symbols.length ? { ...draft, symbols } : null;
}

/** Dip hunter and Spike fade enter one market at a time, so they cannot trade real money yet. */
const PAPER_ONLY_STRATEGIES: readonly Strategy[] = ["dip_hunter", "spike_fade"];

export function Studio({
  fundingOwner,
  fundingRevision,
  market,
  liveTokens,
  activeCount,
  initialStrategy,
  initialStock,
  initialLive = false,
  credits,
  template = null,
}: {
  fundingOwner?: string | null;
  fundingRevision?: string;
  market: Market;
  /** Addresses of the markets a real money agent can trade. */
  liveTokens: readonly string[];
  activeCount: number;
  initialStrategy?: string;
  initialStock?: string;
  /** Open on the real money steps (/studio?mode=live, from the dashboard banner). */
  initialLive?: boolean;
  credits: CreditsView;
  template?: StudioTemplate | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const { address, openLogin, sessionChanged } = useAuth();
  const startStrategy: Strategy = initialStrategy === "mean_reversion" || initialStrategy === "custom" || initialStrategy === "dca" ? initialStrategy : "momentum";
  const startStock = market.tokens.find((token) => token.symbol === initialStock?.toUpperCase() && token.venue !== "lighter")?.symbol ?? "NVDA";

  // Until the user types a name, the agent is named after its markets and strategy.
  const [name, setName] = useState("");
  const [nameTouched, setNameTouched] = useState(false);
  // Three fixed starting points with their real last 30 days. A plain visit to the Studio (no
  // template, no strategy or market in the link) opens on the best of them.
  const presets = useMemo(() => scorePresets(market), [market]);
  const opening = !template && !initialStrategy && !initialStock ? openingPreset(presets) : null;
  // A template only keeps markets that still trade here.
  const templateSymbols = template?.symbols.filter((symbol) => market.tokens.some((token) => token.symbol === symbol)) ?? [];
  const [strategy, setStrategy] = useState<Strategy>(template?.strategy ?? opening?.strategy ?? startStrategy);
  // The starting point picked in question 1, or null for a strategy from "More strategies".
  const [startId, setStartId] = useState<string | null>(opening?.id ?? null);
  const [moreOpen, setMoreOpen] = useState(!opening);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [rules, setRules] = useState<Rules>(clone(template?.rules ?? RULE_TEMPLATES.momentum));
  // DCA: how many equal buys and how often (lib/engine/engine.ts dcaHour).
  // A DCA starting point opens on the plan its backtest used (PRESET_DCA), so the numbers match.
  const startDca = template?.dca ?? (opening?.strategy === "dca" ? PRESET_DCA : null);
  const [pickedBuys, setDcaBuys] = useState<number>(startDca?.buys ?? DCA_BUYS[0]);
  const [dcaEveryHours, setDcaEveryHours] = useState<number>(startDca?.everyHours ?? DCA_CADENCES[1].everyHours);
  // A copied plan outside the quick choices gets its own tab, so it stays selectable.
  const paperBuyChoices = template?.dca && !(DCA_BUYS as readonly number[]).includes(template.dca.buys) ? [...DCA_BUYS, template.dca.buys].sort((a, b) => a - b) : DCA_BUYS;
  const cadenceChoices =
    template?.dca && !DCA_CADENCES.some((cadence) => cadence.everyHours === template.dca?.everyHours)
      ? [...DCA_CADENCES, { everyHours: template.dca.everyHours, label: dcaEveryText(template.dca.everyHours).replace(/^every /, "Every ") }]
      : DCA_CADENCES;
  const dca = strategy === "dca";
  const [pickedSymbols, setPickedSymbols] = useState<string[]>(templateSymbols.length ? templateSymbols : opening ? [...opening.symbols] : [startStock]);
  // Spot: stock and crypto tokens on the DEX. Perps: Lighter perps, paper only, the venue for shorts.
  const [venue, setVenue] = useState<Venue>(template?.venue ?? "spot");
  const perps = venue === "perps";
  const maxMarkets = maxMarketsFor(strategy);
  const [capital, setCapital] = useState(10_000);
  // Real money: the mode, the wallet status from LiveSetup and the USDG the agent starts with.
  const [mode, setMode] = useState<"paper" | "live">(initialLive && !perps && !PAPER_ONLY_STRATEGIES.includes(strategy) ? "live" : "paper");
  const [walletView, setWalletView] = useState<{ address: string | null; status: LiveStatusView | null } | null>(null);
  const setLiveStatus = useCallback((status: LiveStatusView | null) => setWalletView({ address, status }), [address]);
  // Spice Flow funding only: with funding off (the default) these session and
  // launch checks are skipped and Studio launches exactly as before.
  const fundingOn = fundingEnabled();
  const staleSession = fundingOn && mode === "live" && !!address && (sessionChanged || (!!fundingOwner && fundingOwner !== address) || studioSessionChanged(fundingRevision));
  const liveStatus = walletView?.address === address && !staleSession ? walletView.status : null;
  const [liveCapital, setLiveCapital] = useState(50);
  // The starting amount follows a smaller balance until the user types their own.
  const [liveCapitalTouched, setLiveCapitalTouched] = useState(false);
  const live = mode === "live";
  // Real money trades the picks it can buy and names the ones it leaves out; switching back to paper brings them back.
  const liveSymbols = useMemo(() => new Set(market.tokens.filter((token) => liveTokens.includes(token.address)).map((token) => token.symbol)), [market, liveTokens]);
  const { traded: symbols, leftOut } = useMemo(() => (live ? splitLiveMarkets(pickedSymbols, liveSymbols) : { traded: pickedSymbols, leftOut: [] }), [live, pickedSymbols, liveSymbols]);
  const leftOutText = leftOutNote({ traded: symbols, leftOut });
  // Until the wallet holds the $10 minimum the cap is the per agent limit, so the amount can be chosen before funding.
  const liveCap = !liveStatus ? 100 : liveStatus.usdg >= 10 ? Math.max(10, Math.min(liveStatus.maxCapitalUsd, Math.floor(liveStatus.usdg))) : liveStatus.maxCapitalUsd;
  const agentCapital = live ? Math.min(liveCapital, liveCap) : capital;
  // The real money runner skips buys under $5 (lib/live/order-size.ts), so real money only offers plans that reach it:
  // as many buys as the amount covers, never more than were picked. Paper takes the pick as it is.
  const coveredBuys = liveDcaBuys(agentCapital, symbols.length);
  const liveBuyChoices = [...new Set([...LIVE_DCA_BUYS, pickedBuys])].filter((buys) => buys <= coveredBuys).sort((a, b) => a - b);
  const dcaBuys = live ? (liveBuyChoices.filter((buys) => buys <= pickedBuys).at(-1) ?? liveBuyChoices[0] ?? LIVE_DCA_BUYS[0]) : pickedBuys;
  const buyChoices = live ? liveBuyChoices : paperBuyChoices;
  const [pickedPositionPct, setMaxPositionPct] = useState(template?.maxPositionPct ?? PRESET_MAX_POSITION_PCT);
  const minPositionPct = live && !dca ? liveMinPositionPct(agentCapital) : 10;
  const maxPositionPct = Math.max(minPositionPct, pickedPositionPct);
  // Only DCA can still fall short here: even two buys need $10 for every market.
  const tooSmallToBuy = live && dca && symbols.length > 0 && coveredBuys < LIVE_DCA_BUYS[0];
  const marketMinUsd = LIVE_DCA_BUYS[0] * MIN_LIVE_ORDER_USD;
  const neededUsd = marketMinUsd * symbols.length;
  const affordableMarkets = symbols.slice(0, Math.floor(agentCapital / marketMinUsd));
  const [stopLossPct, setStopLossPct] = useState(template?.stopLossPct ?? PRESET_STOP_LOSS_PCT);
  // Custom rules only: volatility sizing (paper) and leverage (perps, paper). Off by default.
  const [sizing, setSizing] = useState<VolTargetSizing | null>(template?.sizing ?? null);
  const [leverage, setLeverage] = useState(template?.leverage ?? 1);
  const agentName = nameTouched ? name : suggestedName(strategy, symbols);
  // From the dashboard banner: start at the money question, not at the strategies above it.
  useEffect(() => {
    if (initialLive) document.getElementById("mode-label")?.scrollIntoView({ block: "start" });
  }, [initialLive]);
  // Funnel: one view per visit to the Studio.
  useEffect(() => track("studio_view", template ? "template" : undefined), [template]);
  const applyPreset = (preset: ScoredPreset) => {
    track("preset_pick", preset.id);
    setStartId(preset.id);
    setVenue("spot");
    setRules((current) => withoutPerpsRules(current));
    setStrategy(preset.strategy);
    setPickedSymbols([...preset.symbols]);
    setMaxPositionPct(PRESET_MAX_POSITION_PCT);
    setStopLossPct(PRESET_STOP_LOSS_PCT);
    if (preset.strategy === "dca") {
      setDcaBuys(PRESET_DCA.buys);
      setDcaEveryHours(PRESET_DCA.everyHours);
    }
  };
  const [showErrors, setShowErrors] = useState(false);
  const [aiModelId, setAiModelId] = useState<string | null>(null);
  const [aiLimit, setAiLimit] = useState<LimitDraft>({ usd: "", days: DEFAULT_EXPIRY_DAYS });
  // Until the user types a limit, it follows the suggestion for the chosen model.
  const [aiLimitTouched, setAiLimitTouched] = useState(false);
  const parsedAiLimit = aiModelId ? parseAiLimit(aiLimit.usd, aiLimit.days) : null;
  const aiLimitError = parsedAiLimit && !parsedAiLimit.ok ? parsedAiLimit.error : null;
  const chooseAiModel = (id: string | null) => {
    setAiModelId(id);
    const model = aiModel(id);
    if (model && !aiLimitTouched) setAiLimit((current) => ({ ...current, usd: suggestedLimitUsd(model).toFixed(2) }));
  };
  const [customMode, setCustomMode] = useState<CustomMode>("rules");
  const [generated, setGenerated] = useState<Generated | null>(null);

  // What the agent will actually use: sizing on paper custom rules, leverage on paper custom perps rules.
  const agentSizing = strategy === "custom" && !live ? sizing : null;
  const agentLeverage = strategy === "custom" && perps && !live ? leverage : 1;
  const positionParams = { ...(agentSizing ? { sizing: agentSizing } : {}), ...(agentLeverage > 1 ? { leverage: agentLeverage } : {}) };
  // Volatility sizing reads its own window of closes too (engine paramsLookback).
  const lookback = strategy === "custom" ? Math.max(rulesLookback(rules), agentSizing ? agentSizing.hours + 1 : 0) : presetLookback(strategy as StrategyKey);
  // A new listing (an IPO) has only hours of prices: DCA may use it from its first priced hour, rules
  // need a full backtest window plus their lookback (lib/studio/history.ts).
  const needHours = hoursNeeded(dca, lookback);
  const historyOf = (symbol: string) => {
    const token = market.tokens.find((item) => item.symbol === symbol);
    return token?.firstIndex == null ? 0 : market.hours - token.firstIndex;
  };
  const tooNewPicked = symbols.filter((symbol) => historyOf(symbol) < needHours);
  const anyTooNew = tooNewPicked.length > 0;
  const tooNewError = anyTooNew ? tooNewReason(tooNewPicked[0], historyOf(tooNewPicked[0]), needHours, STRATEGY_NAMES[strategy] ?? "This strategy") : null;
  // DCA on a market younger than 30 days replays from its first priced hour.
  const youngest = symbols.length ? Math.min(...symbols.map(historyOf)) : BACKTEST_HOURS;
  const fromIndex = market.hours - Math.min(BACKTEST_HOURS, Math.max(1, youngest));
  const ruleErrors = strategy === "custom" ? parseRules(rules, { venue }).errors : [];

  const backtest = useMemo(() => {
    if (!symbols.length || ruleErrors.length || anyTooNew) return null;
    const series = Object.fromEntries(symbols.map((symbol) => [symbol, market.tokens.find((token) => token.symbol === symbol)!.closes]));
    const result = simulate({
      series,
      params: {
        strategy,
        rules: strategy === "custom" ? rules : undefined,
        maxPositionPct,
        stopLossPct,
        ...(perps ? { venue: "perps" as const } : {}),
        ...positionParams,
        // DCA's first buy is the backtest's first hour.
        ...(dca ? { dca: { buys: dcaBuys, everyHours: dcaEveryHours, startTs: market.startTs + fromIndex * 3600 } } : {}),
      },
      capital: agentCapital,
      fromIndex,
      times: market.tokens[0].closes.map((_, i) => market.startTs + i * 3600),
      // Perps pay 0.05% per fill and each hour's real funding, like the live Lab perps agents.
      ...(perps ? { funding: Object.fromEntries(symbols.map((symbol) => [symbol, market.tokens.find((token) => token.symbol === symbol)!.funding ?? []])) } : {}),
    });
    const hold = buyAndHold(series, agentCapital, fromIndex);
    return { result, hold, edge: result.returnPct - hold.returnPct };
    // positionParams is rebuilt each render; its parts are the dependencies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbols, strategy, rules, maxPositionPct, stopLossPct, agentCapital, market, fromIndex, ruleErrors.length, perps, dca, dcaBuys, dcaEveryHours, anyTooNew, agentSizing, agentLeverage]);

  const pickLiveCapital = (usdAmount: number) => {
    setLiveCapitalTouched(true);
    setLiveCapital(usdAmount);
  };

  // Starts from what the agent trades now, so changing the pick in real money drops the left out markets for good.
  const toggleSymbol = (symbol: string) => setPickedSymbols(symbols.includes(symbol) ? symbols.filter((item) => item !== symbol) : symbols.length >= maxMarkets ? symbols : [...symbols, symbol]);

  /**
   * A new strategy keeps the picked markets that fit its limit; paper-only strategies switch real money
   * off. Spike fade only shorts perps and DCA only buys spot tokens, so those two bring their markets along.
   */
  const chooseStrategy = (next: Strategy) => {
    setStartId(null);
    if (strategyNeedsPerps(next)) chooseVenue("perps");
    if (next === "dca") chooseVenue("spot");
    setStrategy(next);
    setPickedSymbols((list) => list.slice(0, maxMarketsFor(next)));
    if (PAPER_ONLY_STRATEGIES.includes(next)) setMode("paper");
    // DCA buys on a schedule: no signals for the AI co-pilot to review.
    if (next === "dca") setAiModelId(null);
  };

  /** Spot and perps have different markets: switching starts the pick over (perps also means paper only). */
  const chooseVenue = (next: Venue, symbol?: string) => {
    if (next === venue) return;
    setVenue(next);
    const first = symbol ? { symbol } : market.tokens.find((token) => (token.venue === "lighter") === (next === "perps") && token.symbol === (next === "perps" ? "BTC-PERP" : "NVDA"));
    setPickedSymbols(first ? [first.symbol] : []);
    if (next === "perps") setMode("paper");
    // Spot is long only: short rules and the funding filter are dropped (the buy and sell rules stay).
    if (next === "spot") setRules((current) => withoutPerpsRules(current));
    if (next === "spot" && strategyNeedsPerps(strategy)) setStrategy("momentum");
    // DCA buys spot tokens only.
    if (next === "perps" && strategy === "dca") setStrategy("momentum");
  };

  // Set when a draft saved before a login came back after a reload: the launch dialog opens
  // once the login has finished.
  const resumeLaunch = useRef(false);
  // Remounts the prompt writer after a restore, so its text box shows the restored prompt.
  const [draftVersion, setDraftVersion] = useState(0);
  // sessionStorage only exists in the browser, so the draft is read after hydration, once.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    const draft = readDraft(market);
    if (!draft) return;
    setName(draft.name);
    setNameTouched(draft.nameTouched);
    setStrategy(draft.strategy);
    setRules(draft.rules);
    setPickedSymbols(draft.symbols);
    setVenue(draft.venue);
    setCapital(draft.capital);
    setMode(draft.mode);
    setLiveCapital(draft.liveCapital);
    setMaxPositionPct(draft.maxPositionPct);
    setStopLossPct(draft.stopLossPct);
    setAiModelId(draft.aiModelId);
    setAiLimit(draft.aiLimit);
    setAiLimitTouched(draft.aiLimitTouched);
    setCustomMode(draft.customMode);
    setGenerated(draft.generated);
    if (draft.dcaBuys) {
      setDcaBuys(draft.dcaBuys);
    }
    setLiveCapitalTouched(true);
    if (draft.dcaEveryHours) setDcaEveryHours(draft.dcaEveryHours);
    setSizing(draft.sizing ?? null);
    setLeverage(draft.leverage ?? 1);
    setStartId(draft.startId ?? null);
    setMoreOpen(!draft.startId);
    setDraftVersion((version) => version + 1);
    resumeLaunch.current = true;
  }, [market]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const launchRef = useRef<HTMLDialogElement>(null);
  const [launch, setLaunch] = useState<{ owner?: string | null; revision?: string; capital?: number; busy: boolean; error: string | null; fix?: LaunchFix | null; terms: boolean; residence: boolean; risk: boolean }>({ busy: false, error: null, terms: false, residence: false, risk: false });

  // A checkout balance update must never raise the amount being approved.
  const launchCapital = fundingOn ? launch.capital ?? agentCapital : agentCapital;
  const staleLaunch = fundingOn && (staleSession || (!!launch.owner && (launch.owner !== address || launch.revision !== fundingRevision)));
  const launchBlocked = live && (fundingOn
    ? staleLaunch || !liveReady(liveStatus) || launchCapital < 10 || launchCapital > liveCap
    : !liveReady(liveStatus) || agentCapital < 10);

  const marketsRef = useRef<HTMLDialogElement>(null);
  const [marketTab, setMarketTab] = useState<MarketTab>("stock");
  const openMarkets = () => {
    // Open on the tab that holds the first picked market.
    const first = market.tokens.find((token) => token.symbol === symbols[0]);
    setMarketTab(perps ? "perps" : first?.assetClass === "crypto" ? "crypto" : "stock");
    marketsRef.current?.showModal();
  };
  const showLiveSteps = () => document.getElementById("live-steps")?.scrollIntoView({ behavior: "smooth", block: "center" });

  const openLaunch = () => {
    setShowErrors(true);
    if (!symbols.length || tooNewPicked.length || ruleErrors.length || tooSmallToBuy || (!live && aiLimitError)) {
      const target = tooSmallToBuy ? "mode-label" : !symbols.length || tooNewPicked.length ? "markets-step" : ruleErrors.length ? "rule-builder" : "ai-label";
      if (target === "ai-label") setAdvancedOpen(true);
      // After the render that opens Advanced settings, so there is something to scroll to.
      requestAnimationFrame(() => document.getElementById(target)?.scrollIntoView({ behavior: "smooth", block: "center" }));
      return;
    }
    const show = () => {
      setLaunch({ owner: address, revision: fundingRevision, capital: agentCapital, busy: false, error: null, terms: false, residence: false, risk: false });
      launchRef.current?.showModal();
    };
    track("launch_click", address ? undefined : "logged_out");
    if (address) return show();
    saveDraft({ name, nameTouched, strategy, rules, symbols: pickedSymbols, venue, capital, mode, liveCapital, maxPositionPct, stopLossPct, aiModelId, aiLimit, aiLimitTouched, customMode, generated, dcaBuys, dcaEveryHours, sizing, leverage, startId });
    openLogin(
      () => {
        clearDraft();
        // Real money continues with the wallet steps on the page; paper goes straight to the launch dialog.
        if (live) showLiveSteps();
        else show();
      },
      {
        source: "studio",
        heading: `Save and launch ${agentName.trim() || "your agent"}`,
        // Real money needs a wallet set up after login, so the free paper line would be wrong there.
        note: live ? "Log in to set up your wallet for real money trading." : `Free paper trading with $${agentCapital.toLocaleString("en-US")} of test money. No deposit, no wallet needed.`,
        onDismiss: clearDraft,
      },
    );
  };

  // A restored draft (see readDraft) opens the launch dialog once the visitor is logged in.
  useEffect(() => {
    if (!address || !resumeLaunch.current) return;
    resumeLaunch.current = false;
    clearDraft();
    if (live) {
      document.getElementById("live-steps")?.scrollIntoView({ block: "center" });
      return;
    }
    // Runs once, after the login that a saved draft was waiting for.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLaunch({ owner: address, revision: fundingRevision, capital: agentCapital, busy: false, error: null, terms: false, residence: false, risk: false });
    launchRef.current?.showModal();
  }, [address, agentCapital, fundingRevision, live]);

  const submitLaunch = async () => {
    if (launchBlocked) return;
    // The cookie can change after the last render, before the tab gets a login notification.
    if (fundingOn && live && studioSessionChanged(fundingRevision)) {
      setWalletView(null);
      return;
    }
    if (!agentName.trim()) {
      setLaunch((state) => ({ ...state, error: "Give your agent a name first." }));
      return;
    }
    if (!launch.terms || !launch.residence || (live && !launch.risk)) {
      setLaunch((state) => ({ ...state, error: live ? "Please tick all three boxes to continue." : "Please tick both boxes to continue." }));
      return;
    }
    setLaunch((state) => ({ ...state, busy: true, error: null, fix: null }));
    const response = await fetch("/api/agents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: agentName.trim(),
        strategy,
        rules: strategy === "custom" ? rules : undefined,
        tokens: symbols.map((symbol) => market.tokens.find((token) => token.symbol === symbol)!.address),
        venue,
        capital: launchCapital,
        maxPositionPct,
        stopLossPct,
        acceptTerms: true,
        mode,
        // Real money agents trade on their rules alone.
        aiModel: live ? null : aiModelId,
        aiLimitUsd: aiModelId && !live ? Number(aiLimit.usd) : undefined,
        aiExpiryDays: aiModelId && !live ? aiLimit.days : undefined,
        // Only a prompt that actually produced these rules is kept.
        strategyPrompt: strategy === "custom" && customMode === "prompt" ? generated?.prompt : undefined,
        dca: dca ? { buys: dcaBuys, everyHours: dcaEveryHours } : undefined,
        sizing: agentSizing ?? undefined,
        leverage: agentLeverage > 1 ? agentLeverage : undefined,
      }),
    });
    const body = (await response.json().catch(() => ({}))) as { id?: string; error?: string; fix?: unknown };
    if (!response.ok || !body.id) {
      setLaunch((state) => ({ ...state, busy: false, error: body.error ?? "Launching failed. Please try again.", fix: parseLaunchFix(body.fix) }));
      return;
    }
    if (live) invalidateFunding();
    launchRef.current?.close();
    // launch_ok is recorded by /api/agents on the server (lib/funnel-server.ts).
    toast(live ? "Real money agent launched. Its first decision comes at the top of the next hour." : "Agent launched. It stays private until you publish it to the leaderboard.");
    router.push(`/agents/${body.id}`);
    router.refresh();
  };

  /** Applies the repair that came with a refused launch. The window stays open when the next press can launch. */
  const applyLaunchFix = (fix: LaunchFix) => {
    setLaunch((state) => ({ ...state, error: null, fix: null, ...(fix.kind === "amount" ? { capital: fix.usd } : {}) }));
    if (fix.kind === "remove_markets") return setPickedSymbols(symbols.filter((symbol) => !fix.symbols.includes(symbol)));
    if (fix.kind === "amount") return pickLiveCapital(fix.usd);
    launchRef.current?.close();
    if (fix.kind === "dashboard") router.push("/app");
    else showLiveSteps();
  };

  const last = market.hours - 1;
  const realMoneyBlock = perps
    ? "Real money is not open for perps yet."
    : PAPER_ONLY_STRATEGIES.includes(strategy)
      ? `Real money is not open for ${STRATEGY_NAMES[strategy]} yet.`
      : null;
  // The starting points' long test ran this exact plan, so its years only show next to the same one.
  const presetPlan = !dca || (dcaBuys === PRESET_DCA.buys && dcaEveryHours === PRESET_DCA.everyHours);
  const pickedPreset = template ? null : (presets.find((preset) => preset.id === startId && preset.strategy === strategy && sameMarkets(preset.symbols, pickedSymbols)) ?? null);
  // Real money with a logged-in account that still has steps to do: the button leads there, not to the launch dialog.
  const needsLiveSetup = live && Boolean(address) && !liveReady(liveStatus);
  const launchLabel = needsLiveSetup ? "Set up real money" : live ? "Launch with real money" : "Launch agent";
  const pressLaunch = needsLiveSetup ? showLiveSteps : openLaunch;
  // What the folded settings are set to, so nobody has to open them to know.
  const advancedSummary = [
    ...(dca ? [`${dcaBuys} buys, ${dcaEveryText(dcaEveryHours)}`] : [`Max ${maxPositionPct}% per token`, `Stop loss ${stopLossPct}%`]),
    ...(agentSizing ? ["Sized by volatility"] : []),
    ...(agentLeverage > 1 ? [`${agentLeverage}x leverage`] : []),
    ...(!live && !dca ? [`AI co-pilot ${aiModel(aiModelId)?.label ?? "off"}`] : []),
  ].join(" · ");

  return (
    <div className="container page">
      <div className="page__head">
        <div>
          <h1 className="page__title">Agent Studio</h1>
          <p className="page__lead">Answer three questions and see how your agent would have done in the last 30 days.</p>
          {template && (
            <p className="studio-template">
              <i className="ph ph-copy" aria-hidden="true" />
              Starting from the rules of <Link href={`/agents/${template.id}`}>{template.name}</Link>. {template.note ? `${template.note} ` : ""}Change anything, then give it your own name.
            </p>
          )}
        </div>
      </div>

      <div className="studio">
        <form className="card" noValidate onSubmit={(event) => event.preventDefault()}>
          <section className="form-section" role="radiogroup" aria-labelledby="strategy-label">
            <h2 className="studio-step" id="strategy-label">
              <span className="studio-step__number">1</span>What should it do?
            </h2>
            {!template &&
              presets.map((preset) => (
                <label key={preset.id} className="choice choice--row">
                  <input type="radio" name="strategy" value={preset.id} checked={pickedPreset?.id === preset.id} onChange={() => applyPreset(preset)} />
                  <span className="choice__body">
                    <span className="choice__title">{preset.title}</span>
                    <span className="choice__text">{preset.text}</span>
                  </span>
                  <span className="choice__result">
                    <strong className={preset.returnPct > 0.05 ? "gain" : preset.returnPct < -0.05 ? "loss" : ""}>{percent(preset.returnPct)}</strong>
                    <span>30 days</span>
                  </span>
                </label>
              ))}
            <details className="fold" open={moreOpen} onToggle={(event) => setMoreOpen(event.currentTarget.open)}>
              <summary>
                <span>{template || !presets.length ? "Strategies" : "More strategies"}</span>
                {!pickedPreset && <span className="fold__value">{STRATEGY_NAMES[strategy]}</span>}
                <i className="ph ph-caret-down" aria-hidden="true" />
              </summary>
              <div className="fold__body">
                {STRATEGY_CHOICES.map((choice) => (
                  <label key={choice.value} className="choice choice--row">
                    <input type="radio" name="strategy" value={choice.value} checked={!pickedPreset && strategy === choice.value} onChange={() => chooseStrategy(choice.value)} />
                    <span className="choice__body">
                      <span className="choice__title">{choice.title}</span>
                      <span className="choice__text">{choice.text}</span>
                      {STRATEGY_YEARS_LINE[choice.value] && <span className="choice__years">{STRATEGY_YEARS_LINE[choice.value]}</span>}
                    </span>
                  </label>
                ))}
              </div>
            </details>
          </section>

          {strategy === "custom" && (
            <PromptWriter
              key={draftVersion}
              mode={customMode}
              onModeChange={setCustomMode}
              generated={generated}
              // Unknown credits (null) right after a login are not "out of credits"; the server checks anyway.
              hasCredits={credits === null || credits.freeUsd + credits.paidUsd > 0.001}
              copilotOn={aiModelId !== null}
              perps={perps}
              onGenerated={({ rules: next, prompt, summary, notes }) => {
                setRules(next);
                setGenerated({ prompt, summary, notes });
                // Fresh balance from the server; the form state stays as it is.
                router.refresh();
              }}
            />
          )}
          {strategy === "custom" && <RuleBuilder rules={rules} onChange={setRules} errors={showErrors ? ruleErrors : []} perps={perps} />}

          <section className="form-section" id="markets-step" aria-labelledby="markets-label">
            <h2 className="studio-step" id="markets-label">
              <span className="studio-step__number">2</span>Which markets?
            </h2>
            <div className="market-picks">
              {symbols.map((symbol) => (
                <span key={symbol} className="market-pick">
                  <TickerAvatar symbol={symbol} size={20} />
                  {symbol}
                </span>
              ))}
              <button className="button button--ghost button--small" type="button" onClick={openMarkets}>
                {symbols.length ? "Change markets" : "Pick markets"}
              </button>
            </div>
            {leftOutText && <span className={symbols.length ? "choice__text" : "field-error"}>{leftOutText}</span>}
            {showErrors && !symbols.length && !leftOutText && <span className="field-error">Pick at least one stock or coin.</span>}
            {tooNewError && <span className="field-error">{tooNewError}</span>}
          </section>

          <section className="form-section" aria-labelledby="mode-label">
            <h2 className="studio-step" id="mode-label">
              <span className="studio-step__number">3</span>With what money?
            </h2>
            <div className="tabs tabs--wide" role="radiogroup" aria-labelledby="mode-label">
              <button className="tab" type="button" role="radio" aria-checked={!live} onClick={() => setMode("paper")}>
                Paper
              </button>
              <button className="tab" type="button" role="radio" aria-checked={live} disabled={realMoneyBlock !== null} onClick={() => setMode("live")}>
                Real money
              </button>
            </div>
            <p className="choice__text">
              {realMoneyBlock ??
                (live
                  ? `USDG from your own wallet, up to $${Math.round(liveStatus?.maxCapitalUsd ?? 100)} per agent. You can stop it any time.`
                  : "Virtual dollars at real prices. Free, nothing to deposit.")}
            </p>
            {live ? (
              <>
                <label className="form-section__label" htmlFor="live-capital">
                  Amount <span className="form-section__hint">USDG, $10 to ${liveCap}</span>
                </label>
                <input
                  className="input mono"
                  id="live-capital"
                  type="number"
                  min={10}
                  max={liveCap}
                  step={1}
                  value={liveCapitalTouched ? liveCapital : agentCapital}
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    if (!Number.isFinite(value)) return;
                    setLiveCapitalTouched(true);
                    setLiveCapital(Math.max(0, value));
                  }}
                />
                {liveCapitalTouched && (liveCapital < 10 || liveCapital > liveCap) && <span className="field-error">Pick between $10 and ${liveCap}.</span>}
              </>
            ) : (
              <>
                <label className="form-section__label" htmlFor="capital">
                  Amount <span className="form-section__hint">Virtual dollars</span>
                </label>
                <input
                  key={draftVersion}
                  className="input mono"
                  id="capital"
                  type="number"
                  min={1000}
                  max={1_000_000}
                  step={1000}
                  defaultValue={capital}
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    if (Number.isFinite(value) && value >= 1000) setCapital(Math.min(value, 1_000_000));
                  }}
                />
              </>
            )}
            {tooSmallToBuy && (
              <div className="launch-problem" role="alert">
                <span>
                  ${agentCapital} is too little for {symbols.length} market{symbols.length === 1 ? "" : "s"}: it needs at least {LIVE_DCA_BUYS[0]} buys of ${MIN_LIVE_ORDER_USD} in each.
                </span>
                {affordableMarkets.length > 0 && (
                  <button className="button button--ghost button--small" type="button" onClick={() => setPickedSymbols(affordableMarkets)}>
                    Trade only {affordableMarkets.join(" and ")}
                  </button>
                )}
                {neededUsd <= liveCap && (
                  <button className="button button--ghost button--small" type="button" onClick={() => pickLiveCapital(neededUsd)}>
                    Use ${neededUsd}
                  </button>
                )}
              </div>
            )}
            {live && (
              <div id="live-steps">
                {staleSession ? (
                  <p role="status">Your session changed. Reload Studio to check your wallet.</p>
                ) : (
                  <LiveSetup key={address} fundingOwner={fundingOwner} fundingRevision={fundingRevision} targetUsd={liveCapital} onStatus={setLiveStatus} />
                )}
              </div>
            )}
          </section>

          <details className="fold fold--section" open={advancedOpen} onToggle={(event) => setAdvancedOpen(event.currentTarget.open)}>
            <summary>
              <span>Advanced settings</span>
              <span className="fold__value">{advancedSummary}</span>
              <i className="ph ph-caret-down" aria-hidden="true" />
            </summary>
            <div>
              {dca ? (
                <div className="form-section">
                  <div className="form-section__label" id="dca-label">
                    Schedule <span className="form-section__hint">Your money split into equal buys</span>
                  </div>
                  <div className="dca-schedule">
                    <div className="tabs" role="radiogroup" aria-label="Number of buys">
                      {buyChoices.map((buys) => (
                        <button key={buys} className="tab" type="button" role="radio" aria-checked={dcaBuys === buys} onClick={() => setDcaBuys(buys)}>
                          {buys} buys
                        </button>
                      ))}
                    </div>
                    <div className="tabs" role="radiogroup" aria-label="How often">
                      {cadenceChoices.map((cadence) => (
                        <button
                          key={cadence.everyHours}
                          className="tab"
                          type="button"
                          role="radio"
                          aria-checked={dcaEveryHours === cadence.everyHours}
                          onClick={() => setDcaEveryHours(cadence.everyHours)}
                        >
                          {cadence.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="note">
                    <i className="ph ph-info" />
                    About {usd(agentCapital / dcaBuys)} per buy, {dcaEveryText(dcaEveryHours)} for {dcaSpanText(dcaBuys * dcaEveryHours)}, split across your markets. It never sells: no exit and no
                    stop loss. Usually earns less than buying everything at once, with smaller swings.
                  </p>
                </div>
              ) : (
                <>
                  <div className="form-section">
                    <label className="form-section__label" htmlFor="max-position">
                      Max per token <span className="form-section__hint">Share of the agent&apos;s money in one stock or coin</span>
                    </label>
                    <div className="range">
                      <input id="max-position" type="range" min={minPositionPct} max={100} step={1} value={maxPositionPct} onChange={(event) => setMaxPositionPct(Number(event.target.value))} />
                      <output htmlFor="max-position">{maxPositionPct}%</output>
                    </div>
                    {maxPositionPct > pickedPositionPct && <span className="form-section__hint">Raised from {pickedPositionPct}%, because real money buys are at least ${MIN_LIVE_ORDER_USD}.</span>}
                  </div>

                  <div className="form-section">
                    <label className="form-section__label" htmlFor="stop-loss">
                      Stop loss <span className="form-section__hint">Sell when a position falls this far</span>
                    </label>
                    <div className="range">
                      <input id="stop-loss" type="range" min={2} max={25} step={1} value={stopLossPct} onChange={(event) => setStopLossPct(Number(event.target.value))} />
                      <output htmlFor="stop-loss">{stopLossPct}%</output>
                    </div>
                    <p className="note">
                      <i className="ph ph-info" />
                      Checked once an hour, so a fast drop can go past it.
                    </p>
                  </div>

                  {strategy === "custom" && (
                    <PositionSizing
                      sizing={sizing}
                      onSizingChange={setSizing}
                      leverage={leverage}
                      onLeverageChange={setLeverage}
                      perps={perps}
                      live={live}
                      maxPositionPct={maxPositionPct}
                      stopLossPct={stopLossPct}
                    />
                  )}

                  {!live && (
                    <AiCopilotPicker
                      value={aiModelId}
                      onChange={chooseAiModel}
                      credits={credits}
                      limit={aiLimit}
                      onLimitChange={(next) => {
                        setAiLimitTouched(true);
                        setAiLimit(next);
                      }}
                      limitError={showErrors ? aiLimitError : null}
                    />
                  )}
                </>
              )}
            </div>
          </details>
        </form>

        <aside className="studio__result" id="studio-result" aria-live="polite">
          {!symbols.length || !backtest ? (
            <div className="card">
              <div className="empty">
                <img src="/img/icons/backtest.png" alt="" width={72} height={72} />
                <h2 className="card__title">{tooNewError ? "Too new for this strategy" : ruleErrors.length ? "Finish your rules to see the backtest" : "Pick a market to see the backtest"}</h2>
                <p>{tooNewError ?? (ruleErrors.length ? ruleErrors[0] : `Choose up to ${maxMarkets} markets and the last 30 days replay here instantly.`)}</p>
              </div>
            </div>
          ) : (
            <BacktestCard
              backtest={backtest}
              capital={agentCapital}
              startTs={market.startTs + fromIndex * 3600}
              endTs={market.startTs + last * 3600}
              strategy={strategy}
              perps={perps}
              dcaBuys={dca ? dcaBuys : null}
              years={pickedPreset && presetPlan ? (PRESET_YEARS[pickedPreset.id] ?? null) : null}
              launchLabel={launchLabel}
              onLaunch={pressLaunch}
              robustness={
                <RobustnessCheck
                  settings={{
                    strategy,
                    ...(strategy === "custom" ? { rules } : {}),
                    ...(dca ? { dca: { buys: dcaBuys, everyHours: dcaEveryHours } } : {}),
                    venue,
                    tokens: symbols.map((symbol) => market.tokens.find((token) => token.symbol === symbol)!.address),
                    maxPositionPct,
                    stopLossPct,
                    ...positionParams,
                  }}
                />
              }
            />
          )}
        </aside>

        {/* One column: the result and the launch button stay in view while the questions scroll. */}
        <div className="studio-bar">
          <a className="studio-bar__result" href="#studio-result">
            {backtest ? (
              <>
                <strong className={backtest.result.returnPct > 0.05 ? "gain" : backtest.result.returnPct < -0.05 ? "loss" : ""}>{percent(backtest.result.returnPct)}</strong>
                <span>30 days, holding {percent(backtest.hold.returnPct)}</span>
              </>
            ) : (
              <span>No backtest yet</span>
            )}
          </a>
          <button className="button button--primary" type="button" onClick={pressLaunch}>
            {launchLabel}
          </button>
        </div>
      </div>

      <dialog ref={marketsRef} className="modal modal--markets" aria-labelledby="markets-title">
        <div className="modal__body">
          <div className="market-dialog__head">
            <h2 className="modal__title" id="markets-title">
              Pick markets
            </h2>
            <span className="form-section__hint">
              {symbols.length} of {maxMarkets} picked
            </span>
          </div>
          <div className="tabs tabs--wide" role="radiogroup" aria-label="Type of market">
            {MARKET_TABS.map(([tab, label]) => (
              <button key={tab} className="tab" type="button" role="radio" aria-checked={marketTab === tab} onClick={() => setMarketTab(tab)}>
                {label}
              </button>
            ))}
          </div>
          {symbols.length > 0 && (
            <div className="market-picks">
              {symbols.map((symbol) => (
                <button key={symbol} className="market-pick" type="button" aria-label={"Remove " + symbol} onClick={() => toggleSymbol(symbol)}>
                  <TickerAvatar symbol={symbol} size={20} />
                  {symbol}
                  <i className="ph ph-x" aria-hidden="true" />
                </button>
              ))}
            </div>
          )}
          {(marketTab === "perps") === perps && symbols.length >= maxMarkets && <p className="choice__text">That is the most for this strategy. Remove one to pick another.</p>}
          {(marketTab === "perps") !== perps && (
            <p className="choice__text">
              {perps
                ? `Picking one here replaces your perps${strategyNeedsPerps(strategy) ? " and switches the strategy to Momentum" : ""}.`
                : `Lighter perps with real hourly funding, paper only. Picking one replaces your current markets${dca ? " and switches the strategy to Momentum" : ""}.`}
            </p>
          )}
          <div className="market-dialog__list">
            <div className="token-grid">
              {market.tokens
                .filter((token) => (marketTab === "perps" ? token.venue === "lighter" : token.venue !== "lighter" && token.assetClass === marketTab))
                .map((token) => {
                  const sameVenue = (token.venue === "lighter") === perps;
                  const history = token.firstIndex === null ? 0 : market.hours - token.firstIndex;
                  const selected = symbols.includes(token.symbol);
                  // A picked market stays clickable so it can be removed after switching strategy.
                  const tooNew = history < needHours && !selected;
                  // A market of the other kind starts a new pick, so the limit does not apply to it.
                  const full = symbols.length >= maxMarkets && !selected && sameVenue;
                  const paperOnly = live && sameVenue && !liveSymbols.has(token.symbol);
                  const now = token.closes[last];
                  const dayAgo = token.closes[Math.max(token.firstIndex ?? 0, last - 24)];
                  const change = now && dayAgo ? (now / dayAgo - 1) * 100 : 0;
                  return (
                    <button
                      key={token.address}
                      className="token"
                      type="button"
                      aria-pressed={selected}
                      disabled={tooNew || full || paperOnly}
                      title={paperOnly ? `${token.symbol} can't be bought with real money yet` : tooNew ? tooNewReason(token.symbol, history, needHours, STRATEGY_NAMES[strategy] ?? "This strategy") : full ? `You can pick up to ${maxMarkets}` : token.name}
                      onClick={() => (sameVenue ? toggleSymbol(token.symbol) : chooseVenue(perps ? "spot" : "perps", token.symbol))}
                    >
                      <span className="token__row">
                        <span className="token__symbol">
                          <TickerAvatar symbol={token.symbol} size={20} />
                          {token.symbol}
                        </span>
                        <span className={tooNew ? "" : change > 0.05 ? "gain" : change < -0.05 ? "loss" : ""}>{tooNew ? "New" : percent(change)}</span>
                      </span>
                      <span className="token__name">{paperOnly ? "Paper only for now" : tooNew ? `New: ${hoursText(history)} of prices` : token.name}</span>
                    </button>
                  );
                })}
            </div>
          </div>
          <div className="modal__actions">
            <button className="button button--primary" type="button" onClick={() => marketsRef.current?.close()}>
              Done
            </button>
          </div>
        </div>
      </dialog>

      <dialog ref={launchRef} className="modal modal--launch" aria-labelledby="launch-title">
        <form
          className="modal__body"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void submitLaunch();
          }}
        >
          <h2 className="modal__title" id="launch-title">
            Launch your agent
          </h2>
          <div className="launch-side">
            <div className="stack stack--tight">
              <label className="form-section__label" htmlFor="agent-name">
                Name <span className="form-section__hint">Shown if you publish it</span>
              </label>
              <input
                className="input"
                id="agent-name"
                maxLength={40}
                placeholder="Night Owl NVDA"
                value={agentName}
                autoComplete="off"
                aria-invalid={!agentName.trim()}
                onChange={(event) => {
                  setNameTouched(true);
                  setName(event.target.value);
                }}
              />
            </div>
            <p className="muted">
              {live
                ? `It trades ${usd(launchCapital)} of real USDG from your wallet on Uniswap. Its first decision comes at the top of the next hour.`
                : "It trades virtual money only. Its first decision comes at the top of the next hour."}
            </p>
            <RulesSummary
              lines={describeAgent(
                { strategy, rules: strategy === "custom" ? rules : undefined, maxPositionPct, stopLossPct, ...(perps ? { venue: "perps" as const } : {}), ...positionParams },
                { symbols, mode: live ? "live" : "paper", aiModel: aiModelId },
              )}
            />
          </div>
          <div className="launch-side">
            {live ? (
              <div className="verdict">
                <i className={`ph ${liveReady(liveStatus) ? "ph-wallet" : "ph-warning-circle loss"}`} />
                <span>
                  {staleLaunch ? "Your session changed. Reload Studio to check your wallet." :
                    fundingOn && launchCapital > liveCap ? "Your available capital changed. Close this window and review your amount again." : liveReady(liveStatus)
                    ? "One real money agent at a time. Stop it or sell its holdings from its page whenever you want."
                    : "Finish the real money steps first: allow Zolva, then fund your wallet with USDG and a little ETH."}
                </span>
              </div>
            ) : activeCount >= MAX_ACTIVE ? (
              <div className="verdict">
                <i className="ph ph-warning-circle loss" />
                <span>You already run {MAX_ACTIVE} agents, the most at once. Pause one in your dashboard to launch another.</span>
              </div>
            ) : (
              <div className="verdict">
                <i className="ph ph-robot" />
                <span>
                  This will be agent {activeCount + 1} of {MAX_ACTIVE} running. Each starts with its own virtual capital.
                </span>
              </div>
            )}
            <label className="check">
              <input type="checkbox" checked={launch.terms} onChange={(event) => setLaunch((state) => ({ ...state, terms: event.target.checked }))} />
              <span>
                I accept the{" "}
                <a href="/terms" target="_blank">
                  terms
                </a>
                {live ? "." : " and understand this is paper trading with virtual money."}
              </span>
            </label>
            {live && (
              <label className="check">
                <input type="checkbox" checked={launch.risk} onChange={(event) => setLaunch((state) => ({ ...state, risk: event.target.checked }))} />
                <span>I understand this trades my own money, that I can lose some or all of it, and that past results and backtests do not predict future returns.</span>
              </label>
            )}
            <label className="check">
              <input type="checkbox" checked={launch.residence} onChange={(event) => setLaunch((state) => ({ ...state, residence: event.target.checked }))} />
              <span>I am not a US person and not resident in a sanctioned country.</span>
            </label>
            {launch.error && (
              <div className="launch-problem" role="alert">
                <span>{launch.error}</span>
                {launch.fix && (
                  <button className="button button--ghost button--small" type="button" onClick={() => applyLaunchFix(launch.fix!)}>
                    {launchFixLabel(launch.fix)}
                  </button>
                )}
              </div>
            )}
            <div className="modal__actions">
              <button className="button button--ghost" type="button" onClick={() => launchRef.current?.close()}>
                Cancel
              </button>
              <button className="button button--primary" type="submit" disabled={launch.busy || (live ? launchBlocked : activeCount >= MAX_ACTIVE)}>
                {launch.busy ? "Launching…" : live ? "Launch with real money" : "Launch agent"}
              </button>
            </div>
          </div>
        </form>
      </dialog>
    </div>
  );
}

/** A starting point's years from Research (lib/studio/preset-years.ts), losing years included. */
function PresetYears({ table }: { table: YearTable }) {
  return (
    <span className="preset-years" title={table.note}>
      {table.years.map((row, i) => (
        <span key={row.year} className="preset-years__cell">
          <span className="preset-years__year">{row.year.slice(2)}</span>
          <span className={row.pct > 0 ? "gain" : row.pct < 0 ? "loss" : ""}>{row.pct > 0 ? `+${row.pct}` : row.pct}%</span>
          <span className="preset-years__hold">{table.hold[i].pct > 0 ? `+${table.hold[i].pct}` : table.hold[i].pct}%</span>
        </span>
      ))}
      <span className="preset-years__foot">Top: this agent. Below: holding. Worst drop {table.worstDropPct}%.</span>
    </span>
  );
}

type BacktestView = { result: ReturnType<typeof simulate>; hold: ReturnType<typeof buyAndHold>; edge: number };

function BacktestCard({
  backtest,
  capital,
  startTs,
  endTs,
  strategy,
  perps,
  dcaBuys,
  years,
  launchLabel,
  onLaunch,
  robustness,
}: {
  backtest: BacktestView;
  capital: number;
  startTs: number;
  endTs: number;
  strategy: Strategy;
  perps: boolean;
  /** DCA only: the planned number of buys. */
  dcaBuys: number | null;
  /** Research's year by year backtest of the picked starting point, or null. */
  years: YearTable | null;
  launchLabel: string;
  onLaunch: () => void;
  /** The "Check robustness" block, under Full results. */
  robustness: ReactNode;
}) {
  const { result, hold, edge } = backtest;
  // DCA: scheduled buys made in the window (one hour can buy several markets).
  const dcaMade = new Set(result.fills.map((fill) => fill.index)).size;
  const tradesPerWeek = (result.fills.length / 30) * 7;
  let verdict: { icon: string; text: string };
  if (result.returnPct > 0 && edge >= 0) verdict = { icon: "ph-fill ph-check-circle gain", text: `Beat simply holding these markets by ${Math.abs(edge).toFixed(1)} points over 30 days.` };
  else if (result.returnPct > 0) verdict = { icon: "ph-fill ph-minus-circle", text: `Made money, but holding the same markets did ${Math.abs(edge).toFixed(1)} points better.` };
  else if (edge >= 0) verdict = { icon: "ph-fill ph-shield-check", text: `Lost ${percent(result.returnPct, { signed: false })}, but lost less than holding, which returned ${percent(hold.returnPct)}.` };
  else verdict = { icon: "ph-fill ph-warning-circle loss", text: `Lost ${percent(result.returnPct, { signed: false })} while holding returned ${percent(hold.returnPct)}. Try another strategy or other markets.` };

  return (
    <div className="card result-card">
      <div className="result-head">
        <div>
          <div className="eyebrow">
            Last 30 days, {dayAt(startTs)} to {dayAt(endTs)}
          </div>
          <div className={`big-number ${result.returnPct > 0.05 ? "gain" : result.returnPct < -0.05 ? "loss" : ""}`}>{percent(result.returnPct)}</div>
        </div>
        <div className="result-head__aside">
          <div className="eyebrow">{dcaBuys ? "Buying all at once" : "Holding instead"}</div>
          <div className="mono" style={{ fontSize: 20, lineHeight: "28px", fontWeight: 600 }}>
            {percent(hold.returnPct)}
          </div>
        </div>
      </div>

      <LineChart
        startTs={startTs}
        height={200}
        baseline={capital}
        series={[
          { label: "Your agent", values: result.runs.map((run) => run.equity), color: "var(--color-purple-rich)" },
          { label: "Holding", values: hold.curve, color: "var(--color-hold-line)", dashed: true },
        ]}
      />

      <div className="verdict">
        <i className={`ph ${verdict.icon}`} />
        <span>{verdict.text}</span>
      </div>

      {years && (
        <p className="note">
          <i className="ph ph-clock-counter-clockwise" />
          Longer test, {years.years[0].year} to {years.years[years.years.length - 1].year}: up in {years.years.filter((row) => row.pct > 0).length} of {years.years.length} years, worst drop{" "}
          {years.worstDropPct}%.
        </p>
      )}
      {tradesPerWeek > BUSY_TRADES_PER_WEEK && (
        <p className="note">
          <i className="ph ph-warning" />
          About {Math.round(tradesPerWeek)} trades a week ({result.fills.length} in 30 days). Each one costs 0.5% of its size, so every trade has to win by more than that. Trading
          more often does not make rules better; compare with holding before you launch.
        </p>
      )}
      {strategy === "custom" && edge > 10 && (
        <p className="note">
          <i className="ph ph-warning" />
          A strong backtest for rules tuned on this exact month. Results after launch are what count on the leaderboard.
        </p>
      )}

      <button className="button button--primary button--large result-card__launch" type="button" onClick={onLaunch}>
        {launchLabel}
        <i className="ph ph-rocket-launch" />
      </button>
      <p className="note">
        <i className="ph ph-info" />
        {perps ? "Real hourly Lighter prices with 0.05% cost per trade plus each hour’s real funding." : "Real hourly prices with 0.5% cost per trade."} Past results do not predict future ones.
      </p>

      <details className="fold">
        <summary>
          <span>Full results</span>
          <i className="ph ph-caret-down" aria-hidden="true" />
        </summary>
        <div className="fold__body">
          <div className="stat-grid">
            <div className="stat">
              <span className="stat__label">Ending value</span>
              <span className="stat__value">{usd(result.finalEquity)}</span>
            </div>
            <div className="stat">
              <span className="stat__label">Worst drop</span>
              <span className="stat__value">{percent(-result.maxDrawdownPct)}</span>
            </div>
            <div className="stat">
              <span className="stat__label">Trades</span>
              <span className="stat__value">{result.fills.length}</span>
            </div>
            <div className="stat">
              <span className="stat__label">{strategy === "spike_fade" ? "Winning closes" : "Winning sells"}</span>
              <span className="stat__value">{result.winRatePct === null ? "None yet" : percent(result.winRatePct, { signed: false, digits: 0 })}</span>
            </div>
          </div>

          {dcaBuys !== null && (
            <p className="note">
              <i className="ph ph-info" />
              {dcaMade < dcaBuys
                ? `In these 30 days it made ${dcaMade} of its ${dcaBuys} buys; the rest of the money is still cash, waiting for the next ones.`
                : `It made all ${dcaBuys} buys in these 30 days and has held since.`}{" "}
              &quot;Buying all at once&quot; puts everything in on the first day.
            </p>
          )}
          {years && (
            <div className="stack stack--tight">
              <PresetYears table={years} />
              <p className="note">
                <i className="ph ph-info" />
                {years.note}. {YEARS_DISCLAIMER}
              </p>
            </div>
          )}
          {robustness}
        </div>
      </details>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Position sizing (custom rules): volatility sizing and leverage
// ---------------------------------------------------------------------------

const SIZING_TARGETS = [10, 15, 20, 25, 30, 40, 50].filter((target) => target >= USER_SIZING.minTargetPct && target <= USER_SIZING.maxTargetPct);

function PositionSizing({
  sizing,
  onSizingChange,
  leverage,
  onLeverageChange,
  perps,
  live,
  maxPositionPct,
  stopLossPct,
}: {
  sizing: VolTargetSizing | null;
  onSizingChange: (sizing: VolTargetSizing | null) => void;
  leverage: number;
  onLeverageChange: (leverage: number) => void;
  perps: boolean;
  live: boolean;
  maxPositionPct: number;
  stopLossPct: number;
}) {
  return (
    <div className="form-section">
      <div className="form-section__label">
        Position size <span className="form-section__hint">Optional, paper only</span>
      </div>
      <label className="choice" aria-disabled={live}>
        <input
          type="checkbox"
          checked={sizing !== null && !live}
          disabled={live}
          onChange={(event) => onSizingChange(event.target.checked ? { kind: "volTarget", targetPct: USER_SIZING.defaultTargetPct, hours: USER_SIZING.defaultHours } : null)}
        />
        <span className="choice__glyph" aria-hidden="true">
          <i className="ph ph-wave-sine" />
        </span>
        <span className="choice__title">Size by volatility</span>
        <span className="choice__text">
          {live
            ? "Paper agents only for now."
            : `Calm markets get a bigger position, wild ones a smaller one, so each trade swings about the same. Never more than your ${maxPositionPct}% max per token. Once a day the agent tops up or trims a position that drifted more than 25% off its size.`}
        </span>
      </label>
      {sizing && !live && (
        <div className="choice-grid">
          <span className="stack stack--tight" style={{ gap: "var(--space-50)" }}>
            <span className="form-section__hint">Target swing</span>
          <Select
            value={sizing.targetPct}
            label="Target swing"
            options={SIZING_TARGETS.map((target) => ({ value: target, label: `${target}% a year`, hint: target === USER_SIZING.defaultTargetPct ? "What the Zolva Lab uses" : target < USER_SIZING.defaultTargetPct ? "Smaller positions" : "Bigger positions" }))}
            onChange={(targetPct) => onSizingChange({ ...sizing, targetPct })}
          />
          </span>
          <span className="stack stack--tight" style={{ gap: "var(--space-50)" }}>
            <span className="form-section__hint">Measured over</span>
          <Select
            value={sizing.hours}
            label="Measured over"
            options={USER_SIZING.hours.map((hours) => ({ value: hours, label: hours === 168 ? "Last 7 days" : `Last ${hours / 24} days`, hint: `Volatility of the last ${hours} hourly prices` }))}
            onChange={(hours) => onSizingChange({ ...sizing, hours })}
          />
          </span>
        </div>
      )}

      {perps && (
        <>
          <div className="form-section__label" id="leverage-label" style={{ marginTop: "var(--space-150)" }}>
            Leverage <span className="form-section__hint">Perps only</span>
          </div>
          <div className="tabs" role="radiogroup" aria-labelledby="leverage-label" style={{ width: "fit-content" }}>
            {LEVERAGE_CHOICES.map((choice) => (
              <button key={choice} className="tab" type="button" role="radio" aria-checked={leverage === choice} onClick={() => onLeverageChange(choice)}>
                {choice}x
              </button>
            ))}
          </div>
          <p className="note">
            <i className={`ph ${leverage > 1 ? "ph-warning" : "ph-info"}`} />
            {leverageText(leverage, stopLossPct)}
          </p>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Custom rule builder
// ---------------------------------------------------------------------------

/** What the left side of a rule may be: the user indicators, plus the funding filter on perps. */
type PickerKind = IndicatorKind | "funding7d";
type PickerIndicator = { kind: PickerKind; hours?: number };

const KIND_ORDER: IndicatorKind[] = ["price", "sma", "high", "low", "change", "zscore", "rsi"];
const PERPS_KIND_ORDER: PickerKind[] = [...KIND_ORDER, "funding7d"];
const PRICE_KINDS: IndicatorKind[] = ["price", "sma", "high", "low"];

/** The funding filter is stored over its 7 days (hours 168), so the agent loads enough funding hours. */
const pickerIndicator = (kind: PickerKind, hours?: number): PickerIndicator => (kind === "funding7d" ? { kind, hours: FUNDING_HOURS } : { kind, ...(hours !== undefined ? { hours } : {}) });

/** Spot rules: no short groups and no funding filter. */
function withoutPerpsRules(rules: Rules): Rules {
  const longOnly = (group: RuleGroup): RuleGroup => ({ ...group, conditions: group.conditions.filter((condition) => condition.left.kind !== "funding7d") });
  return { entry: longOnly(rules.entry), exit: longOnly(rules.exit), takeProfitPct: rules.takeProfitPct, maxHoldHours: rules.maxHoldHours };
}

/** The first short rules when a perps user turns shorts on: short below the 48h average, cover above it. */
const DEFAULT_SHORT_ENTRY: RuleGroup = { join: "all", conditions: [{ left: { kind: "price" }, op: "crossesBelow", right: { kind: "sma", hours: 48 } }] };
const DEFAULT_SHORT_EXIT: RuleGroup = { join: "any", conditions: [{ left: { kind: "price" }, op: "crossesAbove", right: { kind: "sma", hours: 48 } }] };

// One line of plain language under each choice in the rule dropdowns.
const INDICATOR_HINTS: Record<PickerKind, string> = {
  price: "The latest hourly price",
  sma: "Average price over a period",
  high: "Highest price in a period",
  low: "Lowest price in a period",
  change: "Percent move over a period",
  zscore: "How far price is from normal",
  rsi: "Momentum from 0 to 100",
  funding7d: "Funding over 7 days, % a year. Above 0: longs pay shorts",
};
const OPERATOR_HINTS: Record<Operator, string> = {
  above: "Is higher than",
  below: "Is lower than",
  crossesAbove: "Moves from below to above this hour",
  crossesBelow: "Moves from above to below this hour",
};
const JOIN_OPTIONS: SelectOption<RuleGroup["join"]>[] = [
  { value: "all", label: "all", hint: "Every rule must be true" },
  { value: "any", label: "any", hint: "One true rule is enough" },
];
const OPERATOR_OPTIONS: SelectOption<Operator>[] = (Object.keys(OPERATORS) as Operator[]).map((op) => ({ value: op, label: OPERATORS[op], hint: OPERATOR_HINTS[op] }));
const DEFAULT_VALUE: Record<string, number> = { pct: 3, z: -2, rsi: 30 };

function RuleBuilder({ rules, onChange, errors, perps }: { rules: Rules; onChange: (rules: Rules) => void; errors: string[]; perps: boolean }) {
  // The highlighted template follows the rules, so hand edits show as "Edited".
  const template = useMemo(() => {
    const match = Object.entries(RULE_TEMPLATES).find(([, value]) => JSON.stringify(value) === JSON.stringify(rules));
    return match ? match[0] : JSON.stringify(rules) === JSON.stringify(BLANK_RULES) ? "blank" : "edited";
  }, [rules]);

  const setGroup = (side: "entry" | "exit" | "shortEntry" | "shortExit", group: RuleGroup) => onChange({ ...rules, [side]: group });
  const shorts = perps && rules.shortEntry !== undefined;
  const kinds = perps ? PERPS_KIND_ORDER : KIND_ORDER;

  return (
    <div className="form-section" id="rule-builder">
      <div className="form-section__label">
        Your rules <span className="form-section__hint">{template === "edited" ? "Edited" : "Start from a template"}</span>
      </div>
      <div className="tabs" role="tablist" aria-label="Rule templates" style={{ flexWrap: "wrap", width: "fit-content" }}>
        {(
          [
            ["momentum", "Momentum"],
            ["mean_reversion", "Mean reversion"],
            ["breakout", "Breakout"],
            ["blank", "Blank"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            className="tab"
            type="button"
            role="tab"
            aria-selected={template === key}
            onClick={() => onChange(clone(key === "blank" ? BLANK_RULES : RULE_TEMPLATES[key]))}
          >
            {label}
          </button>
        ))}
      </div>

      <GroupEditor title="Buy when" group={rules.entry} onChange={(group) => setGroup("entry", group)} kinds={kinds} empty={shorts ? "No buy rule: this agent only shorts." : undefined} />
      <GroupEditor title="Sell when" group={rules.exit} onChange={(group) => setGroup("exit", group)} kinds={kinds} />

      {perps && (
        <label className="choice">
          <input
            type="checkbox"
            checked={shorts}
            onChange={(event) => {
              if (event.target.checked) onChange({ ...rules, shortEntry: clone(DEFAULT_SHORT_ENTRY), shortExit: clone(DEFAULT_SHORT_EXIT) });
              else onChange({ entry: rules.entry, exit: rules.exit, takeProfitPct: rules.takeProfitPct, maxHoldHours: rules.maxHoldHours });
            }}
          />
          <span className="choice__glyph" aria-hidden="true">
            <i className="ph ph-trend-down" />
          </span>
          <span className="choice__title">Short too</span>
          <span className="choice__text">
            Also bet on a fall: open a short when the short rules are true and nothing is held. A short makes money when the price drops and loses when it rises; the stop loss closes it once the price rises
            that far above the entry. Buy rules are checked first.
          </span>
        </label>
      )}
      {shorts && (
        <>
          <GroupEditor title="Short when" group={rules.shortEntry!} onChange={(group) => setGroup("shortEntry", group)} kinds={kinds} />
          <GroupEditor
            title="Cover when"
            group={rules.shortExit ?? { join: "any", conditions: [] }}
            onChange={(group) => setGroup("shortExit", group)}
            kinds={kinds}
            empty="No cover rule. Use take profit, max holding time or the stop loss to close the short."
          />
        </>
      )}

      <div className="choice-grid">
        <label className="stack stack--tight" style={{ gap: "var(--space-50)" }}>
          <span className="form-section__hint">{shorts ? "Take profit (%), optional. On a short: how far the price falls" : "Take profit (%), optional"}</span>
          <input
            className="input"
            type="number"
            min={1}
            max={500}
            placeholder="Off"
            value={rules.takeProfitPct ?? ""}
            onChange={(event) => onChange({ ...rules, takeProfitPct: event.target.value === "" ? null : Number(event.target.value) })}
          />
        </label>
        <label className="stack stack--tight" style={{ gap: "var(--space-50)" }}>
          <span className="form-section__hint">Max holding time (hours), optional</span>
          <input
            className="input"
            type="number"
            min={1}
            max={720}
            placeholder="Off"
            value={rules.maxHoldHours ?? ""}
            onChange={(event) => onChange({ ...rules, maxHoldHours: event.target.value === "" ? null : Number(event.target.value) })}
          />
        </label>
      </div>
      {errors.map((error) => (
        <span key={error} className="field-error">
          {error}
        </span>
      ))}
    </div>
  );
}

function GroupEditor({ title, group, onChange, kinds, empty }: { title: string; group: RuleGroup; onChange: (group: RuleGroup) => void; kinds: PickerKind[]; empty?: string }) {
  const update = (index: number, condition: Condition) => onChange({ ...group, conditions: group.conditions.map((item, i) => (i === index ? condition : item)) });
  return (
    <div className="card" style={{ padding: "var(--space-200)", background: "var(--color-bg-subtle)", border: 0 }}>
      <div className="card-head" style={{ marginBottom: "var(--space-100)" }}>
        <strong style={{ fontSize: 14 }}>
          {title}{" "}
          <Select variant="inline" value={group.join} options={JOIN_OPTIONS} onChange={(join) => onChange({ ...group, join })} label={`${title}: all or any`} />{" "}
          of these are true
        </strong>
      </div>
      <div className="stack stack--tight">
        {group.conditions.map((condition, index) => (
          <ConditionRow key={index} condition={condition} kinds={kinds} onChange={(next) => update(index, next)} onRemove={() => onChange({ ...group, conditions: group.conditions.filter((_, i) => i !== index) })} />
        ))}
        {group.conditions.length === 0 && <p className="note">{empty ?? "No rule here. Use take profit, max holding time or the stop loss to sell."}</p>}
        {group.conditions.length < MAX_CONDITIONS && (
          <button
            className="button button--ghost button--small"
            type="button"
            style={{ width: "fit-content" }}
            onClick={() => onChange({ ...group, conditions: [...group.conditions, { left: { kind: "change", hours: 24 }, op: "above", right: { kind: "value", value: 3 } }] })}
          >
            <i className="ph ph-plus" />
            Add rule
          </button>
        )}
      </div>
    </div>
  );
}

function ConditionRow({ condition, kinds, onChange, onRemove }: { condition: Condition; kinds: PickerKind[]; onChange: (condition: Condition) => void; onRemove: () => void }) {
  const leftUnit = indicatorMeta(condition.left.kind).unit;

  const setLeft = (kind: PickerKind) => {
    const periods = indicatorMeta(kind).periods;
    const left = pickerIndicator(kind, periods ? (periods.includes(24) ? 24 : periods[0]) : undefined);
    const unit = indicatorMeta(kind).unit;
    // Switching between a price line and a value changes what the right side can be.
    const right: Condition["right"] =
      unit === "price"
        ? condition.right.kind === "value"
          ? { kind: "sma", hours: 48 }
          : condition.right
        : { kind: "value", value: kind === "funding7d" ? 0 : (DEFAULT_VALUE[unit] ?? 0) };
    onChange({ ...condition, left, right });
  };

  return (
    <div className="rule-row">
      <IndicatorPicker kinds={kinds} indicator={condition.left as PickerIndicator} onChange={(left) => (left.kind !== condition.left.kind ? setLeft(left.kind) : onChange({ ...condition, left }))} />
      <Select value={condition.op} options={OPERATOR_OPTIONS} onChange={(op) => onChange({ ...condition, op })} label="Comparison" />
      {leftUnit === "price" ? (
        <>
          <IndicatorPicker kinds={PRICE_KINDS} indicator={condition.right.kind === "value" ? { kind: "sma", hours: 48 } : (condition.right as PickerIndicator)} onChange={(right) => onChange({ ...condition, right: { ...right, offsetPct: condition.right.kind !== "value" ? condition.right.offsetPct : undefined } })} />
          <label className="rule-offset">
            <input
              className="rule-input"
              type="number"
              step={0.5}
              value={condition.right.kind !== "value" ? (condition.right.offsetPct ?? 0) : 0}
              aria-label="Offset in percent"
              onChange={(event) => condition.right.kind !== "value" && onChange({ ...condition, right: { ...condition.right, offsetPct: Number(event.target.value) || undefined } })}
            />
            %
          </label>
        </>
      ) : (
        <label className="rule-offset">
          <input
            className="rule-input"
            type="number"
            step={leftUnit === "z" ? 0.1 : 0.5}
            value={condition.right.kind === "value" ? condition.right.value : 0}
            aria-label="Value"
            onChange={(event) => onChange({ ...condition, right: { kind: "value", value: Number(event.target.value) } })}
          />
          {leftUnit === "pct" ? "%" : ""}
        </label>
      )}
      <button className="privy__icon-button" type="button" aria-label="Remove rule" onClick={onRemove}>
        <i className="ph ph-x" />
      </button>
    </div>
  );
}

function IndicatorPicker({ kinds, indicator, onChange }: { kinds: PickerKind[]; indicator: PickerIndicator; onChange: (indicator: PickerIndicator) => void }) {
  const periods = indicatorMeta(indicator.kind).periods;
  return (
    <span className="rule-picker">
      <Select
        value={indicator.kind}
        label="Indicator"
        options={kinds.map((kind) => ({ value: kind, label: indicatorMeta(kind).label, hint: INDICATOR_HINTS[kind] }))}
        onChange={(kind) => {
          const next = indicatorMeta(kind).periods;
          onChange(pickerIndicator(kind, next ? (next.includes(indicator.hours ?? -1) ? indicator.hours : next.includes(24) ? 24 : next[0]) : undefined));
        }}
      />
      {periods && indicator.hours !== undefined && (
        <Select
          value={indicator.hours}
          label="Period"
          options={periods.map((hours) => ({ value: hours, label: hours === 168 ? "7d" : `${hours}h`, hint: hours === 1 ? "Last hour" : hours === 168 ? "Last 7 days (168 hours)" : `Last ${hours} hours` }))}
          onChange={(hours) => onChange({ kind: indicator.kind, hours })}
        />
      )}
    </span>
  );
}
