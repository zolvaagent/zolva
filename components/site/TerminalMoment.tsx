"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";

import { MOMENT_CANDLES, MOMENT_LONG, MOMENT_SHORT, MOMENT_TS } from "@/components/site/terminal-moment-data";

/**
 * Landing: one real hour of BTC-PERP, replayed. Candles arrive one by one, the 20:00 UTC candle on 22 December
 * jumps, time holds while the agents step in with their reasons, then the chart runs on. CSS does the drawing (each
 * element carries its own start time in `--at`); one animation frame loop keeps the price and clock in step.
 *
 * The data is fixed (terminal-moment-data.ts), so the section costs no database read. Plays each time it comes back
 * into view. With reduced motion the finished chart is simply there.
 */

/** Milliseconds: one candle, the big candle's climb, and how long time holds for the agents. */
const CANDLE_MS = 45;
const CLIMB_MS = 700;
const HOLD_MS = 3400;

const AXIS_WIDTH = 64;
const NOTE_WIDTH = 292;
/** Same breakpoint as the CSS: from here the notes sit on the chart, below it they stack under it. */
const WIDE_QUERY = "(min-width: 900px)";

const priceText = (value: number) => value.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const clockText = (ts: number) => {
  const date = new Date(ts * 1000);
  return `${date.getUTCDate()} Dec, ${String(date.getUTCHours()).padStart(2, "0")}:00 UTC`;
};
const at = (ms: number) => ({ "--at": `${ms}ms` }) as CSSProperties;

const LAST = MOMENT_CANDLES[MOMENT_CANDLES.length - 1];

function Reason({ text, start }: { text: string; start: number }) {
  return (
    <p>
      {text.split(" ").map((word, i) => (
        <span key={i} className="moment__word" style={at(start + i * 55)}>
          {word}{" "}
        </span>
      ))}
    </p>
  );
}

