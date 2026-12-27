"use client";

import { invalidateFunding } from "@/lib/live/funding-session";
import Link from "next/link";
import { RealMoneyPill } from "@/components/app/AgentKind";
import { copyBlock } from "@/lib/agents/copy";
import { useRouter } from "next/navigation";
import { useRef, useState, useSyncExternalStore } from "react";

import { ShareMenu } from "@/components/app/ShareMenu";
import { SellPositionButton } from "@/components/app/SwapDialog";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Providers";
import { LineChart } from "@/components/ui/LineChart";
import { EXPLORER_URL } from "@/lib/chain";
import { agentShareText } from "@/lib/share/share-text";
import type { AgentDetail } from "@/lib/data/agents";
import {
  AiLimitFields,
  type CreditsView,
  type LimitDraft,
} from "@/components/app/AiCopilot";
import { DEFAULT_EXPIRY_DAYS, parseAiLimit } from "@/lib/ai/limits";
import { aiModel, formatCredits } from "@/lib/ai/models";
import type { Decision } from "@/lib/engine/engine";
import { explainDecision, type Explanation } from "@/lib/engine/explain";
import { agentParams } from "@/lib/agents/plan";
import type { VerifiedLive } from "@/lib/agents/live-check";
import { backtestFor } from "@/lib/agents/proof";
import { LOG_HOURS, LOG_TRADE_HOURS } from "@/lib/agents/run-decisions";
import type { Rules } from "@/lib/engine/rules";
import { ProofBadges } from "@/components/app/ProofBadges";
import { RulesFingerprint } from "@/components/app/RulesFingerprint";
import { RulesSummary } from "@/components/app/RulesSummary";
import type { Fingerprint } from "@/lib/agents/fingerprint";
import { VerifyAgent } from "@/components/app/VerifyAgent";
import { AgentTelegramAlerts, type TelegramAlerts } from "@/components/app/AgentTelegramAlerts";
import { PalisecAccount } from "@/components/app/PalisecAccount";
import { AskAgent, openAskAgent } from "@/components/app/AskAgent";
import type { PalisecLinkStatus } from "@/lib/data/palisec";
import { UpochBadge } from "@/components/app/UpochBadge";
import { OrderLedger } from "@/components/app/OrderLedger";
import { exposure } from "@/lib/agents/exposure";
import type { Ledger } from "@/lib/agents/ledger";
import {
  dateAt,
  dayAt,
  isMarketHours,
  marketList,
  percent,
  points,
  price,
  shortAddress,
  signedUsd,
  STRATEGY_NAMES,
  tone,
  usd,
} from "@/lib/format";

export type Preview = {
  startTs: number;
  equity: number[];
  hold: number[];
  returnPct: number;
  holdReturnPct: number;
} | null;

type Props = {
  detail: AgentDetail;
  isOwner: boolean;
  /** The owner's AI credits (only loaded for the owner). */
  credits: CreditsView;
  /** Latest close per token address. */
  prices: Record<string, number>;
  /** Same settings over the last 30 days, shown while the agent has no history yet. */
  preview: Preview;
  symbols: Record<string, string>;
  /** The agent's rules in plain words (lib/engine/summary.ts). */
  howItTrades: string[];
  /** Every order with cash and P&L totals (lib/agents/ledger.ts). */
  ledger: Ledger;
  /** How the viewer logged in, for signing a manual sale (live agents, owner only). */
  loginMethod?: "privy" | "wallet" | null;
  /** Whether the named Palisec account names this agent back on chain; null when none is named. */
  palisecLink?: PalisecLinkStatus | null;
  /** The recorded rules fingerprint (lib/agents/fingerprint.ts); null until one is recorded. */
  fingerprint?: Fingerprint | null;
  /** Real money agents: the Verified live check (lib/agents/live-check.ts); null for paper agents. */
  verifiedLive?: VerifiedLive | null;
  /** The owner's Telegram alerts for this agent; null for visitors or when Telegram is not available. */
  telegram?: TelegramAlerts | null;
};

const RANGES = { "7d": 7 * 24, "30d": 30 * 24, all: Infinity } as const;

/** Live order statuses (executions.status) in plain words. */
const ORDER_LABELS: Record<string, string> = { pending: "Pending", submitted: "Sent", confirmed: "Filled", failed: "Failed", cancelled: "Not sent" };
const ORDER_PILLS: Record<string, string> = { confirmed: "pill--running", failed: "pill--warn", submitted: "pill--accent", pending: "pill--accent" };

/**
 * Minutes until the next hourly run, kept current in the browser. The server render has no clock
 * of the viewer's, so it returns null there and the page hydrates without a text mismatch.
 */
const subscribeToMinutes = (onChange: () => void) => {
  const timer = setInterval(onChange, 15_000);
  return () => clearInterval(timer);
};
const minutesToNextHour = () => 60 - new Date().getUTCMinutes();
function useMinutesToNextRun(): number | null {
  return useSyncExternalStore(subscribeToMinutes, minutesToNextHour, () => null);
}

