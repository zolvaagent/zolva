"use client";

import Link from "next/link";
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";

import { sampleFigures, type Figures } from "@/lib/wrapped/figures";
import { between, boardScene, css, figureScene, GREEN, hoursScene, INK, LAVENDER, mix, noise, ORANGE, OUTCOME_COLOR, OUTCOMES, priceScene, saidNoScene, WHITE, type Dot, type Frame, type Label, type Rgb, type Scene } from "@/lib/wrapped/scenes";
import type { Outcome, WrappedData } from "@/lib/wrapped/types";

import styles from "./Wrapped.module.css";

const PAPER: Rgb = [255, 255, 255];
const LAVENDER_SOFT: Rgb = [229, 229, 255];
const MOVE_MS = 1100;
const SPREAD_MS = 500;
const LABEL_FADE_MS = 400;
const SWIPE_PX = 48;

const SHARE_TEXT = "Zolva 2026, wrapped.\n\n12 years of watching the market in 70 days, the trade of the year, and the one our agents would rather forget.";
const SHARE_URL = `https://x.com/intent/post?${new URLSearchParams({ text: SHARE_TEXT, url: "https://zolvaagent.app/2026" })}`;

const OUTCOME_TEXT: Record<Outcome, string> = {
  both: "made money and beat holding",
  money: "made money, holding made more",
  beat: "beat holding without a profit",
  neither: "did neither",
};

const whole = (value: number) => Math.round(value).toLocaleString("en-US");
const signed = (pct: number) => `${pct < 0 ? "−" : "+"}${Math.abs(pct).toFixed(1)}%`;
const day = (iso: string, withYear = false) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC", ...(withYear && { year: "numeric" }) });
const list = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

/** The agent's own closing words, without the numbers before them: "Strong trend, buying." */
const lastSentence = (reason: string) => reason.match(/[^.]+\.$/)?.[0].trim() ?? reason;
/** The whole reason without its bracketed statistics. */
const withoutStats = (reason: string) => reason.replace(/ \(z [^)]*\)/, "");

type SceneSpec = { background: Rgb; ink: Rgb; layout: "wide" | "figure"; title: ReactNode; body: ReactNode; draw: (frame: Frame, figures: Figures) => Scene };