export function TerminalMoment() {
  const stageRef = useRef<HTMLDivElement>(null);
  const priceRef = useRef<HTMLElement>(null);
  const clockRef = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState<{ width: number; height: number; wide: boolean } | null>(null);
  const [run, setRun] = useState(0);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const observer = new ResizeObserver(() => setSize({ width: stage.clientWidth, height: stage.clientHeight, wide: window.matchMedia(WIDE_QUERY).matches }));
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  // Play when enough of the chart is on screen; play again only after it has fully left.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    let armed = true;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) armed = true;
        else if (armed && entry.intersectionRatio >= 0.45) {
          armed = false;
          setRun((value) => value + 1);
        }
      },
      { threshold: [0, 0.45] },
    );
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  const wide = size?.wide ?? false;
  const fullIndex = MOMENT_CANDLES.findIndex((candle) => candle[0] === MOMENT_TS);
  // Phones get fewer candles, so each one stays readable.
  const from = wide ? 0 : fullIndex - 18;
  const to = wide ? MOMENT_CANDLES.length : fullIndex + 24;

  // The price and clock in the bar follow the candle being drawn.
  const tick = useCallback(
    (elapsed: number) => {
      const candles = MOMENT_CANDLES.slice(from, to);
      const moment = fullIndex - from;
      const climbStart = moment * CANDLE_MS;
      const resume = climbStart + CLIMB_MS + HOLD_MS;
      let index: number;
      let price: number;
      if (elapsed < climbStart) {
        index = Math.floor(elapsed / CANDLE_MS);
        price = candles[index][4];
      } else if (elapsed < resume) {
        const climbed = Math.min(1, (elapsed - climbStart) / CLIMB_MS);
        const [, open, , , close] = candles[moment];
        index = moment;
        price = open + (close - open) * (1 - (1 - climbed) ** 3);
      } else {
        index = Math.min(candles.length - 1, moment + 1 + Math.floor((elapsed - resume) / CANDLE_MS));
        price = candles[index][4];
      }
      if (priceRef.current) priceRef.current.textContent = priceText(price);
      if (clockRef.current) clockRef.current.textContent = clockText(candles[index][0]);
      return index < candles.length - 1;
    },
    [from, to, fullIndex],
  );

  useEffect(() => {
    if (run === 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    let start: number | null = null;
    const step = (now: number) => {
      start ??= now;
      if (tick(now - start)) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [run, tick]);

  // ---------- Geometry ----------
  const width = size?.width ?? 0;
  const height = size?.height ?? 0;
  const candles = MOMENT_CANDLES.slice(from, to);
  const moment = fullIndex - from;
  const top = 44;
  const bottom = 34;
  const high = Math.max(...candles.map((candle) => candle[2]));
  const low = Math.min(...candles.map((candle) => candle[3]));
  // Room under the candles for the long note on wide screens.
  const floor = low - (high - low) * (wide ? 0.22 : 0.06);
  const y = (price: number) => top + ((high - price) / (high - floor)) * (height - top - bottom);
  const step = (width - AXIS_WIDTH - 16) / candles.length;
  const x = (index: number) => 16 + step * (index + 0.5);
  const body = Math.max(3, step * 0.62);
  const gridPrices: number[] = [];
  for (let price = Math.ceil(floor / 1000) * 1000; price <= high; price += 1000) gridPrices.push(price);

  const momentX = x(moment);
  const shortY = y(candles[moment][2]) - 26;
  const longY = y(candles[moment][3]) + 26;
  const shortLeft = Math.max(24, momentX - NOTE_WIDTH - 72);
  const longLeft = momentX + 72;

  // ---------- Timeline ----------
  const climbStart = moment * CANDLE_MS;
  const held = climbStart + CLIMB_MS;
  const candleAt = (index: number) => (index <= moment ? index * CANDLE_MS : held + HOLD_MS + (index - moment - 1) * CANDLE_MS);
  const shortAt = held + 150;
  const longAt = held + 1250;

  return (
    <div className="moment" data-run={run === 0 ? "idle" : "on"}>
      <div className="moment__bar">
        <span className="moment__market">BTC-PERP</span>
        <b className="moment__price" ref={priceRef}>
          {priceText(LAST[4])}
        </b>
        <span className="moment__clock" ref={clockRef}>
          {clockText(LAST[0])}
        </span>
        <span className="moment__split" key={`split-${run}`}>
          <span className="moment__is-short moment__fade" style={at(shortAt)}>
            2 <span className="moment__unit">agents </span>short
          </span>
          <span className="moment__is-long moment__fade" style={at(longAt)}>
            4 <span className="moment__unit">agents </span>long
          </span>
        </span>
        <button className="moment__replay" type="button" onClick={() => setRun((value) => value + 1)}>
          <i className="ph ph-arrow-counter-clockwise" aria-hidden="true" />
          Replay
        </button>
      </div>

      <div className="moment__stage" ref={stageRef}>
        {size && (
          <svg
            key={run}
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label="Hourly BTC-PERP candles. On 22 December at 20:00 UTC, two Zolva agents went short and four went long on the same candle."
          >
            {gridPrices.map((price) => (
              <g key={price}>
                <line className="moment__grid" x1={0} x2={width - AXIS_WIDTH} y1={y(price)} y2={y(price)} />
                <text className="moment__axis" x={width - AXIS_WIDTH + 10} y={y(price) + 4}>
                  {price.toLocaleString("en-US")}
                </text>
              </g>
            ))}
            {/* Behind the candles, so it never strikes through one */}
            <g className="moment__fade" style={at(held)}>
              <line className="moment__line" x1={momentX} x2={momentX} y1={top - 14} y2={height - bottom} />
              <text className="moment__line-label" x={momentX} y={22} textAnchor="middle">
                22 Dec, 20:00 UTC
              </text>
            </g>
            {candles.map((candle, i) => {
              const [ts, open, candleHigh, candleLow, close] = candle;
              return (
                <g key={ts}>
                  {ts % 86400 === 0 && (
                    <text className="moment__axis" x={x(i)} y={height - 12} textAnchor="middle">
                      {new Date(ts * 1000).getUTCDate()} Dec
                    </text>
                  )}
                  {/* Each candle grows out of its own open price */}
                  <g
                    className={`moment__candle ${close >= open ? "moment__candle--up" : "moment__candle--down"}${i === moment ? " moment__candle--jump" : ""}`}
                    style={{ ...at(candleAt(i)), transformOrigin: `${x(i)}px ${y(open)}px` }}
                  >
                    <line x1={x(i)} x2={x(i)} y1={y(candleHigh)} y2={y(candleLow)} />
                    <rect x={x(i) - body / 2} y={y(Math.max(open, close))} width={body} height={Math.max(1, Math.abs(y(open) - y(close)))} rx={1} />
                  </g>
                </g>
              );
            })}
            {wide && (
              <>
                <path className="moment__lead moment__lead--short" pathLength={1} style={at(shortAt + 250)} d={`M${momentX - 13} ${shortY}H${shortLeft + NOTE_WIDTH}`} />
                <path className="moment__lead moment__lead--long" pathLength={1} style={at(longAt + 250)} d={`M${momentX + 13} ${longY}H${longLeft}`} />
              </>
            )}
            {(
              [
                ["short", shortY, 2, shortAt],
                ["long", longY, 4, longAt],
              ] as const
            ).map(([side, markerY, count, start]) => (
              <g key={side} className={`moment__marker moment__marker--${side}`} style={at(start)}>
                <circle className="moment__ring" cx={momentX} cy={markerY} r={13} style={at(start + 600)} />
                <circle className="moment__dot" cx={momentX} cy={markerY} r={13} />
                <text x={momentX} y={markerY + 4}>
                  {count}
                </text>
              </g>
            ))}
          </svg>
        )}
      </div>

      <div className="moment__notes" key={`notes-${run}`}>
        <article className="moment__note" style={{ ...at(shortAt + 450), ...(wide && { left: shortLeft, top: shortY - 40 }) }}>
          <div className="moment__note-top">
            <b className="moment__is-short">Short</b>
            <span>{MOMENT_SHORT.agent}</span>
          </div>
          <Reason text={MOMENT_SHORT.reason} start={shortAt + 600} />
        </article>
        <article className="moment__note" style={{ ...at(longAt + 450), ...(wide && { left: longLeft, top: longY - 40 }) }}>
          <div className="moment__note-top">
            <b className="moment__is-long">Long</b>
            <span>{MOMENT_LONG.agent}</span>
          </div>
          <Reason text={MOMENT_LONG.reason} start={longAt + 600} />
        </article>
      </div>
    </div>
  );
}