export function AgentView({
  detail,
  isOwner,
  credits,
  prices,
  preview,
  symbols,
  howItTrades,
  ledger,
  loginMethod = null,
  palisecLink = null,
  fingerprint = null,
  verifiedLive = null,
  telegram = null,
}: Props) {
  const router = useRouter();
  const toast = useToast();
  const { agent, summary, runs, positions } = detail;
  const [range, setRange] = useState<keyof typeof RANGES>("all");
  const [showHolds, setShowHolds] = useState(false);
  const [busy, setBusy] = useState(false);
  const pauseRef = useRef<HTMLDialogElement>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const liveRef = useRef<HTMLDialogElement>(null);
  const tokenRef = useRef<HTMLDialogElement>(null);
  const publishRef = useRef<HTMLDialogElement>(null);
  const limitRef = useRef<HTMLDialogElement>(null);
  const limitUsd =
    agent.ai_limit_micro === null
      ? null
      : Number(agent.ai_limit_micro) / 1_000_000;
  const limitExpires = agent.ai_limit_expires_at
    ? Date.parse(agent.ai_limit_expires_at)
    : null;
  const limitState =
    detail.aiLimitExpired
      ? "Expired"
      : limitUsd !== null && detail.aiSpentUsd >= limitUsd
        ? "Limit reached"
        : null;
  const [limitDraft, setLimitDraft] = useState<LimitDraft>({
    usd: (limitUsd ?? 0.5).toFixed(2),
    days: DEFAULT_EXPIRY_DAYS,
  });
  const [limitError, setLimitError] = useState<string | null>(null);

  const saveLimit = async () => {
    const parsed = parseAiLimit(limitDraft.usd, limitDraft.days);
    if (!parsed.ok) return setLimitError(parsed.error);
    setBusy(true);
    const response = await fetch(`/api/agents/${agent.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        aiLimitUsd: Number(limitDraft.usd),
        aiExpiryDays: limitDraft.days,
      }),
    });
    const body = (await response.json().catch(() => ({}))) as {
      error?: string;
    };
    setBusy(false);
    if (!response.ok)
      return setLimitError(body.error ?? "Updating failed. Please try again.");
    limitRef.current?.close();
    toast("AI limit updated");
    router.refresh();
  };
  const isPublished = agent.published_at !== null;
  // Same access as the ask API (lib/ai/ask-service.ts): published paper agents for anyone logged in,
  // any agent for its owner. Logged-out visitors see the button and are asked to log in.
  const canAsk = isOwner || (agent.mode === "paper" && isPublished);
  // Published once: the page stays public even when the agent is off the leaderboard.
  const wasPublished = agent.first_published_at !== null;
  const isLive = agent.mode === "live";
  const telegramCard = isOwner && telegram ? <AgentTelegramAlerts agentId={agent.id} live={isLive} hasCopilot={!isLive && Boolean(agent.ai_model)} telegram={telegram} /> : null;
  // "Copy to Studio" when the Studio can rebuild this agent, otherwise the reason it can't.
  const copyReason = copyBlock({ ...summary, live: isLive, published: agent.published_at !== null }, agent.params);
  const isActive = agent.status === "active";
  const minutesToNextRun = useMinutesToNextRun();
  const symbolOf = (token: string) => symbols[token] ?? token;

  const togglePause = async () => {
    setBusy(true);
    const status = agent.status === "active" ? "paused" : "active";
    const response = await fetch(`/api/agents/${agent.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    const body = (await response.json().catch(() => ({}))) as {
      error?: string;
    };
    setBusy(false);
    pauseRef.current?.close();
    if (!response.ok)
      return toast(body.error ?? "Updating failed. Please try again.");
    if (isLive && status === "active") invalidateFunding();
    toast(
      status === "active"
        ? "Agent resumed. It continues from the next hour."
        : "Agent paused",
    );
    router.refresh();
  };

  const togglePublish = async () => {
    setBusy(true);
    const published = !isPublished;
    const response = await fetch(`/api/agents/${agent.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ published }),
    });
    const body = (await response.json().catch(() => ({}))) as {
      error?: string;
    };
    setBusy(false);
    publishRef.current?.close();
    if (!response.ok)
      return toast(body.error ?? "Updating failed. Please try again.");
    toast(
      published
        ? "Published. Your agent is on the leaderboard."
        : "Off the leaderboard. Its page and record stay public.",
    );
    router.refresh();
  };

  // The prefilled "Post on X" text, from the same numbers as the share card.
  const shareText = (url: string) =>
    agentShareText({
      name: agent.name,
      symbols: summary.tokens.map((token) => token.symbol),
      createdAt: summary.createdAt,
      returnPct: summary.returnPct,
      pnlUsd: summary.equity - summary.startCapital,
      holdReturnPct: (summary.holdEquity / summary.startCapital - 1) * 100,
      url,
    });

  const rules = agent.params.rules as Rules | undefined;
  // The agent's settings as the engine sees them, for the decision log's plain-words details.
  const engineParams = agentParams(agent as Parameters<typeof agentParams>[0]);
  const settings: [string, React.ReactNode][] = [
    ["Strategy", STRATEGY_NAMES[agent.strategy]],
    ["AI co-pilot", aiModel(agent.ai_model)?.label ?? "Off"],
    ...(agent.ai_model
      ? ([
          [
            "AI budget",
            <span key="budget" className="ai-budget">
              <span>
                {formatCredits(detail.aiSpentUsd)} of{" "}
                {limitUsd === null ? "no limit" : formatCredits(limitUsd)}
                {limitExpires !== null && (
                  <span className="muted">
                    {" "}
                    · until {dateAt(limitExpires / 1000)}
                  </span>
                )}
              </span>
              {limitState && (
                <span className="pill pill--warn">{limitState}</span>
              )}
              {isOwner && (
                <button
                  className="text-link"
                  type="button"
                  onClick={() => {
                    setLimitError(null);
                    limitRef.current?.showModal();
                  }}
                >
                  Edit
                </button>
              )}
            </span>,
          ],
        ] as [string, React.ReactNode][])
      : []),
    ...(isLive && agent.trading_wallet
      ? ([
          ["Mode", "Live, real money"],
          [
            "Wallet",
            <a key="wallet" className="text-link mono" href={`${EXPLORER_URL}/address/${agent.trading_wallet}`} target="_blank" rel="noopener noreferrer">
              {shortAddress(agent.trading_wallet)} <i className="ph ph-arrow-up-right" aria-hidden="true" />
            </a>,
          ],
        ] as [string, React.ReactNode][])
      : []),
    ["Stocks", summary.tokens.map((token) => token.symbol).join(", ")],
    ["Starting capital", usd(summary.startCapital)],
    // DCA has no max position or stop loss: its schedule instead.
    ...(engineParams.dca
      ? ([["Schedule", `${engineParams.dca.buys} buys, ${engineParams.dca.everyHours === 24 ? "daily" : engineParams.dca.everyHours === 168 ? "weekly" : `every ${engineParams.dca.everyHours} hours`}`], ["Stop loss", "None, never sells"]] as [string, string][])
      : ([["Max per stock", `${agent.params.max_position_pct}%`], ["Stop loss", `${agent.params.stop_loss_pct}%`]] as [string, string][])),
    ...(rules?.takeProfitPct
      ? ([["Take profit", `${rules.takeProfitPct}%`]] as [string, string][])
      : []),
    // Lab portfolio: account leverage, equal sleeves, and the worst drop next to the backtest's.
    ...(engineParams.portfolio && engineParams.venue === "perps"
      ? ([
          ["Account leverage", `${engineParams.portfolio.leverage}x, ${summary.tokens.length} equal sleeves`],
          [
            "Worst drop",
            <span key="drop">
              {summary.maxDrawdownPct.toFixed(1)}%
              {engineParams.portfolio.backtestDropPct !== undefined && <span className="muted"> · backtest {engineParams.portfolio.backtestDropPct}%</span>}
            </span>,
          ],
        ] as [string, React.ReactNode][])
      : []),
    ...(rules?.maxHoldHours
      ? ([["Max holding time", `${rules.maxHoldHours} hours`]] as [
          string,
          string,
        ][])
      : []),
    [
      "Owner",
      summary.isHouse ? (
        "Zolva (house agent)"
      ) : (
        <span className="mono">{shortAddress(agent.owner)}</span>
      ),
    ],
    ["Launched", dateAt(Date.parse(agent.created_at) / 1000)],
  ];

  const header = (
    <div className="agent-head">
      <div>
        <Link
          className="eyebrow"
          href={isOwner ? "/app" : "/leaderboard"}
          style={{ textDecoration: "none" }}
        >
          <i className="ph ph-arrow-left" />
          {isOwner ? "Dashboard" : "Leaderboard"}
        </Link>
        <h1 className="page__title" style={{ marginTop: "var(--space-100)" }}>
          {agent.name}
        </h1>
        <div className="agent-head__meta">
          {agent.status === "active" ? (
            <span className="pill pill--running">
              <span className="pulse" />
              Running
            </span>
          ) : (
            <span className="pill pill--paused">
              <i className="ph ph-pause" />
              Paused
            </span>
          )}
          {isLive && <RealMoneyPill />}
          <ProofBadges tested={summary.tested} verified={verifiedLive} />
          {agent.params.venue === "perps" &&
            // A real money perps agent already shows the Real money pill; "paper" would contradict it.
            (isLive ? (
              <span className="pill pill--accent" title="Real orders on Lighter perps (Robinhood Chain), with Lighter's fees and hourly funding">
                Perps
              </span>
            ) : (
              <span className="pill pill--accent" title="Paper trades on Lighter perps (Robinhood Chain): 0.05% per trade plus hourly funding, no leverage">
                Perps · paper
              </span>
            ))}
          {summary.isHouse && <span className="pill">by Zolva</span>}
          {isOwner && !summary.isHouse && (
            <span className="pill">
              <i
                className={`ph ${isPublished ? "ph-globe-simple" : wasPublished ? "ph-eye" : "ph-lock-simple"}`}
                aria-hidden="true"
              />
              {isPublished ? "On leaderboard" : wasPublished ? "Off leaderboard · page public" : "Private"}
            </span>
          )}
          {!isOwner && !isPublished && wasPublished && !summary.isHouse && (
            <span className="pill" title="Its owner took it off the leaderboard. Once published, a record stays public.">
              Unpublished by owner
            </span>
          )}
          <span>{STRATEGY_NAMES[agent.strategy]}</span>
          <span aria-hidden="true">·</span>
          <span title={summary.tokens.map((token) => token.symbol).join(", ")}>{marketList(summary.tokens.map((token) => token.symbol))}</span>
          <span aria-hidden="true">·</span>
          <span>
            {agent.status === "active"
              ? minutesToNextRun === null
                ? "Next decision at the top of the hour"
                : `Next decision in ${minutesToNextRun} min`
              : "Not trading while paused"}
          </span>
          <UpochBadge agentId={agent.id} />
        </div>
      </div>
      <div className="hero__actions">
        {copyReason === null ? (
          <Link className="button button--ghost" href={`/studio?from=${agent.id}`}>
            <i className="ph ph-copy" aria-hidden="true" />
            Copy to Studio
          </Link>
        ) : (
          <span className="hero__note muted" title={copyReason}>
            <i className="ph ph-copy" aria-hidden="true" /> {copyReason}
          </span>
        )}
        {isOwner && !isLive && (
          <button
            className="button button--ghost"
            type="button"
            onClick={() => liveRef.current?.showModal()}
          >
            <i className="ph ph-wallet" />
            Trade with real money
            <span className="pill pill--accent">Soon</span>
          </button>
        )}
        {isOwner && (
          <button
            className="button button--ghost"
            type="button"
            onClick={() => tokenRef.current?.showModal()}
          >
            <i className="ph ph-rocket-launch" />
            Launch token
            <span className="pill pill--accent">Soon</span>
          </button>
        )}
        {isOwner && (
          <button
            className="button button--ghost"
            type="button"
            onClick={() => pauseRef.current?.showModal()}
            disabled={busy}
          >
            <i className={`ph ${isActive ? "ph-pause" : "ph-play"}`} />
            {isActive ? "Pause" : "Resume"}
          </button>
        )}
        {/* Live perps run on Lighter: the owner's emergency stop pauses the agent and closes every position. */}
        {isOwner && isLive && agent.params.venue === "perps" && (
          <button
            className="button button--ghost"
            type="button"
            disabled={busy}
            onClick={async () => {
              const sure = await confirm({
                title: `Close all of ${agent.name}'s positions?`,
                points: [
                  "It pauses the agent and closes every position on Lighter now, at market price.",
                  <strong key="money" className="loss">
                    This uses real money and cannot be undone.
                  </strong>,
                  "You can resume the agent later; it starts from no positions.",
                ],
                confirmLabel: "Pause and close all",
                tone: "danger",
              });
              if (!sure) return;
              setBusy(true);
              const response = await fetch("/api/live/close-all", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ agentId: agent.id }) }).catch(() => null);
              const body = (await response?.json().catch(() => null)) as { error?: string | null; orders?: { token: string; status: string }[] } | null;
              setBusy(false);
              toast(response?.ok ? `Paused; ${body?.orders?.length ?? 0} positions sent to close` : (body?.error ?? "Closing failed. Check Lighter directly."));
              router.refresh();
            }}
          >
            <i className="ph ph-x-circle" aria-hidden="true" />
            Close all positions
          </button>
        )}
        {isOwner && !summary.isHouse && (
          <button
            className={`button ${isPublished ? "button--ghost" : "button--primary"}`}
            type="button"
            onClick={() => publishRef.current?.showModal()}
            disabled={busy}
          >
            <i
              className={`ph ${isPublished ? "ph-eye-slash" : "ph-trophy"}`}
              aria-hidden="true"
            />
            {isPublished ? "Unpublish" : "Publish to leaderboard"}
          </button>
        )}
        {(isPublished || summary.isHouse) && <ShareMenu text={shareText} fileName={`zolva-${agent.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.png`} />}
      </div>
    </div>
  );

  // Pausing stops the hourly runs entirely, so positions are kept but not managed.
  const pauseDialog = (
    <dialog
      ref={pauseRef}
      className="modal"
      aria-labelledby="pause-title"
      onClick={(event) => {
        if (event.target === pauseRef.current) pauseRef.current?.close();
      }}
    >
      <div className="modal__body">
        <span className="choice__glyph" aria-hidden="true">
          <i className={`ph ${isActive ? "ph-pause" : "ph-play"}`} />
        </span>
        <h2 className="modal__title" id="pause-title">
          {isActive ? `Pause ${agent.name}?` : `Resume ${agent.name}?`}
        </h2>
        {isActive ? (
          <ul className="modal__list">
            <li>It stops making decisions from the next hour.</li>
            <li>
              {positions.length ? (
                <>
                  <strong className="loss">Pausing does not sell anything.</strong>{" "}
                  {`Its ${positions.length} open position${positions.length === 1 ? " stays" : "s stay"} open, and the stop loss and sell rules don't run while paused.`}
                </>
              ) : (
                "It holds nothing right now, so no position is left open."
              )}
            </li>
            <li>
              You can resume it at any time. The hours it was paused are
              skipped, not traded later.
            </li>
          </ul>
        ) : (
          <ul className="modal__list">
            <li>
              It starts deciding again from the next hour, with the same
              settings.
            </li>
            <li>The hours it was paused are skipped, not traded afterwards.</li>
            <li>It counts toward your 5 running agents.</li>
          </ul>
        )}
        <div className="modal__actions">
          <button
            className="button button--ghost"
            type="button"
            onClick={() => pauseRef.current?.close()}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            className="button button--primary"
            type="button"
            onClick={togglePause}
            disabled={busy}
          >
            {busy ? "Saving…" : isActive ? "Pause agent" : "Resume agent"}
          </button>
        </div>
      </div>
    </dialog>
  );

  // Changing the budget sets a new total limit and a new end date counted from today.
  const limitDialog = agent.ai_model && (
    <dialog
      ref={limitRef}
      className="modal"
      aria-labelledby="limit-title"
      onClick={(event) => {
        if (event.target === limitRef.current) limitRef.current?.close();
      }}
    >
      <div className="modal__body">
        <span className="choice__glyph" aria-hidden="true">
          <i className="ph ph-coins" />
        </span>
        <h2 className="modal__title" id="limit-title">
          AI limit for {agent.name}
        </h2>
        <p className="muted" style={{ fontSize: 14, lineHeight: "20px" }}>
          Spent so far: {formatCredits(detail.aiSpentUsd)}. The new limit counts
          everything spent since launch, and the period starts today.
        </p>
        <AiLimitFields
          value={limitDraft}
          onChange={setLimitDraft}
          modelId={agent.ai_model}
          credits={credits}
          error={limitError}
        />
        <div className="modal__actions">
          <button
            className="button button--ghost"
            type="button"
            onClick={() => limitRef.current?.close()}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            className="button button--primary"
            type="button"
            onClick={saveLimit}
            disabled={busy}
          >
            {busy ? "Saving…" : "Save limit"}
          </button>
        </div>
      </div>
    </dialog>
  );

  const publishDialog = (
    <dialog
      ref={publishRef}
      className="modal"
      aria-labelledby="publish-title"
      onClick={(event) => {
        if (event.target === publishRef.current) publishRef.current?.close();
      }}
    >
      <div className="modal__body">
        <span className="choice__glyph" aria-hidden="true">
          <i className={`ph ${isPublished ? "ph-eye-slash" : "ph-trophy"}`} />
        </span>
        <h2 className="modal__title" id="publish-title">
          {isPublished
            ? `Take ${agent.name} off the leaderboard?`
            : `Publish ${agent.name}?`}
        </h2>
        {isPublished ? (
          <ul className="modal__list">
            <li>It leaves the leaderboard, markets and the activity report.</li>
            <li>
              Its page stays public with its full record, losses included, so
              a result can never be hidden after the fact.
            </li>
            <li>
              It keeps trading as before. You can publish it again at any time.
            </li>
          </ul>
        ) : (
          <ul className="modal__list">
            <li>
              It appears on the leaderboard, ranked on its live results since
              launch, losses included.
            </li>
            <li>
              Anyone can open its page: settings, rules, trades and reasoning.
              Your wallet shows shortened.
            </li>
            <li>
              You can take it off the leaderboard at any time, but its page
              and record stay public from now on.
            </li>
          </ul>
        )}
        <div className="modal__actions">
          <button
            className="button button--ghost"
            type="button"
            onClick={() => publishRef.current?.close()}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            className="button button--primary"
            type="button"
            onClick={togglePublish}
            disabled={busy}
          >
            {busy ? "Saving…" : isPublished ? "Unpublish" : "Publish"}
          </button>
        </div>
      </div>
    </dialog>
  );

  // Real money is not built yet. An agent's mode can never change (the database
  // forbids it), so going live will copy these settings into a new live agent.
  // The agent launchpad is not built yet (docs/ai-and-token-plan.md, section 10).
  const tokenDialog = (
    <dialog
      ref={tokenRef}
      className="modal"
      aria-labelledby="token-title"
      onClick={(event) => {
        if (event.target === tokenRef.current) tokenRef.current?.close();
      }}
    >
      <div className="modal__body">
        <span className="choice__glyph" aria-hidden="true">
          <i className="ph ph-rocket-launch" />
        </span>
        <span className="pill pill--accent" style={{ width: "fit-content" }}>
          Coming soon
        </span>
        <h2 className="modal__title" id="token-title">
          A token for {agent.name}
        </h2>
        <p className="muted">
          The agent launchpad is not available yet. When it opens, this is how it
          will work:
        </p>
        <ul className="modal__list">
          <li>You launch the token on Pons from your own wallet, in two steps.</li>
          <li>
            A contract receives the creator fees and splits them: 70% to you, 20%
            to this agent&apos;s AI credits, 10% to buy and burn the Zolva token.
          </li>
          <li>
            The token page shows this agent&apos;s live track record, losses
            included. The token gives no claim on the agent&apos;s trading.
          </li>
        </ul>
        <div className="modal__actions">
          <button
            className="button button--primary"
            type="button"
            onClick={() => tokenRef.current?.close()}
          >
            Got it
          </button>
        </div>
      </div>
    </dialog>
  );

  const liveDialog = (
    <dialog
      ref={liveRef}
      className="modal"
      aria-labelledby="live-title"
      onClick={(event) => {
        if (event.target === liveRef.current) liveRef.current?.close();
      }}
    >
      <div className="modal__body">
        <span className="choice__glyph" aria-hidden="true">
          <i className="ph ph-wallet" />
        </span>
        <span className="pill pill--accent" style={{ width: "fit-content" }}>
          Coming soon
        </span>
        <h2 className="modal__title" id="live-title">
          Take {agent.name} live
        </h2>
        <p className="muted">
          Real money trading is not available yet. When it opens, this is how it
          will work:
        </p>
        <ul className="modal__list">
          <li>
            A live copy of this agent starts with the same strategy, stocks and
            rules.
          </li>
          <li>
            It trades from your own wallet, within a limit per trade and per day
            that you set.
          </li>
          <li>You can stop it at any time with one switch.</li>
          <li>
            This paper agent keeps running, and its track record stays as it is.
          </li>
        </ul>
        <div className="modal__actions">
          <button
            className="button button--primary"
            type="button"
            onClick={() => liveRef.current?.close()}
          >
            Got it
          </button>
        </div>
      </div>
    </dialog>
  );

  const settingsCard = (
    <div className="card">
      <h2 className="card__title" style={{ marginBottom: "var(--space-200)" }}>
        Settings
      </h2>
      <div
        className="stack stack--tight"
        style={{ fontSize: 14, lineHeight: "20px" }}
      >
        {settings.map(([label, value]) => (
          <div
            key={label}
            style={{
              display: "flex",
              justifyContent: "space-between",
              gap: "var(--space-200)",
            }}
          >
            <span className="muted">{label}</span>
            <span style={{ textAlign: "right" }}>{value}</span>
          </div>
        ))}
      </div>
      {/* The whole strategy in plain words, from the agent's params (lib/engine/summary.ts). */}
      <RulesSummary lines={howItTrades} />
      {fingerprint && <RulesFingerprint fingerprint={fingerprint} />}
      {/* Every agent has a proof page; Tested agents with a stored backtest also show it there (lib/agents/proof.ts). */}
      <p className="strategy-prompt__note">
        <Link className="text-link" href={`/agents/${agent.id}/proof`}>
          {backtestFor({ tested: summary.tested, params: engineParams, symbols: summary.tokens.map((token) => token.symbol) }) ? "Proof: record vs backtest and replay check" : "Proof: record and replay check"}
        </Link>
      </p>
      {/* The creator's own words (prompt mode). Shown to the owner, and to everyone once published. */}
      {agent.strategy_prompt && (isOwner || agent.published_at) && (
        <section className="rules-summary strategy-prompt" aria-label="Strategy in the creator's words">
          <h3 className="rules-summary__title">In the creator&apos;s words</h3>
          <p className="strategy-prompt__text">{agent.strategy_prompt}</p>
          <p className="strategy-prompt__note">The rules above were written from this. The AI co-pilot reads it too, but can only pass on a rule&apos;s trade, never add one.</p>
        </section>
      )}
      {/* Paper agents only: the line it shows says the trades are paper trades. */}
      {agent.mode === "paper" && <PalisecAccount agentId={agent.id} account={agent.palisec_account} status={palisecLink} isOwner={isOwner} />}
      {agent.mode === "paper" && agent.published_at && <VerifyAgent agentId={agent.id} />}
    </div>
  );

  if (!runs.length) {
    return (
      <div className="container page">
        {header}
        {telegramCard}
        {isOwner && pauseDialog}
        {confirmDialog}
        {isOwner && liveDialog}
        {isOwner && tokenDialog}
        {isOwner && publishDialog}
        {isOwner && limitDialog}
        <div className="agent-layout">
          <div className="stack">
            <div className="card">
              <div className="stat-grid">
                <Stat label="Value" value={usd(summary.startCapital)} />
                <Stat label="Return" value="0.0%" />
                <Stat label="Cash" value={usd(Number(agent.cash))} />
                <Stat label="Trades" value="0" />
              </div>
            </div>
            <div className="card">
              <div className="empty">
                <img
                  src="/img/icons/backtest.png"
                  alt=""
                  width={72}
                  height={72}
                />
                <h2 className="card__title">
                  {agent.status === "active"
                    ? "Waiting for the first decision"
                    : "Paused before its first decision"}
                </h2>
                <p>
                  {agent.status === "active"
                    ? `The agent checks prices at the top of every hour${minutesToNextRun === null ? "" : `, in about ${minutesToNextRun} minutes`}. Trades and reasoning show up here.`
                    : "Resume it and it starts deciding from the next hour."}
                </p>
              </div>
            </div>
          </div>
          <div className="stack">
            {preview && (
              <div className="card stack">
                <div>
                  <div className="eyebrow">While you wait</div>
                  <h2 className="card__title">
                    These settings over the last 30 days
                  </h2>
                </div>
                <LineChart
                  startTs={preview.startTs}
                  height={140}
                  baseline={summary.startCapital}
                  step={3}
                  series={[
                    {
                      label: "Backtest",
                      values: preview.equity,
                      color: "var(--color-text-muted)",
                    },
                  ]}
                  legend={false}
                />
                <div
                  className={tone(preview.returnPct)}
                  style={{ fontSize: 24, lineHeight: "32px", fontWeight: 600 }}
                >
                  {percent(preview.returnPct)}{" "}
                  <span
                    className="muted"
                    style={{
                      fontSize: 14,
                      lineHeight: "20px",
                      fontWeight: 400,
                    }}
                  >
                    vs holding {percent(preview.holdReturnPct)}
                  </span>
                </div>
              </div>
            )}
            {settingsCard}
          </div>
        </div>
      </div>
    );
  }

  const visible = runs.slice(Math.max(0, runs.length - RANGES[range]));
  // Share of the loaded hours (up to the last 30 days) with a position open.
  const invested = exposure(runs);
  const lastRun = runs[runs.length - 1];
  // Gain or loss on open positions at the latest price; a short gains when the price falls.
  const unrealizedUsd = positions.reduce((sum, position) => {
    const now = prices[position.token] ?? position.entryPrice;
    return sum + (position.side === "short" ? position.entryPrice - now : now - position.entryPrice) * position.quantity;
  }, 0);
  // The newest hour always leads the log, even when every market held; it replaced the
  // separate "Latest decision" card.
  const logRuns = [...runs]
    .reverse()
    .filter(
      (run, index) =>
        index === 0 ||
        showHolds ||
        !summary.trades ||
        run.decisions.some((decision) => decision.action !== "hold"),
    )
    .slice(0, showHolds || !summary.trades ? LOG_HOURS : LOG_TRADE_HOURS);

  return (
    <div className="container page">
      {header}
      {telegramCard}
      {isOwner && pauseDialog}
      {confirmDialog}
      {isOwner && liveDialog}
      {isOwner && tokenDialog}
      {isOwner && publishDialog}
      {isOwner && limitDialog}
      {canAsk && <AskAgent agentId={agent.id} agentName={agent.name} market={summary.tokens[0]?.symbol ?? null} />}
      <div className="agent-layout">
        <div className="stack">
          <div className="card stack">
            <div className="stat-grid">
              <Stat label="Value" value={usd(summary.equity)} />
              <Stat
                label={`Return since ${dayAt(Date.parse(agent.created_at) / 1000)}`}
                value={percent(summary.returnPct)}
                className={tone(summary.returnPct)}
              />
              <Stat
                label="vs holding"
                value={points(summary.edge)}
                className={tone(summary.edge)}
              />
              <Stat
                label="Worst drop"
                value={percent(-summary.maxDrawdownPct)}
              />
            </div>
            {invested && (
              <p className="note" title="An hour counts as invested when a position was open at its end. Sitting in cash is a choice too.">
                <i className="ph ph-clock" aria-hidden="true" />
                <span>
                  {invested.investedHours === 0
                    ? `In cash all of the last ${invested.hours.toLocaleString("en-US")} hours: no position open.`
                    : invested.investedHours === invested.hours
                      ? `In the market all of the last ${invested.hours.toLocaleString("en-US")} hours.`
                      : `In the market ${Math.round(invested.investedPct)}% of the last ${invested.hours.toLocaleString("en-US")} hours (${invested.investedHours.toLocaleString("en-US")} hours), in cash the rest.`}
                </span>
              </p>
            )}
            <div className="card-head" style={{ margin: 0 }}>
              <h2 className="card__title">Value over time</h2>
              <div className="tabs" role="tablist" aria-label="Chart range">
                {(Object.keys(RANGES) as (keyof typeof RANGES)[]).map((key) => (
                  <button
                    key={key}
                    className="tab"
                    role="tab"
                    type="button"
                    aria-selected={range === key}
                    onClick={() => setRange(key)}
                  >
                    {key === "all" ? "All" : key.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
            <LineChart
              startTs={visible[0].ts}
              height={240}
              baseline={summary.startCapital}
              series={[
                {
                  label: "Agent",
                  values: visible.map((run) => run.equity),
                  color: "var(--color-purple-rich)",
                },
                {
                  label: "Holding",
                  values: visible.map((run) => run.holdEquity),
                  color: "var(--color-hold-line)",
                  dashed: true,
                },
              ]}
            />
          </div>

          <div className="card">
            <div className="card-head">
              <h2 className="card__title">Decision log</h2>
              {summary.trades ? (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={showHolds}
                    onChange={(event) => setShowHolds(event.target.checked)}
                  />
                  Show hours with no trade
                </label>
              ) : (
                <span className="pill">Latest hours</span>
              )}
            </div>
            <ScrollArea label="Decision log entries">
              {logRuns.map((run) => (
                <div key={run.ts} className="log-run">
                  <span className="log-run__time">
                    {dateAt(run.ts)}
                    {isMarketHours(run.ts) ? "" : " · DEX hours"}
                    {run.ts === lastRun.ts && <span className="pill pill--accent" style={{ marginLeft: 8 }}>Latest</span>}
                  </span>
                  {run.decisions.map((decision, i) => (
                    <DecisionRow
                      key={i}
                      symbol={symbolOf(decision.token)}
                      action={decision.action}
                      reasoning={decision.reasoning}
                      ai={decision.ai}
                      explanation={explainDecision(decision, engineParams, symbolOf(decision.token))}
                      onAskWhy={canAsk && decision.action !== "hold" ? () => openAskAgent(`Why did you ${decision.action} ${symbolOf(decision.token)} on ${dateAt(run.ts)}?`) : undefined}
                    />
                  ))}
                </div>
              ))}
            </ScrollArea>
          </div>

          <OrderLedger
            ledger={ledger}
            live={isLive}
            perps={agent.params.venue === "perps"}
            wallet={agent.trading_wallet}
            empty={
                  <div className="empty">
                    <img
                      src={`/img/icons/${agent.strategy === "mean_reversion" ? "mean-reversion" : agent.strategy === "custom" ? "backtest" : "momentum"}.png`}
                      alt=""
                      width={72}
                      height={72}
                    />
                    <h3 className="card__title">Waiting for its moment</h3>
                    <p>
                      The agent only trades when its rules trigger. Every hour so
                      far ended in a hold; the log above shows why.
                    </p>
                  </div>
            }
          />

          {isLive && (
            <div className="card">
              <div className="card-head">
                <h2 className="card__title">On-chain orders</h2>
                <span className="muted" style={{ fontSize: 14, lineHeight: "20px" }}>
                  Every order sent to Robinhood Chain, filled or not
                </span>
              </div>
              {detail.orders.length ? (
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Hour</th>
                        <th>Side</th>
                        <th>Token</th>
                        <th>Status</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {detail.orders.map((order, i) => (
                        <tr key={i}>
                          <td className="muted">{dateAt(order.decidedTs)}</td>
                          <td>
                            <span className={`decision__action decision__action--${order.side}`}>{order.side}</span>
                          </td>
                          <td>
                            <strong>{order.symbol}</strong>
                          </td>
                          <td>
                            <span className={`pill ${ORDER_PILLS[order.status] ?? ""}`} title={order.error ?? undefined}>
                              {ORDER_LABELS[order.status] ?? order.status}
                            </span>
                            {order.error && <div className="muted" style={{ fontSize: 12, lineHeight: "16px", marginTop: 4 }}>{order.error}</div>}
                          </td>
                          <td>
                            {order.txHash && (
                              <a className="text-link" href={`${EXPLORER_URL}/tx/${order.txHash}`} target="_blank" rel="noopener noreferrer">
                                Tx <i className="ph ph-arrow-up-right" aria-hidden="true" />
                              </a>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="muted">No orders yet. The agent sends one only when its rules want to buy or sell.</p>
              )}
            </div>
          )}
        </div>

        <div className="stack">
          <div className="card">
            <div className="card-head">
              <h2 className="card__title">Holdings</h2>
              <span
                className="mono muted"
                style={{ fontSize: 14, lineHeight: "20px" }}
              >
                {positions.length > 0 && (
                  <>
                    Unrealized <span className={tone(unrealizedUsd)}>{signedUsd(unrealizedUsd)}</span>
                    {" · "}
                  </>
                )}
                Cash {usd(lastRun.cash)}
              </span>
            </div>
            {positions.length ? (
              <div className="table-wrap">
                <table className="table table--compact">
                  <thead>
                    <tr>
                      <th>Stock</th>
                      <th className="num">Price</th>
                      <th className="num">P&amp;L</th>
                      <th className="num">Value</th>
                      {isOwner && isLive && agent.trading_wallet && <th className="sr-only">Actions</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {positions.map((position) => {
                      const now = prices[position.token] ?? position.entryPrice;
                      const short = position.side === "short";
                      // A short gains when the price falls; it is worth the cash it locked plus that gain.
                      const pnlUsd = (short ? position.entryPrice - now : now - position.entryPrice) * position.quantity;
                      // A leveraged short is measured on the margin it locked, so 3x shows three times the price move.
                      const change = position.margin != null ? (pnlUsd / position.margin) * 100 : (short ? 1 - now / position.entryPrice : now / position.entryPrice - 1) * 100;
                      return (
                        <tr key={position.token}>
                          <td>
                            <strong>{position.symbol}</strong>
                            {short && <span className="decision__action decision__action--short" style={{ marginLeft: 8 }}>short</span>}
                          </td>
                          {/* Now on top, entry below: one column instead of two keeps the table inside the sidebar. */}
                          <td className="num">
                            {price(now)}
                            <div className="muted" style={{ fontSize: 12, lineHeight: "16px" }}>from {price(position.entryPrice)}</div>
                          </td>
                          {/* Dollars first, percent below in smaller type, so the table does not get wider. */}
                          <td className={`num ${tone(change)}`}>
                            {signedUsd(pnlUsd)}
                            <div style={{ fontSize: 12, lineHeight: "16px", opacity: 0.75 }}>{percent(change)}</div>
                          </td>
                          <td className="num">
                            {usd(position.margin != null ? Math.max(0, position.margin + pnlUsd) : short ? position.quantity * (2 * position.entryPrice - now) : position.quantity * now)}
                          </td>
                          {isOwner && isLive && agent.trading_wallet && (
                            <td className="num">
                              {!short && <SellPositionButton agentId={agent.id} wallet={agent.trading_wallet} loginMethod={loginMethod} token={position.token} symbol={position.symbol} quantity={position.quantity} />}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="cash-state">
                <div className="cash-state__bar">
                  <span style={{ width: "100%" }} />
                </div>
                <div className="growth__row" style={{ border: 0, padding: 0 }}>
                  <span className="muted">Cash</span>
                  <strong>100%</strong>
                </div>
                <p
                  className="muted"
                  style={{ fontSize: 13, lineHeight: "18px" }}
                >
                  Fully in cash. It buys the moment its rules trigger.
                </p>
              </div>
            )}
          </div>
          {settingsCard}
        </div>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  className = "",
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div className="stat">
      <span className="stat__label">{label}</span>
      <span className={`stat__value ${className}`}>{value}</span>
    </div>
  );
}

export function DecisionRow({
  symbol,
  action,
  reasoning,
  ai,
  explanation = null,
  onAskWhy,
}: {
  symbol: string;
  action: string;
  reasoning: string;
  ai?: Decision["ai"];
  /** Plain-words details (lib/engine/explain.ts); null hides the Details toggle. */
  explanation?: Explanation | null;
  /** Agent page: opens "Ask this agent" with a question about this decision. */
  onAskWhy?: () => void;
}) {
  return (
    <div className="decision">
      <span className={`decision__action decision__action--${action}`}>
        {action}
      </span>
      <span>
        <strong>{symbol}</strong> <span className="muted">{reasoning}</span>
        {ai && (
          <span className="decision__ai">
            <span
              className={`pill ${ai.verdict === "approved" ? "pill--accent" : "pill--warn"}`}
            >
              <i className="ph ph-sparkle" aria-hidden="true" /> AI {ai.verdict}
            </span>{" "}
            {ai.verdict === "approved" ? ai.reasoning : null}
            <span className="decision__ai-model">
              {aiModel(ai.model)?.label ?? ai.model}
            </span>
          </span>
        )}
        {onAskWhy && (
          <button className="decision__ask" type="button" onClick={onAskWhy}>
            <i className="ph ph-chat-circle-dots" aria-hidden="true" /> Ask why
          </button>
        )}
        {explanation && (
          <details className="decision__details">
            <summary>Details</summary>
            {explanation.paragraphs.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
            {explanation.checks.length > 0 && (
              <ul className="decision__checks" aria-label="Rules checked this hour">
                {explanation.checks.map((check) => (
                  <li key={check.text} className={check.met ? "is-met" : undefined}>
                    <i className={`ph ${check.met ? "ph-check" : "ph-x"}`} aria-hidden="true" />
                    <span className="sr-only">{check.met ? "Met: " : "Not met: "}</span>
                    {check.text}
                  </li>
                ))}
              </ul>
            )}
          </details>
        )}
      </span>
    </div>
  );
}

/**
 * A card section with a capped height that scrolls on its own (decision lists can run to
 * 14 markets an hour). A fade at the bottom shows there is more, until the end is reached
 * or everything fits. Focusable so keyboard users can scroll it.
 */
function ScrollArea({ label, className = "", children }: { label: string; className?: string; children: React.ReactNode }) {
  const [atEnd, setAtEnd] = useState(false);
  const check = (element: HTMLDivElement | null) => {
    if (!element || element.scrollHeight === 0) return;
    const end = element.scrollTop + element.clientHeight >= element.scrollHeight - 8;
    if (end !== atEnd) setAtEnd(end);
  };
  return (
    <div
      className={`log-scroll ${className}${atEnd ? " log-scroll--end" : ""}`}
      role="region"
      aria-label={label}
      tabIndex={0}
      ref={check}
      onScroll={(event) => check(event.currentTarget)}
    >
      {children}
    </div>
  );
}