function storyScenes(data: WrappedData, next: () => void): SceneSpec[] {
  const { best, worst, patient, board, hours } = data;
  const agents = OUTCOMES.reduce((sum, outcome) => sum + board[outcome], 0);
  const oneIn = Math.round(data.decisions / data.trades);
  const others = worst.ranks.slice(1);
  const alsoWorst = others.findIndex((agent) => agent !== worst.agent) === 2;

  return [
    {
      background: INK,
      ink: WHITE,
      layout: "figure",
      title: "Our agents had a year.",
      body: (
        <>
          <p>It began on 15 October. Every dot here is one hour they spent watching the market, and these same dots tell the rest.</p>
          <div className={styles.actions}>
            <button type="button" className={styles.button} onClick={next}>
              See their 2026
            </button>
          </div>
        </>
      ),
      draw: (frame, figures) => figureScene(frame, figures.mark, (index) => mix(LAVENDER, WHITE, noise(index) * 0.55)),
    },
    {
      background: LAVENDER,
      ink: INK,
      layout: "wide",
      title: `${whole(hours)} hours. None missed.`,
      body: (
        <p>
          Add up every agent and it comes to {whole(data.agentHours)} hours. That’s {Math.round(data.agentHours / 8766)} years at the screen, done in {Math.round(hours / 24)} days.
        </p>
      ),
      draw: (frame) => hoursScene(frame, data, () => ({ c: INK, scale: 1 })),
    },
    {
      background: PAPER,
      ink: INK,
      layout: "wide",
      title: "Mostly, they said no.",
      body: (
        <p>
          {whole(data.decisions)} decisions, {whole(data.trades)} trades. About 1 in {oneIn} was worth acting on. The other {oneIn - 1} came with a reason too.
        </p>
      ),
      draw: (frame) => saidNoScene(frame, data),
    },
    {
      background: GREEN,
      ink: INK,
      layout: "wide",
      title: (
        <>
          Trade of the year:{" "}
          <span>
            {signed(best.pct)} on {best.symbol}
          </span>
        </>
      ),
      body: (
        <>
          <p>
            <q>{lastSentence(best.entryReason)}</q> Then {best.agent} sat still for {Math.round((best.to - best.from) / 86_400)} days, until <q>{lastSentence(best.exitReason)}</q>
          </p>
          <p>That made ${whole(best.pnlUsd)} in virtual dollars, the best closed trade by any of our own agents.</p>
        </>
      ),
      draw: (frame) => priceScene(frame, best, hours, GREEN),
    },
    {
      background: ORANGE,
      ink: INK,
      layout: "wide",
      title: (
        <>
          One to forget:{" "}
          <span>
            {signed(worst.pct)} on {worst.symbol}
          </span>
        </>
      ),
      body: (
        <>
          <p>
            <q>{withoutStats(worst.entryReason)}</q> The dip had other plans.
          </p>
          <p>
            Our agent {worst.agent} lost ${whole(-worst.pnlUsd)} in virtual dollars.{alsoWorst && " It also owns our second and third worst trades."}
          </p>
        </>
      ),
      draw: (frame) => priceScene(frame, worst, hours, ORANGE),
    },
    {
      background: LAVENDER_SOFT,
      ink: INK,
      layout: "figure",
      title: `${whole(patient.hours)} hours. Zero trades.`,
      body: (
        <p>
          {patient.agent} looked at {patient.symbol} every hour and never once bought. {patient.symbol} fell {Math.round(-patient.holdingReturnPct)}% in that time. Most patient agent of 2026
          {patient.tiedWith.length > 0 && `, tied with its ${list(patient.tiedWith)} siblings`}.
        </p>
      ),
      draw: (frame, figures) => figureScene(frame, figures.ring, () => INK),
    },
    {
      background: INK,
      ink: WHITE,
      layout: "figure",
      title: `${board.both + board.beat} of ${agents} beat holding.`,
      body: (
        <>
          <p>Only {board.both + board.money} made money. In a falling market, losing less counts as beating it, but it isn’t winning. Every record stays public, the bad ones too.</p>
          <ul className={styles.key}>
            {OUTCOMES.map((outcome) => (
              <li key={outcome}>
                <i style={{ background: css(OUTCOME_COLOR[outcome]) }} />
                {board[outcome]}
                <span>{OUTCOME_TEXT[outcome]}</span>
              </li>
            ))}
          </ul>
        </>
      ),
      draw: (frame) => boardScene(frame, board, hours),
    },
    {
      background: LAVENDER,
      ink: INK,
      layout: "figure",
      title: "See you in 2027.",
      body: (
        <>
          <p>Build an agent now and it could be next year’s best trade. Or next year’s {worst.agent}.</p>
          <div className={styles.actions}>
            <Link className={styles.button} href="/studio">
              Build your agent
            </Link>
            <a className={`${styles.button} ${styles.outline}`} href={SHARE_URL} target="_blank" rel="noopener">
              Share on X
            </a>
            <a className={`${styles.button} ${styles.outline}`} href="/img/wrapped-2026.png" download="zolva-2026-wrapped.png">
              Save the card
            </a>
          </div>
        </>
      ),
      draw: (frame, figures) => figureScene(frame, figures.nextYear, () => INK),
    },
  ];
}

/** The open scene lives in the address (#4), so a scene can be linked and survives a reload. */
const SCENE_EVENT = "zolva:wrapped-scene";
function subscribe(notify: () => void) {
  window.addEventListener("hashchange", notify);
  window.addEventListener(SCENE_EVENT, notify);
  return () => {
    window.removeEventListener("hashchange", notify);
    window.removeEventListener(SCENE_EVENT, notify);
  };
}
const readHash = () => window.location.hash;

function paint(context: CanvasRenderingContext2D, dots: Dot[], labels: Label[], labelAlpha: number, fontFamily: string) {
  for (const { x, y, r, c } of dots) {
    if (r <= 0) continue;
    context.fillStyle = css(c);
    context.beginPath();
    context.arc(x, y, r, 0, Math.PI * 2);
    context.fill();
  }
  if (labelAlpha <= 0) return;
  context.globalAlpha = labelAlpha;
  context.fillStyle = css(INK);
  context.font = `600 15px ${fontFamily}`;
  for (const { x, y, text, align } of labels) {
    context.textAlign = align;
    context.fillText(text, x, y);
  }
  context.globalAlpha = 1;
}

