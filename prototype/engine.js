// Zolva paper-trading engine (prototype).
//
// Runs one agent over hourly closes and returns its equity curve, trades and
// decision log. The real app will run this same logic once per hour on the
// server; a backtest is simply the same loop over past hours.
//
// Rules match docs/mvp-plan.md section 4:
//   Momentum:       buy when price > 48h average and up > 3% over 24h; sell when 3% below the average.
//   Mean reversion: buy when z score vs the 48h average < -2.5; sell when it is back to >= 0.5.
//   Dip hunter:     the mean reversion signal on every market, one position at a time; while it
//                   holds nothing it buys only the market with the lowest z score.
//   Spike fade:     the only short strategy (paper only): short when z > 2.5, one position at a
//                   time, the market with the highest z score; cover when z is back to <= -0.5.
//                   A short's stop is the price rising stopLossPct above entry; shorts pay a
//                   10% yearly borrow rate, charged hourly.
//   Dip + fade:     long and short at once (perps, paper only): one long slot (the lowest z under
//                   -2.5, out at z >= 0.5) and one short slot (the highest z over 2.5, out at
//                   z <= -0.5), no long while down more than 5% over 7 days, no short while up
//                   more than 5%. Needs 168 hours of history.
//   Bounce short:   short only (perps, paper only), one position at a time: the market with the deepest
//                   7 day fall (more than 5% down) once its z score is back to 0.5 to 2.5, unless it rose
//                   more than 1.5% in the last 24 hours; cover at z <= -0.5. Needs 168 hours of history.
//
// Thresholds were tuned on 30 days of real data (2026-10-15). Faster settings
// (24h average, 1% entry) traded 100+ times a month and lost to the 0.5% cost.
//   Stop loss checked every hour against the average entry price (cost included).
//   Every fill pays 0.5% (fees + slippage).
(function (root) {
  "use strict";

  const COST_RATE = 0.005;
  const WARMUP_HOURS = 48;
  const SHORT_BORROW_APR = 0.1;
  // Perps (Lighter on Robinhood Chain, paper only): 0.05% per fill, and hourly funding
  // instead of the borrow rate, paid by the position itself (docs/perps-research.md).
  const PERPS_COST_RATE = 0.0005;
  // Dip + fade's trend filter: 7 days back, 5% either way.
  const TREND_HOURS = 168;
  const TREND_LIMIT = 0.05;
  // Bounce short: 7 day downtrend gate, bounce window in z, and the 24 hour reversal guard.
  const BOUNCE_ENTRY_Z = 0.5;
  const BOUNCE_MAX_ENTRY_Z = 2.5;
  const BOUNCE_EXIT_Z = -0.5;
  const BOUNCE_FAST_HOURS = 24;
  const BOUNCE_FAST_MAX = 0.015;
  // Lab portfolio leverage cap (AgentParams.portfolio in lib/engine/engine.ts).
  const PORTFOLIO_MAX_LEVERAGE = 3;
  // Share of the margin a leveraged short may lose before it is liquidated.
  const LIQUIDATION_LOSS = 0.95;
  // Volatility sizing (custom rules only): resize once a day when more than 25% off the wanted size.
  const RESIZE_BAND = 0.25;
  // Lab structure setup (lib/engine/structure.ts): stop 0.1% beyond the sweep, risk 0.5% to 10%, 400 hours replayed.
  const STOP_BUFFER = 0.001;
  const MIN_RISK = 0.005;
  const MAX_RISK = 0.1;
  const STRUCTURE_REPLAY_HOURS = 400;

  const STRATEGIES = {
    momentum: {
      label: "Momentum",
      decide(window, price, hasPosition) {
        const average = mean(window.slice(-48));
        const change24h = price / window[window.length - 25] - 1;
        const indicators = { average48h: average, change24h };
        const pct = formatPercent(change24h);
        const gap = formatPercent(price / average - 1);
        if (!hasPosition && price > average && change24h > 0.03) {
          return { action: "buy", indicators, reasoning: `Up ${pct} in 24h and ${gap} above the 48h average. Strong trend, buying.` };
        }
        if (hasPosition && price < average * 0.97) {
          return { action: "sell", indicators, reasoning: `Dropped to ${gap} versus the 48h average. Trend is broken, selling.` };
        }
        return {
          action: "hold",
          indicators,
          reasoning: hasPosition
            ? `Trend intact (${gap} versus the 48h average). Holding.`
            : `No strong trend (${pct} in 24h). Waiting.`,
        };
      },
    },
    mean_reversion: {
      label: "Mean reversion",
      decide(window, price, hasPosition) {
        const recent = window.slice(-48);
        const average = mean(recent);
        const deviation = standardDeviation(recent, average);
        const zScore = deviation > 0 ? (price - average) / deviation : 0;
        const indicators = { average48h: average, zScore };
        const z = zScore.toFixed(2);
        if (!hasPosition && zScore < -2.5) {
          return { action: "buy", indicators, reasoning: `Price is unusually far below its 48h average (z ${z}). Buying the dip.` };
        }
        if (hasPosition && zScore >= 0.5) {
          return { action: "sell", indicators, reasoning: `Price is back above its 48h average (z ${z}). Taking the rebound.` };
        }
        return {
          action: "hold",
          indicators,
          reasoning: hasPosition
            ? `Still below the 48h average (z ${z}). Waiting for the rebound.`
            : `Price is within the normal range (z ${z}). Waiting for a dip.`,
        };
      },
    },
  };
  STRATEGIES.dip_hunter = { label: "Dip hunter", decide: STRATEGIES.mean_reversion.decide };
  STRATEGIES.spike_fade = {
    label: "Spike fade",
    decide(window, price, isShort) {
      const recent = window.slice(-48);
      const average = mean(recent);
      const deviation = standardDeviation(recent, average);
      const zScore = deviation > 0 ? (price - average) / deviation : 0;
      const indicators = { average48h: average, zScore };
      const z = zScore.toFixed(2);
      if (!isShort && zScore > 2.5) {
        return { action: "short", indicators, reasoning: `Price is unusually far above its 48h average (z ${z}). Shorting the spike.` };
      }
      if (isShort && zScore <= -0.5) {
        return { action: "cover", indicators, reasoning: `Price is back below its 48h average (z ${z}). Covering the short.` };
      }
      return {
        action: "hold",
        indicators,
        reasoning: isShort ? `Still above the level to cover (z ${z}). Staying short.` : `Price is within the normal range (z ${z}). Waiting for a spike.`,
      };
    },
  };

  // held: null, "long" or "short" (the position in this market).
  STRATEGIES.dip_fade = {
    label: "Dip + fade",
    decide(window, price, held) {
      const trend = price / window[window.length - 1 - TREND_HOURS] - 1;
      if (held === "long") {
        const signal = STRATEGIES.mean_reversion.decide(window, price, true);
        return { ...signal, indicators: { ...signal.indicators, trend7d: trend } };
      }
      if (held === "short") {
        const signal = STRATEGIES.spike_fade.decide(window, price, true);
        return { ...signal, indicators: { ...signal.indicators, trend7d: trend } };
      }
      const dip = STRATEGIES.mean_reversion.decide(window, price, false);
      const spike = STRATEGIES.spike_fade.decide(window, price, false);
      const indicators = { ...dip.indicators, trend7d: trend };
      const week = formatPercent(trend);
      if (dip.action === "buy") {
        return trend >= -TREND_LIMIT
          ? { ...dip, indicators }
          : { action: "hold", indicators, reasoning: `${dip.reasoning.replace(" Buying the dip.", "")} But it is ${week} over 7 days: no long against the trend.` };
      }
      if (spike.action === "short") {
        return trend <= TREND_LIMIT
          ? { ...spike, indicators }
          : { action: "hold", indicators, reasoning: `${spike.reasoning.replace(" Shorting the spike.", "")} But it is ${week} over 7 days: no short against the trend.` };
      }
      return { action: "hold", indicators, reasoning: `Price is within the normal range (z ${dip.indicators.zScore.toFixed(2)}). Waiting for a dip or a spike.` };
    },
  };

  STRATEGIES.bounce_short = {
    label: "Bounce short",
    decide(window, price, isShort) {
      const recent = window.slice(-48);
      const average = mean(recent);
      const deviation = standardDeviation(recent, average);
      const zScore = deviation > 0 ? (price - average) / deviation : 0;
      const trend = price / window[window.length - 1 - TREND_HOURS] - 1;
      const fast = price / window[window.length - 1 - BOUNCE_FAST_HOURS] - 1;
      const indicators = { average48h: average, zScore, trend7d: trend, change24h: fast };
      const z = zScore.toFixed(2);
      if (isShort) {
        return zScore <= BOUNCE_EXIT_Z
          ? { action: "cover", indicators, reasoning: `Price is back below its 48h average (z ${z}). Covering the short.` }
          : { action: "hold", indicators, reasoning: `Still above the level to cover (z ${z}). Staying short.` };
      }
      if (trend > -TREND_LIMIT) {
        return { action: "hold", indicators, reasoning: `Only ${formatPercent(trend)} over 7 days: no downtrend to short. Waiting.` };
      }
      if (zScore < BOUNCE_ENTRY_Z || zScore > BOUNCE_MAX_ENTRY_Z) {
        return { action: "hold", indicators, reasoning: `Down ${formatPercent(trend)} over 7 days, price at z ${z}. Waiting for a bounce.` };
      }
      if (fast > BOUNCE_FAST_MAX) {
        return { action: "hold", indicators, reasoning: `Bouncing (z ${z}) but already ${formatPercent(fast)} in 24h: a possible reversal, not shorting.` };
      }
      return { action: "short", indicators, reasoning: `Down ${formatPercent(trend)} over 7 days and bouncing to z ${z}. Shorting the bounce.` };
    },
  };

  /**
   * @param {object} options
   * @param {{symbol: string, closes: (number|null)[]}[]} options.tokens  aligned hourly closes
   * @param {"momentum"|"mean_reversion"|"dip_hunter"|"spike_fade"|"dip_fade"|"bounce_short"|"custom"} options.strategy
   * @param {number} options.capital            starting virtual USD
   * @param {number} options.maxPositionPct     max share of equity per token, 0 to 100
   * @param {number} options.stopLossPct        stop distance below entry, 0 to 100
   * @param {number} options.fromIndex          first hour the agent may act on
   * @param {number} [options.toIndex]          last hour (inclusive), defaults to the latest
   * @param {"dex"|"perps"} [options.venue]      perps: PERPS_COST_RATE and each token's funding
   *                                             (token.funding, signed fraction per hour, positive: longs pay; token.openInterest, coins per hour, for oiChange)
   * @param {{kind: "volTarget", targetPct: number, hours: number}} [options.sizing]  custom rules only:
   *                                             buy equity x min(max %, target / realised volatility), and
   *                                             resize once a day (00:00 UTC) when more than 25% off
   * @param {number[]} [options.times]           hour start per index (unix seconds), default index x 3600
   * @param {number} [options.costScale]         multiplies the cost per fill (2 = double costs), default 1
   * @param {{buys: number, everyHours: number, startTs: number}} [options.dca]  strategy "dca" only: buy cash / buys left,
   *                                             split equally across its markets, at startTs and every everyHours
   *                                             after, `buys` times; never sells (no stop loss, no max position)
   */
  function simulate(options) {
    const perps = options.venue === "perps";
    const cost = (perps ? PERPS_COST_RATE : COST_RATE) * (options.costScale ?? 1);
    // "custom" runs the user's rules (options.rules); the presets keep their own code.
    const custom = options.strategy === "custom";
    const strategy = STRATEGIES[options.strategy];
    const sizing = custom ? options.sizing : undefined;
    // Lab structure setup (custom rules on perps; AgentParams.structure in lib/engine/engine.ts): entries only on the
    // setup's trigger with the side's rule group met (the trend filter); exits at the trade's own stop or take
    // profit within the hour (token.high / token.low), or the rules' max holding time.
    const structure = custom && perps ? options.structure : undefined;
    const baseWarmup = custom ? rulesLookback(options.rules) : options.strategy === "dip_fade" || options.strategy === "bounce_short" ? TREND_HOURS : WARMUP_HOURS;
    // One decision's look-back; a structure agent replays STRUCTURE_REPLAY_HOURS hours, each with that look-back.
    const decisionWarmup = sizing ? Math.max(baseWarmup, sizing.hours + 1) : baseWarmup;
    const warmup = structure ? decisionWarmup + STRUCTURE_REPLAY_HOURS : decisionWarmup;
    const lastIndex = options.toIndex ?? options.tokens[0].closes.length - 1;
    const maxShare = options.maxPositionPct / 100;
    const stopDistance = options.stopLossPct / 100;
    // Leverage (perps only: bounce short's shorts, custom rules' longs and shorts): a position of leverage x the margin put in,
    // stopped at the stop or liquidated earlier at LIQUIDATION_LOSS of the margin.
    // Lab portfolio (custom rules + volatility sizing on perps): equal sleeves, every position margined
    // at `leverage` x its margin, longs and shorts. See AgentParams.portfolio in lib/engine/engine.ts.
    const portfolio = custom && sizing && perps ? options.portfolio : undefined;
    const leverage = portfolio
      ? Math.min(PORTFOLIO_MAX_LEVERAGE, Math.max(1, portfolio.leverage))
      : (options.strategy === "bounce_short" || custom) && perps
        ? Math.max(1, options.leverage || 1)
        : 1;
    const sleeves = portfolio ? Math.max(1, options.tokens.length) : 1;
    const targetShare = (window) => {
      const wanted = wantedShare(sizing, window, maxShare);
      return { share: wanted.share / sleeves, volatility: wanted.volatility };
    };
    const leveredStop = Math.min(stopDistance, LIQUIDATION_LOSS / leverage);

    let cash = options.capital;
    const positions = {}; // symbol -> { quantity, entryPrice, openedIndex, side? "short" }
    const trades = [];
    const runs = [];

    for (let index = options.fromIndex; index <= lastIndex; index++) {
      const prices = {};
      for (const token of options.tokens) prices[token.symbol] = token.closes[index];
      const equityBefore = equityAt(cash, positions, prices);
      const hourTime = options.times ? options.times[index] : index * 3600;
      if (options.strategy === "dca") {
        cash = dcaHour(options.dca, options.tokens, positions, prices, cash, index, hourTime, cost, trades);
        runs.push({ index, equity: equityAt(cash, positions, prices), cash, decisions: [] });
        continue;
      }
      const resizeHour = sizing !== undefined && hourTime % 86400 === 0;
      const decisions = [];
      // One position strategies: decided from the positions held at the start of the hour.
      // Dip + fade has one slot per side.
      const held = Object.values(positions);
      const holdsAny = held.length > 0;
      const holdsLong = held.some((position) => position.side !== "short");
      const holdsShort = held.some((position) => position.side === "short");
      const dipFade = options.strategy === "dip_fade";
      const deepestDip =
        (options.strategy === "dip_hunter" && !holdsAny) || (dipFade && !holdsLong) ? findExtreme(options.strategy, "buy", options.tokens, positions, index, warmup) : null;
      const shortOnly = options.strategy === "spike_fade" || options.strategy === "bounce_short";
      const strongestSpike =
        (shortOnly && !holdsAny) || (dipFade && !holdsShort) ? findExtreme(options.strategy, "short", options.tokens, positions, index, warmup) : null;

      // Borrow cost on shorts, for the hour that just passed, paid from the short's locked cash
      // (free cash may not go below zero): a lower entry lowers the short's value by the fee.
      // Perps pay or receive funding the same way: a long's quantity shrinks by the payment, a
      // short's entry moves by half of it.
      for (const token of options.tokens) {
        const position = positions[token.symbol];
        const price = prices[token.symbol];
        if (!position || price == null) continue;
        if (perps) {
          const rate = (token.funding && token.funding[index]) || 0;
          if (rate === 0) continue;
          positions[token.symbol] =
            position.margin !== undefined
              ? { ...position, margin: position.margin + (position.side === "short" ? 1 : -1) * position.quantity * price * rate }
              : position.side === "short"
                ? { ...position, entryPrice: position.entryPrice + (price * rate) / 2 }
                : { ...position, quantity: position.quantity * (1 - rate) };
        } else if (position.side === "short") {
          const fee = (position.quantity * price * SHORT_BORROW_APR) / (365 * 24);
          positions[token.symbol] = { ...position, entryPrice: position.entryPrice - fee / (2 * position.quantity) };
        }
      }

      for (const token of options.tokens) {
        const price = prices[token.symbol];
        let position = positions[token.symbol];
        const window = token.closes.slice(Math.max(0, index - warmup), index + 1);

        if (price == null || window.length <= warmup || window.some((value) => value == null)) {
          decisions.push({ symbol: token.symbol, action: "hold", reasoning: "Not enough price history yet. Waiting." });
          continue;
        }

        // Structure agents: replay the setup (lib/engine/structure.ts). A position the replay opened at its entry hour
        // exits with the replay (stop, take profit, holding time), and the same hour may open the next trade.
        const bars = structure && token.high && token.low ? { high: token.high, low: token.low, close: token.closes } : null;
        const replay = structure && bars ? replayStructure(bars, structure, index, structureFilter(options.rules, token, decisionWarmup, sizing), options.rules.maxHoldHours || null) : null;
        let exited = null;
        if (replay && position) {
          const isShort = position.side === "short";
          const trade = replay.openBefore;
          const tracked = trade && trade.opened === position.openedIndex && (trade.side === "short") === isShort;
          if (tracked && replay.exit) {
            const exitPrice = replay.exit.price;
            cash += isShort ? cover(trades, index, token.symbol, position, exitPrice, replay.exit.reason, cost) : sell(trades, index, token.symbol, position, exitPrice, replay.exit.reason, cost);
            delete positions[token.symbol];
            exited = isShort ? "cover" : "sell";
            position = undefined;
          }
        }

        if (position && position.side === "short" && price >= (position.stopPrice ?? position.entryPrice) * (1 + (position.margin !== undefined ? leveredStop : stopDistance))) {
          cash += cover(trades, index, token.symbol, position, price, "stop_loss", cost);
          delete positions[token.symbol];
          const liquidated = position.margin !== undefined && LIQUIDATION_LOSS / leverage < stopDistance;
          decisions.push({
            symbol: token.symbol,
            action: "cover",
            reasoning: liquidated
              ? `Liquidated: ${formatPercent(price / position.entryPrice - 1)} above the short entry at ${leverage}x. Covering everything.`
              : `Stop loss hit: ${formatPercent(price / position.entryPrice - 1)} above the short entry. Covering everything.`,
          });
          continue;
        }

        if (position && position.side !== "short" && price <= (position.stopPrice ?? position.entryPrice) * (1 - (position.margin !== undefined ? leveredStop : stopDistance))) {
          cash += sell(trades, index, token.symbol, position, price, "stop_loss", cost);
          delete positions[token.symbol];
          const liquidated = position.margin !== undefined && LIQUIDATION_LOSS / leverage < stopDistance;
          decisions.push({
            symbol: token.symbol,
            action: "sell",
            reasoning: liquidated
              ? `Liquidated: ${formatPercent(price / position.entryPrice - 1)} from the long entry at ${leverage}x. Selling everything.`
              : `Stop loss hit: ${formatPercent(price / (position.stopPrice ?? position.entryPrice) - 1)} from entry. Selling everything.`,
          });
          continue;
        }

        // Custom exits that do not depend on indicators: take profit and max holding time. A short's
        // take profit is the price this far below its first entry; it is covered, not sold.
        if (custom && position && position.side === "short") {
          const takeProfit = options.rules.takeProfitPct;
          const maxHold = options.rules.maxHoldHours;
          const base = position.stopPrice ?? position.entryPrice;
          if (takeProfit && price <= base * (1 - takeProfit / 100)) {
            cash += cover(trades, index, token.symbol, position, price, "take_profit", cost);
            delete positions[token.symbol];
            decisions.push({ symbol: token.symbol, action: "cover", reasoning: `Take profit hit: ${formatPercent(price / base - 1)} from the short entry. Covering everything.` });
            continue;
          }
          if (maxHold && index - position.openedIndex >= maxHold) {
            cash += cover(trades, index, token.symbol, position, price, "max_hold", cost);
            delete positions[token.symbol];
            decisions.push({ symbol: token.symbol, action: "cover", reasoning: `Held for ${maxHold} hours, the maximum. Covering.` });
            continue;
          }
        }
        if (custom && position && position.side !== "short") {
          const takeProfit = options.rules.takeProfitPct;
          const maxHold = options.rules.maxHoldHours;
          if (takeProfit && price >= position.entryPrice * (1 + takeProfit / 100)) {
            cash += sell(trades, index, token.symbol, position, price, "take_profit", cost);
            delete positions[token.symbol];
            decisions.push({ symbol: token.symbol, action: "sell", reasoning: `Take profit hit: ${formatPercent(price / position.entryPrice - 1)} from entry. Selling everything.` });
            continue;
          }
          if (maxHold && index - position.openedIndex >= maxHold) {
            cash += sell(trades, index, token.symbol, position, price, "max_hold", cost);
            delete positions[token.symbol];
            decisions.push({ symbol: token.symbol, action: "sell", reasoning: `Held for ${maxHold} hours, the maximum. Selling.` });
            continue;
          }
        }

        const ruleInputs = {
          funding: token.funding ? token.funding.slice(Math.max(0, index - warmup), index + 1) : undefined,
          openInterest: token.openInterest ? token.openInterest.slice(Math.max(0, index - warmup), index + 1) : undefined,
        };
        const decision = structure
          ? structureDecision(replay, position)
          : custom
          ? evaluateRules(options.rules, window, position ? (position.side === "short" ? "short" : true) : false, {
              funding: token.funding ? token.funding.slice(Math.max(0, index - warmup), index + 1) : undefined,
              openInterest: token.openInterest ? token.openInterest.slice(Math.max(0, index - warmup), index + 1) : undefined,
            })
          : dipFade
            ? strategy.decide(window, price, position ? (position.side === "short" ? "short" : "long") : null)
            : strategy.decide(window, price, Boolean(position));
        if (structure && exited && decision.action === "hold") {
          decisions.push({ symbol: token.symbol, action: exited, reasoning: "Structure exit." });
          continue;
        }
        if (decision.action === "buy" && (options.strategy === "dip_hunter" || dipFade) && token.symbol !== deepestDip) {
          const reasoning = dipFade && holdsLong
            ? `${decision.reasoning.replace(" Buying the dip.", "")} Already long another market: one long at a time.`
            : !dipFade && holdsAny
            ? `${decision.reasoning.replace(" Buying the dip.", "")} Already holding another market: one position at a time.`
            : `${decision.reasoning.replace(" Buying the dip.", "")} Another market dipped deeper: buying that one instead.`;
          decisions.push({ symbol: token.symbol, action: "hold", reasoning, indicators: decision.indicators });
          continue;
        }
        if (decision.action === "short" && !custom && token.symbol !== strongestSpike) {
          const base = decision.reasoning.replace(/ Shorting the (spike|bounce)\./, "");
          const reasoning = dipFade && holdsShort
            ? `${base} Already short another market: one short at a time.`
            : !dipFade && holdsAny
            ? `${base} Already in another market: one position at a time.`
            : options.strategy === "bounce_short"
            ? `${base} Another market fell further over 7 days: shorting that one instead.`
            : `${base} Another market spiked higher: shorting that one instead.`;
          decisions.push({ symbol: token.symbol, action: "hold", reasoning, indicators: decision.indicators });
          continue;
        }
        if (decision.action === "short") {
          const shortShare = sizing ? targetShare(window).share : maxShare;
          const notional = Math.min(cash, equityBefore * shortShare);
          if (notional < 1) {
            decisions.push({ symbol: token.symbol, action: "hold", reasoning: "Signal to short, but no cash left for the collateral. Holding." });
            continue;
          }
          cash -= notional;
          if (leverage > 1 || portfolio) {
            // The position is leverage x the margin put in; the opening cost is charged on the whole position.
            const exposure = notional * leverage;
            const quantity = exposure / price;
            positions[token.symbol] = { quantity, entryPrice: price, openedIndex: index, side: "short", margin: notional - exposure * cost, ...(portfolio ? { stopPrice: price } : {}) };
            trades.push({ index, symbol: token.symbol, side: "short", quantity, price, costUsd: exposure * cost, reason: "signal" });
          } else {
            const quantity = (notional * (1 - cost)) / price;
            // Lab short rules keep their stop at this price even after funding or a resize moves the entry.
            positions[token.symbol] = { quantity, entryPrice: price, openedIndex: index, side: "short", ...(custom ? { stopPrice: price } : {}) };
            trades.push({ index, symbol: token.symbol, side: "short", quantity, price, costUsd: notional * cost, reason: "signal" });
          }
        } else if (decision.action === "cover") {
          cash += cover(trades, index, token.symbol, position, price, "signal", cost);
          delete positions[token.symbol];
        } else if (decision.action === "buy") {
          const share = sizing ? targetShare(window).share : maxShare;
          const notional = Math.min(cash, equityBefore * share);
          if (notional < 1) {
            decisions.push({ symbol: token.symbol, action: "hold", reasoning: "Signal to buy, but no cash left. Holding." });
            continue;
          }
          cash -= notional;
          if (portfolio || leverage > 1) {
            const exposure = notional * leverage;
            const quantity = exposure / price;
            positions[token.symbol] = { quantity, entryPrice: price, openedIndex: index, margin: notional - exposure * cost, stopPrice: price };
            trades.push({ index, symbol: token.symbol, side: "buy", quantity, price, costUsd: exposure * cost, reason: "signal" });
          } else {
            const quantity = (notional * (1 - cost)) / price;
            // Entry price includes the cost, so stops and PnL measure what was actually paid.
            positions[token.symbol] = { quantity, entryPrice: notional / quantity, openedIndex: index };
            trades.push({ index, symbol: token.symbol, side: "buy", quantity, price, costUsd: notional * cost, reason: "signal" });
          }
        } else if (decision.action === "sell") {
          cash += sell(trades, index, token.symbol, position, price, "signal", cost);
          delete positions[token.symbol];
        }

        // Daily resize of a volatility sized position that is still open; the first entry price stays.
        const open = positions[token.symbol];
        // A portfolio sleeve is closed and reopened at its target at this price (equal-weight rebalance).
        if (resizeHour && portfolio && open && open.margin !== undefined) {
          const target = targetShare(window);
          const value = open.side === "short" ? shortValue(open, price) : longValue(open, price);
          const free = cash + value;
          const held = open.quantity * price;
          let margin = equityAt(cash, positions, prices) * target.share;
          if (margin * leverage > held) margin = Math.min(margin, (free + held * cost) / (1 + leverage * cost));
          const wanted = margin * leverage;
          if (wanted > 0 && Math.abs(held - wanted) > RESIZE_BAND * wanted) {
            const quantity = wanted / price;
            const change = Math.abs(quantity - open.quantity);
            const costUsd = change * price * cost;
            cash = free - margin - costUsd;
            const short = open.side === "short";
            positions[token.symbol] = { quantity, entryPrice: price, openedIndex: open.openedIndex, margin, stopPrice: open.stopPrice ?? open.entryPrice, ...(short ? { side: "short" } : {}) };
            const grows = quantity > open.quantity;
            const side = short ? (grows ? "short" : "cover") : grows ? "buy" : "sell";
            trades.push({ index, symbol: token.symbol, side, quantity: change, price, costUsd, reason: "resize", ...(grows ? {} : { entryPrice: open.entryPrice }) });
            decisions.push({ symbol: token.symbol, action: side, reasoning: `${decision.reasoning} Daily resize to ${(target.share * 100).toFixed(1)}% of equity at ${leverage}x.`, indicators: decision.indicators });
            continue;
          }
        }
        if (resizeHour && open && open.side !== "short" && open.margin === undefined) {
          const target = wantedShare(sizing, window, maxShare);
          const wanted = equityAt(cash, positions, prices) * target.share;
          const held = open.quantity * price;
          if (wanted > 0 && Math.abs(held - wanted) > RESIZE_BAND * wanted) {
            const why = `Daily resize: volatility is ${(target.volatility * 100).toFixed(0)}% a year, so the target is ${(target.share * 100).toFixed(1)}% of equity`;
            if (held < wanted) {
              const spend = Math.min(cash, wanted - held);
              if (spend >= 1) {
                const quantity = (spend * (1 - cost)) / price;
                cash -= spend;
                positions[token.symbol] = { ...open, quantity: open.quantity + quantity };
                trades.push({ index, symbol: token.symbol, side: "buy", quantity, price, costUsd: spend * cost, reason: "resize" });
                decisions.push({ symbol: token.symbol, action: "buy", reasoning: `${decision.reasoning} ${why}: buying $${spend.toFixed(2)} more.`, indicators: decision.indicators });
                continue;
              }
            } else {
              const quantity = (held - wanted) / price;
              const gross = quantity * price;
              cash += gross * (1 - cost);
              positions[token.symbol] = { ...open, quantity: open.quantity - quantity };
              trades.push({ index, symbol: token.symbol, side: "sell", quantity, price, costUsd: gross * cost, reason: "resize", entryPrice: open.entryPrice });
              decisions.push({ symbol: token.symbol, action: "sell", reasoning: `${decision.reasoning} ${why}: selling $${gross.toFixed(2)}.`, indicators: decision.indicators });
              continue;
            }
          }
        }
        // A short is resized by closing it and reopening at the wanted size at this price; the stop
        // stays at the first entry. Never more than the cash can carry, cost included.
        if (resizeHour && open && open.side === "short" && open.margin === undefined) {
          const target = wantedShare(sizing, window, maxShare);
          const free = cash + shortValue(open, price);
          const held = open.quantity * price;
          const wanted = Math.min(equityAt(cash, positions, prices) * target.share, (free + held * cost) / (1 + cost));
          if (wanted > 0 && Math.abs(held - wanted) > RESIZE_BAND * wanted) {
            const why = `Daily resize: volatility is ${(target.volatility * 100).toFixed(0)}% a year, so the target is ${(target.share * 100).toFixed(1)}% of equity`;
            const quantity = wanted / price;
            const change = Math.abs(quantity - open.quantity);
            const costUsd = change * price * cost;
            cash = free - wanted - costUsd;
            positions[token.symbol] = { quantity, entryPrice: price, openedIndex: open.openedIndex, side: "short", stopPrice: open.stopPrice ?? open.entryPrice };
            if (quantity > open.quantity) {
              trades.push({ index, symbol: token.symbol, side: "short", quantity: change, price, costUsd, reason: "resize" });
              decisions.push({ symbol: token.symbol, action: "short", reasoning: `${decision.reasoning} ${why}: shorting $${(change * price).toFixed(2)} more.`, indicators: decision.indicators });
            } else {
              trades.push({ index, symbol: token.symbol, side: "cover", quantity: change, price, costUsd, reason: "resize", entryPrice: open.entryPrice });
              decisions.push({ symbol: token.symbol, action: "cover", reasoning: `${decision.reasoning} ${why}: covering $${(change * price).toFixed(2)}.`, indicators: decision.indicators });
            }
            continue;
          }
        }
        decisions.push({ symbol: token.symbol, action: decision.action, reasoning: decision.reasoning, indicators: decision.indicators });
      }

      runs.push({ index, equity: equityAt(cash, positions, prices), cash, decisions });
    }

    const equities = runs.map((run) => run.equity);
    const finalEquity = equities[equities.length - 1] ?? options.capital;
    const closedTrades = pairRoundTrips(trades, cost);
    return {
      runs,
      trades,
      positions,
      cash,
      finalEquity,
      returnPct: (finalEquity / options.capital - 1) * 100,
      maxDrawdownPct: maxDrawdown(equities) * 100,
      winRatePct: closedTrades.length ? (closedTrades.filter((profit) => profit > 0).length / closedTrades.length) * 100 : null,
      roundTrips: closedTrades.length,
    };
  }

  /** One DCA hour: on schedule, buy cash / buys left split across all markets (unpriced ones keep theirs in cash). Returns the new cash. */
  function dcaHour(plan, tokens, positions, prices, cash, index, hourTime, cost, trades) {
    const every = plan.everyHours * 3600;
    const done = hourTime < plan.startTs ? 0 : Math.floor((hourTime - plan.startTs) / every);
    const scheduled = hourTime >= plan.startTs && (hourTime - plan.startTs) % every === 0 && done < plan.buys;
    if (!scheduled) return cash;
    const priced = tokens.filter((token) => prices[token.symbol] != null);
    if (!priced.length) return cash;
    const share = cash / (plan.buys - done) / tokens.length;
    if (share < 1) return cash;
    for (const token of priced) {
      const price = prices[token.symbol];
      const quantity = (share * (1 - cost)) / price;
      const position = positions[token.symbol];
      cash -= share;
      positions[token.symbol] = position
        ? { ...position, quantity: position.quantity + quantity, entryPrice: (position.quantity * position.entryPrice + share) / (position.quantity + quantity) }
        : { quantity, entryPrice: share / quantity, openedIndex: index };
      trades.push({ index, symbol: token.symbol, side: "buy", quantity, price, costUsd: share * cost, reason: "signal" });
    }
    return cash;
  }

  /**
   * The one market a one-position strategy may enter this hour, among those not held: for a
   * buy the lowest z score below the entry level (dip hunter, dip + fade's long), for a short
   * the highest above it (spike fade, dip + fade's short).
   */
  function findExtreme(strategyKey, entry, tokens, positions, index, warmup) {
    const sign = entry === "buy" ? 1 : -1;
    let best = null;
    for (const token of tokens) {
      if (positions[token.symbol]) continue;
      const price = token.closes[index];
      const window = token.closes.slice(Math.max(0, index - warmup), index + 1);
      if (price == null || window.length <= warmup || window.some((value) => value == null)) continue;
      const decision = STRATEGIES[strategyKey].decide(window, price, strategyKey === "dip_fade" ? null : false);
      // Bounce short enters the market with the deepest 7 day fall; the others rank on the z score.
      const score = strategyKey === "bounce_short" ? decision.indicators.trend7d : sign * decision.indicators.zScore;
      if (decision.action === entry && (!best || score < best.score)) best = { symbol: token.symbol, score };
    }
    return best ? best.symbol : null;
  }

  /** Equal-weight buy and hold of the same tokens, for comparison. */
  function buyAndHold(tokens, capital, fromIndex, toIndex) {
    const last = toIndex ?? tokens[0].closes.length - 1;
    const share = capital / tokens.length;
    const curve = [];
    for (let index = fromIndex; index <= last; index++) {
      let equity = 0;
      for (const token of tokens) {
        const start = token.closes[fromIndex];
        const now = token.closes[index];
        equity += start && now ? share * (1 - COST_RATE) * (now / start) : share;
      }
      curve.push(equity);
    }
    return { curve, returnPct: (curve[curve.length - 1] / capital - 1) * 100 };
  }

  function sell(trades, index, symbol, position, price, reason, cost) {
    const gross = position.quantity * price;
    trades.push({ index, symbol, side: "sell", quantity: position.quantity, price, costUsd: gross * cost, reason, entryPrice: position.entryPrice });
    // A margined long (portfolio sleeve) returns its margin plus its gain, never below zero.
    return position.margin === undefined ? gross * (1 - cost) : Math.max(0, longValue(position, price) - gross * cost);
  }

  /** What an open long is worth: quantity x price, or a margined long's margin plus its gain (never below zero). */
  function longValue(position, price) {
    return position.margin === undefined ? position.quantity * price : Math.max(0, position.margin + position.quantity * (price - position.entryPrice));
  }

  /** Closes a short: returns the cash it locked plus its gain, minus the cost. */
  function cover(trades, index, symbol, position, price, reason, cost) {
    const gross = position.quantity * price;
    trades.push({ index, symbol, side: "cover", quantity: position.quantity, price, costUsd: gross * cost, reason, entryPrice: position.entryPrice });
    return Math.max(0, shortValue(position, price) - gross * cost);
  }

  /** What an open short is worth: the cash it locked plus its gain; a leveraged short cannot lose more than its margin. */
  function shortValue(position, price) {
    return position.margin === undefined
      ? position.quantity * (2 * position.entryPrice - price)
      : Math.max(0, position.margin + position.quantity * (position.entryPrice - price));
  }

  /** Annualised volatility of the last `hours` hourly log returns at the end of `window`. */
  function realisedVolatility(window, hours) {
    const closes = window.slice(-hours - 1);
    const returns = [];
    for (let i = 1; i < closes.length; i++) returns.push(Math.log(closes[i] / closes[i - 1]));
    const average = returns.reduce((sum, value) => sum + value, 0) / returns.length;
    const variance = returns.reduce((sum, value) => sum + value * value, 0) / returns.length - average * average;
    return Math.sqrt(Math.max(0, variance) * 8760);
  }

  /** Share of equity a volatility sized agent wants in one market, capped by the max position share. */
  function wantedShare(sizing, window, maxShare) {
    const volatility = realisedVolatility(window, sizing.hours);
    return { share: volatility > 0 ? Math.min(maxShare, sizing.targetPct / 100 / volatility) : maxShare, volatility };
  }

  // A resize is not a round trip: only full exits count toward the win rate.
  function pairRoundTrips(trades, cost) {
    return trades
      .filter((trade) => (trade.side === "sell" || trade.side === "cover") && trade.reason !== "resize")
      .map((trade) => (trade.side === "sell" ? trade.price * (1 - cost) - trade.entryPrice : trade.entryPrice - trade.price * (1 + cost)));
  }

  function equityAt(cash, positions, prices) {
    let equity = cash;
    for (const symbol in positions) {
      const position = positions[symbol];
      const price = prices[symbol] ?? position.entryPrice;
      // A short is worth the cash it locked plus its gain.
      equity += position.side === "short" ? shortValue(position, price) : longValue(position, price);
    }
    return equity;
  }

  function maxDrawdown(values) {
    let peak = -Infinity;
    let worst = 0;
    for (const value of values) {
      peak = Math.max(peak, value);
      worst = Math.max(worst, (peak - value) / peak);
    }
    return worst;
  }

  function mean(values) {
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  }

  function standardDeviation(values, average) {
    return Math.sqrt(values.reduce((sum, value) => sum + (value - average) ** 2, 0) / values.length);
  }

  function formatPercent(fraction) {
    const value = (fraction * 100).toFixed(1);
    return `${fraction >= 0 ? "+" : ""}${value}%`;
  }

  // -------------------------------------------------------------------------
  // Lab structure setup: liquidity sweep + change of character (lib/engine/structure.ts has the full description)
  // -------------------------------------------------------------------------

  /**
   * Replays the setup over bars from..to (inclusive), starting flat with nothing known, and returns what happened at
   * bar `to`: the trade open when it started (openBefore), its exit, the trade opened at its close (entry).
   */
  function replayStructure(bars, setup, to, mayTrade, maxHoldHours) {
    const from = Math.max(0, to - STRUCTURE_REPLAY_HOURS);
    const n = setup.swingBars;
    const known = (i) => i >= 0 && bars.high[i] != null && bars.low[i] != null && bars.close[i] != null;
    let lastHigh = null;
    let lastLow = null;
    let long = null;
    let short = null;
    let trade = null;
    const result = { openBefore: null, exit: null, entry: null };
    for (let i = from; i <= to; i++) {
      const last = i === to;
      if (last) result.openBefore = trade;
      if (!known(i) || !known(i - 1)) {
        trade = null;
        long = null;
        short = null;
        continue;
      }
      const k = i - n;
      if (k - n >= from) {
        let isHigh = true;
        let isLow = true;
        for (let j = 1; j <= n; j++) {
          if (!known(k - j) || !known(k + j) || !known(k)) {
            isHigh = false;
            isLow = false;
            break;
          }
          if (!(bars.high[k] > bars.high[k - j] && bars.high[k] >= bars.high[k + j])) isHigh = false;
          if (!(bars.low[k] < bars.low[k - j] && bars.low[k] <= bars.low[k + j])) isLow = false;
        }
        if (isHigh) lastHigh = bars.high[k];
        if (isLow) lastLow = bars.low[k];
      }
      const high = bars.high[i];
      const low = bars.low[i];
      const close = bars.close[i];
      const previous = bars.close[i - 1];
      if (trade) {
        let exit = null;
        if (trade.side === "long") {
          if (low <= trade.stop) exit = { reason: "stop_loss", price: Math.min(trade.stop, previous) };
          else if (high >= trade.takeProfit) exit = { reason: "take_profit", price: trade.takeProfit };
        } else {
          if (high >= trade.stop) exit = { reason: "stop_loss", price: Math.max(trade.stop, previous) };
          else if (low <= trade.takeProfit) exit = { reason: "take_profit", price: trade.takeProfit };
        }
        if (!exit && maxHoldHours !== null && i - trade.opened >= maxHoldHours) exit = { reason: "max_hold", price: close };
        if (exit) {
          if (last) result.exit = exit;
          trade = null;
        }
      }
      if (lastLow !== null && lastHigh !== null && low < lastLow && close > lastLow && lastHigh > close) {
        long = long && i - long.at <= setup.setupHours ? { extreme: Math.min(long.extreme, low), level: long.level, at: long.at } : { extreme: low, level: lastHigh, at: i };
      }
      if (lastHigh !== null && lastLow !== null && high > lastHigh && close < lastHigh && lastLow < close) {
        short = short && i - short.at <= setup.setupHours ? { extreme: Math.max(short.extreme, high), level: short.level, at: short.at } : { extreme: high, level: lastLow, at: i };
      }
      if (long && (i - long.at > setup.setupHours || close < long.extreme)) long = null;
      if (short && (i - short.at > setup.setupHours || close > short.extreme)) short = null;
      if (trade || !mayTrade.ready(i)) continue;
      const tryEnter = (side, pending) => {
        if (!mayTrade.allows(i, side)) return false;
        const plan = tradePlan(side, pending.extreme, close, setup.takeProfitR);
        if (!plan) return false;
        trade = { side, opened: i, entry: close, stop: plan.stop, takeProfit: plan.takeProfit };
        if (last) result.entry = trade;
        return true;
      };
      if (long && close > long.level) {
        const used = long;
        long = null;
        if (tryEnter("long", used)) {
          short = null;
          continue;
        }
      }
      if (short && close < short.level) {
        const used = short;
        short = null;
        if (tryEnter("short", used)) long = null;
      }
    }
    return result;
  }

  /** Stop and take profit for a trigger entered at `price`, or null when the risk is outside 0.5% to 10%. */
  function tradePlan(side, extreme, price, takeProfitR) {
    const sign = side === "long" ? 1 : -1;
    const stop = side === "long" ? extreme * (1 - STOP_BUFFER) : extreme * (1 + STOP_BUFFER);
    const risk = sign * (price - stop);
    if (risk < MIN_RISK * price || risk > MAX_RISK * price) return null;
    return { stop, takeProfit: price + sign * takeProfitR * risk, risk };
  }

  /** The replay's trend filter for one token: ready (history and volatility known at bar t) and allows (the side's rule group). */
  function structureFilter(rules, token, lookback, sizing) {
    const windowAt = (t) => token.closes.slice(t - lookback, t + 1);
    const inputsAt = (t) => ({
      funding: token.funding ? token.funding.slice(Math.max(0, t - lookback), t + 1) : undefined,
      openInterest: token.openInterest ? token.openInterest.slice(Math.max(0, t - lookback), t + 1) : undefined,
    });
    return {
      ready(t) {
        if (t - lookback < 0) return false;
        const window = windowAt(t);
        if (window.some((value) => value == null)) return false;
        return !sizing || realisedVolatility(window, sizing.hours) > 0;
      },
      allows(t, side) {
        const group = side === "long" ? rules.entry : rules.shortEntry;
        if (!group) return false;
        if (!group.conditions.length) return true;
        const checks = group.conditions.map((condition) => checkCondition(condition, windowAt(t), inputsAt(t)));
        return group.join === "all" ? checks.every((check) => check.met) : checks.some((check) => check.met);
      },
    };
  }

  /** A structure agent's decision for one market this hour: the replay's entry while flat, otherwise a hold. */
  function structureDecision(replay, position) {
    if (!replay) return { action: "hold", reasoning: "No high and low for this hour. Waiting." };
    if (!position && replay.entry) return { action: replay.entry.side === "long" ? "buy" : "short", reasoning: "Structure trigger." };
    return { action: "hold", reasoning: position ? "Holding until the stop, take profit or max holding time." : "Waiting for a structure trigger." };
  }

  // -------------------------------------------------------------------------
  // Custom strategies: rules built in the Forge
  //
  // rules = {
  //   entry: { join: "all" | "any", conditions: Condition[] },   1 to 3 conditions
  //   exit:  { join: "all" | "any", conditions: Condition[] },   0 to 3 conditions
  //   takeProfitPct: number | null,   sell when this far above entry
  //   maxHoldHours:  number | null,   sell after this many hours
  // }
  // Condition = { left: Indicator, op: "above" | "below" | "crossesAbove" | "crossesBelow",
  //               right: Indicator (+ optional offsetPct) | { kind: "value", value } }
  // Price-like indicators compare with each other; the others compare with a number.
  // -------------------------------------------------------------------------

  const INDICATORS = {
    price: { label: "Price", unit: "price", periods: null },
    sma: { label: "Average", unit: "price", periods: [12, 24, 48, 72, 168] },
    high: { label: "Highest", unit: "price", periods: [12, 24, 48, 72, 168] },
    low: { label: "Lowest", unit: "price", periods: [12, 24, 48, 72, 168] },
    change: { label: "Change", unit: "pct", periods: [1, 4, 12, 24, 48, 72, 168] },
    zscore: { label: "Z score", unit: "z", periods: [24, 48, 72, 96] },
    rsi: { label: "RSI", unit: "rsi", periods: [14, 24] },
  };

  // Perps agents only: 7 day average perps funding (% a year). Lab only, never offered in the Studio: the open
  // interest change over `hours` (%).
  function indicatorMeta(kind) {
    if (kind === "funding7d") return { label: "7d funding", unit: "pct", periods: null };
    if (kind === "oiChange") return { label: "Open interest change", unit: "pct", periods: [168] };
    return INDICATORS[kind];
  }

  const OPERATORS = { above: "above", below: "below", crossesAbove: "crosses above", crossesBelow: "crosses below" };

  const RULE_TEMPLATES = {
    momentum: {
      entry: {
        join: "all",
        conditions: [
          { left: { kind: "price" }, op: "above", right: { kind: "sma", hours: 48 } },
          { left: { kind: "change", hours: 24 }, op: "above", right: { kind: "value", value: 3 } },
        ],
      },
      exit: { join: "any", conditions: [{ left: { kind: "price" }, op: "below", right: { kind: "sma", hours: 48, offsetPct: -3 } }] },
      takeProfitPct: null,
      maxHoldHours: null,
    },
    mean_reversion: {
      entry: { join: "all", conditions: [{ left: { kind: "zscore", hours: 48 }, op: "below", right: { kind: "value", value: -2.5 } }] },
      exit: { join: "any", conditions: [{ left: { kind: "zscore", hours: 48 }, op: "above", right: { kind: "value", value: 0.5 } }] },
      takeProfitPct: null,
      maxHoldHours: null,
    },
    // Checked on 30 days of real data: about 11 trades a month. A 24h version
    // traded 149 times and lost 36% to costs.
    breakout: {
      entry: { join: "all", conditions: [{ left: { kind: "price" }, op: "crossesAbove", right: { kind: "high", hours: 72 } }] },
      exit: { join: "any", conditions: [{ left: { kind: "price" }, op: "below", right: { kind: "sma", hours: 48, offsetPct: -2 } }] },
      takeProfitPct: 12,
      maxHoldHours: null,
    },
  };

  /** Hours of history the rules need (largest period, plus one hour for "crosses"). */
  function rulesLookback(rules) {
    let hours = 2;
    const groups = [rules.entry, rules.exit, rules.shortEntry, rules.shortExit].filter(Boolean);
    for (const condition of groups.flatMap((group) => group.conditions)) {
      const cross = condition.op === "crossesAbove" || condition.op === "crossesBelow" ? 1 : 0;
      for (const side of [condition.left, condition.right]) {
        if (side.hours) hours = Math.max(hours, side.hours + 1 + cross);
      }
    }
    return hours;
  }

  /**
   * Value of an indicator at the end of `window` (closes, oldest first). `inputs` holds the same
   * hours' Lab-only series: { funding, openInterest }.
   */
  function indicatorValue(indicator, window, inputs) {
    const funding = inputs && inputs.funding;
    const price = window[window.length - 1];
    const recent = (hours) => window.slice(-hours);
    switch (indicator.kind) {
      // Lab only: 7 day average perps funding, annualised, in percent (missing hours count as 0).
      case "funding7d":
        return ((funding || []).slice(-168).reduce((sum, rate) => sum + (rate || 0), 0) * 365 * 100) / 7;
      // Lab only: open interest change over indicator.hours, in percent; NaN (meets nothing) while
      // either end is not stored.
      case "oiChange": {
        const series = (inputs && inputs.openInterest) || [];
        const now = series[series.length - 1];
        const then = series[series.length - 1 - indicator.hours];
        return now != null && then != null && then > 0 && series.length > indicator.hours ? (now / then - 1) * 100 : NaN;
      }
      case "price":
        return price;
      case "sma":
        return mean(recent(indicator.hours));
      case "high":
        return Math.max(...window.slice(-indicator.hours - 1, -1));
      case "low":
        return Math.min(...window.slice(-indicator.hours - 1, -1));
      case "change":
        return (price / window[window.length - 1 - indicator.hours] - 1) * 100;
      case "zscore": {
        const values = recent(indicator.hours);
        const average = mean(values);
        const deviation = standardDeviation(values, average);
        return deviation > 0 ? (price - average) / deviation : 0;
      }
      case "rsi": {
        const values = window.slice(-indicator.hours - 1);
        let gains = 0;
        let losses = 0;
        for (let i = 1; i < values.length; i++) {
          const move = values[i] - values[i - 1];
          if (move > 0) gains += move;
          else losses -= move;
        }
        return losses === 0 ? 100 : 100 - 100 / (1 + gains / losses);
      }
      default:
        throw new Error(`Unknown indicator ${indicator.kind}`);
    }
  }

  function sideValue(side, window, inputs) {
    if (side.kind === "value") return side.value;
    return indicatorValue(side, window, inputs) * (1 + (side.offsetPct || 0) / 100);
  }

  function checkCondition(condition, window, inputs) {
    const left = sideValue(condition.left, window, inputs);
    const right = sideValue(condition.right, window, inputs);
    let met;
    if (condition.op === "above") met = left > right;
    else if (condition.op === "below") met = left < right;
    else {
      const previous = window.slice(0, -1);
      const previousInputs = {
        funding: inputs && inputs.funding ? inputs.funding.slice(0, -1) : undefined,
        openInterest: inputs && inputs.openInterest ? inputs.openInterest.slice(0, -1) : undefined,
      };
      const leftBefore = sideValue(condition.left, previous, previousInputs);
      const rightBefore = sideValue(condition.right, previous, previousInputs);
      met = condition.op === "crossesAbove" ? leftBefore <= rightBefore && left > right : leftBefore >= rightBefore && left < right;
    }
    return { met, text: describeCondition(condition, left, right) };
  }

  /** held: true while long, "short" while short (Lab perps rules), false while flat. */
  function evaluateRules(rules, window, held, inputs) {
    if (held === "short") {
      const cover = rules.shortExit;
      if (!cover || !cover.conditions.length) return { action: "hold", reasoning: "Holding the short until its stop loss." };
      const coverChecks = cover.conditions.map((condition) => checkCondition(condition, window, inputs));
      const coverMet = cover.join === "all" ? coverChecks.every((check) => check.met) : coverChecks.some((check) => check.met);
      return coverMet ? { action: "cover", reasoning: "Cover rule met. Covering." } : { action: "hold", reasoning: "Holding the short." };
    }
    const hasPosition = held === true;
    const group = hasPosition ? rules.exit : rules.entry;
    const shortsToo = !hasPosition && rules.shortEntry && rules.shortEntry.conditions.length > 0;
    if (!group.conditions.length && !shortsToo) {
      return { action: "hold", reasoning: "Holding until take profit, stop loss or max holding time." };
    }
    // A short only agent (perps) has no buy rules: flat, it only checks its short rules.
    if (!group.conditions.length) {
      const onlyShortChecks = rules.shortEntry.conditions.map((condition) => checkCondition(condition, window, inputs));
      const onlyShortMet = rules.shortEntry.join === "all" ? onlyShortChecks.every((check) => check.met) : onlyShortChecks.some((check) => check.met);
      return onlyShortMet ? { action: "short", reasoning: "Short rule met. Shorting." } : { action: "hold", reasoning: "Waiting for a short." };
    }
    const checks = group.conditions.map((condition) => checkCondition(condition, window, inputs));
    const met = group.join === "all" ? checks.every((check) => check.met) : checks.some((check) => check.met);
    if (met) {
      const reasons = checks.filter((check) => check.met).map((check) => check.text).join("; ");
      return hasPosition ? { action: "sell", reasoning: `Sell rule met: ${reasons}. Selling.` } : { action: "buy", reasoning: `Buy rule met: ${reasons}. Buying.` };
    }
    // Flat with Lab short rules: the long entry first, then the short entry.
    if (!hasPosition && rules.shortEntry && rules.shortEntry.conditions.length) {
      const shortChecks = rules.shortEntry.conditions.map((condition) => checkCondition(condition, window, inputs));
      const shortMet = rules.shortEntry.join === "all" ? shortChecks.every((check) => check.met) : shortChecks.some((check) => check.met);
      if (shortMet) return { action: "short", reasoning: "Short rule met. Shorting." };
    }
    const missing = checks.find((check) => !check.met);
    return {
      action: "hold",
      reasoning: hasPosition ? `Holding. Not yet: ${missing.text}.` : `Waiting. Not yet: ${missing.text}.`,
    };
  }

  /** "price $735.20 above 48h average $721.00", "24h change +1.2% above +3.0%". */
  function describeCondition(condition, leftValue, rightValue) {
    // A plain number is shown in the unit of the indicator it is compared with.
    const unit = indicatorMeta(condition.left.kind).unit;
    return `${describeSide(condition.left, leftValue, unit)} ${OPERATORS[condition.op]} ${describeSide(condition.right, rightValue, unit)}`;
  }

  function describeSide(side, value, unit) {
    if (side.kind === "value") return formatUnit(unit, value);
    const meta = indicatorMeta(side.kind);
    // funding7d carries hours 168 for the lookback only; its label already says 7d.
    const name = side.hours && side.kind !== "funding7d" ? `${side.hours}h ${meta.label.toLowerCase()}` : meta.label.toLowerCase();
    const offset = side.offsetPct ? ` ${side.offsetPct > 0 ? "+" : "−"}${Math.abs(side.offsetPct)}%` : "";
    return `${name}${offset} ${formatUnit(meta.unit, value)}`;
  }

  function formatUnit(unit, value) {
    if (unit === "price") return `$${value >= 10 ? value.toFixed(2) : value.toPrecision(4)}`;
    if (unit === "pct") return `${value >= 0 ? "+" : "−"}${Math.abs(value).toFixed(1)}%`;
    if (unit === "z") return value.toFixed(2);
    return value.toFixed(0);
  }

  /** Problems that stop a rule set from launching, in plain words. */
  function validateRules(rules) {
    const errors = [];
    if (!rules.entry.conditions.length) errors.push("Add at least one buy rule.");
    if (rules.entry.conditions.length > 3 || rules.exit.conditions.length > 3) errors.push("Use at most 3 rules per side.");
    if (!rules.exit.conditions.length && !rules.takeProfitPct && !rules.maxHoldHours) {
      errors.push("Add a sell rule, a take profit or a max holding time, or the agent only sells on its stop loss.");
    }
    for (const condition of [...rules.entry.conditions, ...rules.exit.conditions]) {
      if (condition.right.kind === "value" && !Number.isFinite(condition.right.value)) errors.push("Every number in a rule needs a value.");
    }
    return errors;
  }

  const api = {
    simulate,
    buyAndHold,
    STRATEGIES,
    COST_RATE,
    WARMUP_HOURS,
    INDICATORS,
    OPERATORS,
    RULE_TEMPLATES,
    rulesLookback,
    realisedVolatility,
    validateRules,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ZolvaEngine = api;
})(typeof window !== "undefined" ? window : globalThis);
