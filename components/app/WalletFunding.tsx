"use client";

import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { isAddress } from "viem";

import { FundingOption, SpiceFlowLogo } from "@/components/app/FundingOption";
import { sameReview, type FundingReview } from "@/lib/live/funding-review";
import { fundingBalance } from "@/lib/live/funding-balance";
import { currentFundingSession } from "@/lib/live/funding-session";
import { configuredFundingOrigin, fundingAvailable, fundingOrigin } from "@/lib/live/funding-origins";

// Retain only the open review across popup reloads in this Studio document.
// No browser storage, signing data or payment status. The SDK owns recovery.
const openReviews = new Map<string, FundingReview>();
// The checkout can ask Studio to re-read balances. Reuse one chain read for this
// long so a busy or misbehaving popup cannot flood the public RPC.
const balanceReuseMs = 3_000;

type Props = {
  owner: string;
  revision?: string;
  targetUsd: number;
  onDelivered: (usdg: bigint, eth: bigint) => void;
};

export function WalletFunding({ owner, revision, targetUsd, onDelivered }: Props) {
  const checkout = fundingOrigin(configuredFundingOrigin(), typeof window === "undefined" ? "" : window.location.origin);
  const [session, setSession] = useState<{ popup: Window; initialTarget: number } | null>(null);
  const popup = session?.popup;
  const initialTarget = session?.initialTarget;
  const [notice, setNotice] = useState("");
  const delivered = useEffectEvent(onDelivered);
  const [available, setAvailable] = useState(false);
  const [peerReview, setPeerReview] = useState(false);

  useEffect(() => {
    if (!checkout || !isAddress(owner) || typeof BroadcastChannel === "undefined" || !currentFundingSession(revision)) return;
    let active = true;
    void fundingAvailable(checkout).then(enabled => {
      if (active) setAvailable(enabled);
    });
    return () => { active = false; };
  }, [checkout, owner, revision]);

  useEffect(() => {
    if (!checkout || !isAddress(owner) || typeof BroadcastChannel === "undefined") return;
    const recipient = owner;
    const key = recipient.toLowerCase();
    const valid = () => currentFundingSession(revision);
    // Another open Studio can point this view at the exact SDK action even
    // before it appears in wallet history. Only the backend can resolve it.
    const views = new BroadcastChannel(`zolva-review:${key}:${revision ?? ""}`);
    let port: MessagePort | undefined;
    const forget = (review: FundingReview) => {
      if (sameReview(review, openReviews.get(key))) {
        openReviews.delete(key);
        setPeerReview(false);
      }
    };
    views.onmessage = ({ data }) => {
      if (!valid()) return;
      const local = openReviews.get(key);
      if (data === "lookup") {
        if (local?.actionId || local?.idempotencyKey) views.postMessage(local);
      } else if (data?.resolved) {
        forget(data.resolved);
      } else if (!local && isAddress(data?.executor) && data.executor.toLowerCase() !== key &&
        typeof data.usdg === "bigint" && typeof data.eth === "bigint" &&
        (typeof data.actionId === "string" || typeof data.idempotencyKey === "string")) {
        // Keep this SDK reference if the other Studio closes before this popup.
        openReviews.set(key, data);
        setPeerReview(true);
        port?.postMessage("check-delivery");
      }
    };
    views.postMessage("lookup");
    if (!popup) return () => views.close();
    const stop = () => {
      setSession(null);
      setNotice("Your session changed. Reload Studio to check your wallet.");
    };
    let active = true;
    let lastRead: { at: number; read: ReturnType<typeof fundingBalance> } | null = null;
    const readBalance = () => {
      if (!lastRead || Date.now() - lastRead.at > balanceReuseMs) {
        const read = fundingBalance(recipient);
        // A failed read is never reused.
        read.catch(() => { if (lastRead?.read === read) lastRead = null; });
        lastRead = { at: Date.now(), read };
      }
      return lastRead.read;
    };
    function receive(event: MessageEvent) {
      if (event.source !== popup || event.origin !== checkout || event.data !== "spice-funding-ready-v2") return;
      if (!valid()) return stop();
      port?.close();
      const { port1, port2 } = new MessageChannel();
      port = port1;
      let ownReview: FundingReview | undefined;
      port1.onmessage = async ({ data, ports }) => {
        if (!active || port !== port1 || popup?.closed || data?.owner !== recipient || ports.length !== 1) return;
        if (!valid()) {
          ports[0].postMessage(false);
          return stop();
        }
        if (data.type === "review") {
          const reply = ports[0];
          // A checkout opened before a pause may still check its original delivery.
          if (!data.resolved) {
            const enabled = await fundingAvailable(checkout!);
            if (!active || port !== port1 || popup?.closed || !valid()) return reply.postMessage(false);
            setAvailable(enabled);
            if (!enabled) return reply.postMessage("paused");
          }
          if (data.resolved) {
            forget(data.resolved);
            views.postMessage({ resolved: data.resolved });
          } else if (data.review) {
            if (openReviews.has(key)) return reply.postMessage(false);
            const original: FundingReview = data.review;
            ownReview = original;
            openReviews.set(key, original);
            // Only the port that passed review can attach the SDK reference.
            reply.onmessage = ({ data: reference }) => {
              if (!active || port !== port1 || !valid() || openReviews.get(key) !== original) return;
              if (!reference) {
                openReviews.delete(key);
                if (original.actionId || original.idempotencyKey) views.postMessage({ resolved: original });
                reply.close();
              } else {
                original.actionId = reference.actionId;
                original.idempotencyKey = reference.idempotencyKey;
                views.postMessage(original);
              }
            };
            return reply.postMessage("bound");
          }
          return ports[0].postMessage(true);
        }
        if (data.type !== "delivered" && data.type !== "sync") return;
        // The checkout can request a refresh, never supply a balance or start an agent.
        try {
          const { usdg, eth } = await readBalance();
          if (!active || port !== port1) return;
          if (!valid()) return stop();
          delivered(usdg, eth);
          const review = openReviews.get(key);
          ports[0].postMessage({ usdg, eth, interrupted: review !== ownReview ? review : undefined });
          if (data.type === "delivered") setNotice("Wallet balances refreshed.");
        } catch {
          ports[0].postMessage(false);
          setNotice("Could not verify delivery. Check your balances before funding again.");
        }
      };
      popup?.postMessage({ type: "zolva-funding-v2", owner: recipient, targetUsd: initialTarget }, checkout!, [port2]);
    }
    window.addEventListener("message", receive);
    const check = window.setInterval(() => {
      if (!valid()) return stop();
      if (popup.closed) { setSession(null); setNotice(""); }
    }, 1000);
    return () => {
      active = false;
      views.close();
      window.clearInterval(check);
      window.removeEventListener("message", receive);
      port?.postMessage("closed");
      port?.close();
    };
  }, [popup, owner, initialTarget, checkout, revision]);

  if (!checkout || !isAddress(owner) || typeof BroadcastChannel === "undefined") return null;
  if (!currentFundingSession(revision)) return <SpiceFlowCard><span role="status">Reload Studio to check your wallet before funding.</span></SpiceFlowCard>;
  const canCheck = peerReview || openReviews.has(owner.toLowerCase());
  if (!available && !popup && !canCheck) return null;
  const open = () => {
    if (!currentFundingSession(revision)) return setNotice("Reload Studio to check your wallet before funding.");
    if (popup && !popup.closed) return popup.focus();
    if (!available && !openReviews.has(owner.toLowerCase())) return;
    const next = window.open(checkout, "_blank", "popup,width=490,height=780");
    setSession(next ? { popup: next, initialTarget: targetUsd } : null);
    setNotice(next ? (canCheck ? "Check the original payment in Spice Flow." : "Review the fees and confirm in Spice Flow.") : "Allow pop-ups to open Spice Flow.");
  };
  return (
    <SpiceFlowCard notice={notice}>
      <button type="button" className="button button--ghost" onClick={open}>{popup ? "View funding" : available ? "Fund with Spice Flow" : "Check delivery"}</button>
    </SpiceFlowCard>
  );
}

/** Spice Flow's card in the funding step. It lives here so that it disappears whenever WalletFunding renders nothing. */
function SpiceFlowCard({ notice, children }: { notice?: string; children: ReactNode }) {
  return (
    <FundingOption logo={<SpiceFlowLogo />} title="From an EVM chain" note="Opens Spice Flow. Pay from a wallet you already use.">
      {children}
      {notice && <span className="muted fund-notice" role="status">{notice}</span>}
    </FundingOption>
  );
}