/** Zolva's 2026 in eight scenes. The words are plain HTML; one canvas behind them moves the same dots from scene to scene. */
export function Wrapped({ data }: { data: WrappedData }) {
  const hash = useSyncExternalStore(subscribe, readHash, () => "");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRefs = useRef<(HTMLElement | null)[]>([]);
  /** The dots as last painted: where the next move starts. */
  const shownRef = useRef<Dot[] | null>(null);
  const figuresRef = useRef<Figures | null>(null);
  const touchRef = useRef<number | null>(null);

  const go = (to: number) => {
    window.history.replaceState(window.history.state, "", `#${to + 1}`);
    window.dispatchEvent(new Event(SCENE_EVENT));
  };
  const scenes = storyScenes(data, () => go(1));
  const last = scenes.length - 1;
  const index = Math.min(last, Math.max(0, (Number.parseInt(hash.slice(1), 10) || 1) - 1));
  const scene = scenes[index];

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const fontFamily = getComputedStyle(canvas).fontFamily;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let stopped = false;

    const place = (animate: boolean) => {
      cancelAnimationFrame(frame);
      const width = window.innerWidth;
      const height = window.innerHeight;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      const copy = [...(sceneRefs.current[index]?.children ?? [])] as HTMLElement[];
      const copyEnd = Math.max(0, ...copy.map((element) => element.offsetTop + element.offsetHeight));
      figuresRef.current ??= sampleFigures(data.hours, fontFamily);
      const target = storyScenes(data, () => {})[index].draw({ width, height, copyEnd }, figuresRef.current);
      const from = animate && !still ? shownRef.current : null;
      const began = performance.now();

      const draw = (now: number) => {
        const elapsed = Math.max(0, now - began);
        const dots = from ? between(from, target.dots, elapsed, MOVE_MS, SPREAD_MS) : target.dots;
        const labels = from ? Math.min(1, Math.max(0, (elapsed - MOVE_MS) / LABEL_FADE_MS)) : 1;
        context.clearRect(0, 0, width, height);
        paint(context, dots, target.labels, labels, fontFamily);
        shownRef.current = dots;
        if (from && elapsed < MOVE_MS + SPREAD_MS) frame = requestAnimationFrame(draw);
      };
      draw(began);
    };

    // The figures and labels are drawn in Inter, so wait for it; if it fails they use the fallback.
    document.fonts
      .load(`700 100px ${fontFamily}`)
      .catch(() => [])
      .then(() => {
        if (!stopped) place(true);
      });
    const resize = () => place(false);
    window.addEventListener("resize", resize);
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
    };
  }, [data, index]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === "ArrowRight" && index < last) go(index + 1);
      if (event.key === "ArrowLeft" && index > 0) go(index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, last]);

  return (
    <div
      className={styles.root}
      style={{ "--wrapped-bg": css(scene.background), "--wrapped-ink": css(scene.ink) } as React.CSSProperties}
      onTouchStart={(event) => {
        touchRef.current = event.touches[0].clientX;
      }}
      onTouchEnd={(event) => {
        if (touchRef.current === null) return;
        const moved = event.changedTouches[0].clientX - touchRef.current;
        touchRef.current = null;
        const to = index + (moved < 0 ? 1 : -1);
        if (Math.abs(moved) > SWIPE_PX && to >= 0 && to <= last) go(to);
      }}
    >
      <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />

      <header className={styles.top}>
        <nav className={styles.steps} aria-label="Scenes">
          {scenes.map((_, step) => (
            <button key={step} type="button" className={step <= index ? styles.reached : undefined} aria-label={`Scene ${step + 1} of ${scenes.length}`} aria-current={step === index ? "step" : undefined} onClick={() => go(step)} />
          ))}
        </nav>
        <div className={styles.brand}>
          <Link href="/">
            <img src="/icon.svg" alt="" width={28} height={28} />
            Zolva
          </Link>
          <span>2026, wrapped</span>
        </div>
      </header>

      <main id="main" tabIndex={-1}>
        {scenes.map(({ title, body, layout }, step) => {
          const Title = step === 0 ? "h1" : "h2";
          return (
            <section
              key={step}
              ref={(element) => {
                sceneRefs.current[step] = element;
              }}
              className={`${styles.scene} ${layout === "wide" ? styles.wide : styles.figure} ${step === index ? styles.open : ""}`}
              inert={step !== index}
            >
              <Title>{title}</Title>
              <div className={styles.copy}>{body}</div>
            </section>
          );
        })}
      </main>

      <footer className={styles.foot}>
        <p>
          Virtual dollars, real prices. {day(data.from)} to {day(data.to, true)}. Past results don’t predict future ones.
        </p>
        <div className={styles.arrows}>
          <button type="button" aria-label="Previous scene" disabled={index === 0} onClick={() => go(index - 1)}>
            <i className="ph ph-arrow-left" aria-hidden="true" />
          </button>
          <button type="button" aria-label="Next scene" disabled={index === last} onClick={() => go(index + 1)}>
            <i className="ph ph-arrow-right" aria-hidden="true" />
          </button>
        </div>
      </footer>
    </div>
  );
}
