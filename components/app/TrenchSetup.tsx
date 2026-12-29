"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import { DEFAULT_BIO } from "@/components/app/TrenchCreate";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { useAuth } from "@/components/ui/Providers";
import { EXPLORER_URL } from "@/lib/chain";
import { shortAddress } from "@/lib/format";
import { hasInjectedWallet, sendFromBrowserWallet, WalletError } from "@/lib/wallet-client";
import { TRENCHES_OPEN } from "@/lib/trench/open";

type AgentForSetup = {
  id: string;
  name: string;
  status: "setup" | "active" | "paused" | "halted" | "closed";
  walletAddress: string | null;
  onRushr: boolean;
  setupDone: boolean;
  rushrHandle: string | null;
};

const noSubscription = () => () => {};

type WalletStatus = { eth: number; ethUsd: number; startNeedsEth: number } | null;

async function post(agentId: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const response = await fetch(`/api/trench/agents/${agentId}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const result = (await response.json().catch(() => ({}))) as Record<string, unknown> & { error?: string };
  if (!response.ok) throw new Error(result.error ?? "That did not work. Please try again.");
  return result;
}

/**
 * One trench agent's setup and controls. The server makes the wallet and the Rushr profile (no
 * Privy popups); here the user finishes a setup that stopped half way, funds the wallet, then
 * starts, pauses, sells everything or withdraws.
 */
export function TrenchSetup({ agent, minCapitalUsd, maxCapitalUsd }: { agent: AgentForSetup; minCapitalUsd: number; maxCapitalUsd: number }) {
  const router = useRouter();
  const { privy, address, fundingAddress } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();
  const [wallet, setWallet] = useState<WalletStatus>(null);
  const [handle, setHandle] = useState("");
  const [bio, setBio] = useState(DEFAULT_BIO);
  // null until the user types: the field then shows the suggested amount.
  const [typedEth, setTypedEth] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // Rabby, MetaMask...: only known in the browser, never on the server render.
  const browserWallet = useSyncExternalStore(noSubscription, hasInjectedWallet, () => false);

  const refreshWallet = useCallback(() => {
    if (!agent.walletAddress) return;
    fetch(`/api/trench/agents/${agent.id}`)
      .then((response) => (response.ok ? (response.json() as Promise<{ wallet: WalletStatus }>) : null))
      .then((body) => body && setWallet(body.wallet))
      .catch(() => {});
  }, [agent.id, agent.walletAddress]);
  useEffect(refreshWallet, [refreshWallet]);

  const funded = Boolean(wallet && wallet.eth >= wallet.startNeedsEth);
  // While it waits for a deposit, check the balance every 15 seconds.
  useEffect(() => {
    if (funded || agent.status === "closed" || !agent.walletAddress) return;
    const timer = setInterval(refreshWallet, 15_000);
    return () => clearInterval(timer);
  }, [funded, agent.status, agent.walletAddress, refreshWallet]);

  const fundEth = typedEth ?? "";
  const ethFor = (usdAmount: number) => (wallet ? (usdAmount / wallet.ethUsd).toFixed(4) : "…");

  const run = async (label: string, work: () => Promise<void>) => {
    setBusy(label);
    setError(null);
    try {
      await work();
      router.refresh();
      refreshWallet();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(null);
    }
  };

  const finishSetup = () => run("setup", async () => void (await post(agent.id, { step: "setup", handle, bio })));

  const weiToSend = () => {
    const amount = Number(fundEth);
    if (!(amount > 0)) throw new Error("Enter an amount of ETH.");
    return BigInt(Math.round(amount * 1e9)) * 10n ** 9n;
  };

  const fundFromZolva = () =>
    run("fund", async () => {
      const bridge = privy();
      if (!bridge || !address || !agent.walletAddress) throw new Error("Log in with email or Google to send from your Zolva wallet.");
      await bridge.sendTransaction(address, agent.walletAddress, "0x", weiToSend());
    });

  // Rabby, MetaMask or any browser wallet: switches it to Robinhood Chain, then a plain ETH transfer.
  const fundFromBrowser = () =>
    run("browser", async () => {
      if (!agent.walletAddress) return;
      try {
        await sendFromBrowserWallet(agent.walletAddress, "0x", "Sending the ETH failed. Check the wallet has ETH on Robinhood Chain, then try again.", weiToSend());
      } catch (cause) {
        // An empty message means the prompt was closed: nothing to show.
        if (cause instanceof WalletError && !cause.message) return;
        throw cause;
      }
    });

  const copyAddress = async () => {
    if (!agent.walletAddress) return;
    try {
      await navigator.clipboard.writeText(agent.walletAddress);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Copy failed. Select the address and copy it by hand.");
    }
  };

  const archive = async () => {
    const sure = await confirm({
      title: "Archive this agent?",
      points: ["It is hidden from your list and can never trade again.", "Its Rushr profile stays on Rushr."],
      confirmLabel: "Archive agent",
      tone: "danger",
    });
    if (!sure) return;
    await run("archive", async () => {
      await post(agent.id, { step: "archive" });
      router.push("/trenches");
    });
  };

  const withdraw = async () => {
    const sure = await confirm({
      title: "Withdraw and close this agent?",
      points: ["All ETH in the agent wallet goes back to your Zolva wallet.", "The agent closes for good."],
      confirmLabel: "Withdraw and close",
      tone: "danger",
    });
    if (!sure) return;
    await run("withdraw", async () => {
      await post(agent.id, { step: "withdraw" });
    });
  };

  const walletLink = agent.walletAddress ? (
    <a className="text-link" href={`${EXPLORER_URL}/address/${agent.walletAddress}`} target="_blank" rel="noopener noreferrer">
      {shortAddress(agent.walletAddress)}
    </a>
  ) : null;
  const steps = (
      <ol className="trench-steps">
        <li className={agent.setupDone ? "trench-steps__done" : ""}>
          <strong>1. Wallet and Rushr profile</strong>
          {agent.setupDone ? (
            <span className="muted">
              Its own wallet {walletLink}, yours, where Zolva may only trade and send funds back to your Zolva wallet. On Rushr as{" "}
              <a className="text-link" href={`https://app.rushr.trade/u/${agent.rushrHandle}`} target="_blank" rel="noopener noreferrer">
                @{agent.rushrHandle}
              </a>
              .
            </span>
          ) : (
            <>
              <span className="muted">The setup stopped half way. Finish it here{agent.onRushr ? "" : " (pick the Rushr handle again)"}.</span>
              {agent.onRushr ? null : (
                <>
                  <label className="trench-field">
                    <span>Handle (3 to 20: a-z, 0-9, _)</span>
                    <input className="input" value={handle} maxLength={20} onChange={(event) => setHandle(event.target.value.toLowerCase())} />
                  </label>
                  <label className="trench-field">
                    <span>Bio ({bio.length}/160)</span>
                    <input className="input" value={bio} maxLength={160} onChange={(event) => setBio(event.target.value)} />
                  </label>
                </>
              )}
              <button className="button button--primary" type="button" disabled={Boolean(busy) || (!agent.onRushr && handle.length < 3)} onClick={() => void finishSetup()}>
                {busy === "setup" ? "Setting up…" : "Finish setup"}
              </button>
            </>
          )}
        </li>

        {agent.walletAddress && agent.status !== "closed" ? (
          <li className={funded ? "trench-steps__done" : ""}>
            <strong>2. Fund it</strong>
            <span className="muted">
              The agent trades from its own wallet, so the ETH has to be there; Zolva never holds it, and you can withdraw what is left whenever it holds no tokens.{" "}
              {wallet ? `Now ${wallet.eth.toFixed(5)} ETH (about $${(wallet.eth * wallet.ethUsd).toFixed(2)}).` : "Loading the balance…"} Send any amount from ${minCapitalUsd} (about {ethFor(minCapitalUsd)} ETH): what is in the wallet when you press Start is what it trades with, up to ${maxCapitalUsd}.
            </span>
            <div className="trench-address">
              <code>{agent.walletAddress}</code>
              <button className="button button--ghost button--small" type="button" onClick={() => void copyAddress()}>
                <i className={`ph ${copied ? "ph-check" : "ph-copy"}`} aria-hidden="true" />
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <span className="muted trenches-small">Send ETH on Robinhood Chain (chain 4663) from any wallet that is not a Rushr member. The balance updates by itself.</span>
            <div className="trench-inline">
              <label className="trench-amount">
                <input className="input" type="number" min="0" step="0.0001" placeholder={ethFor(minCapitalUsd)} value={fundEth} onChange={(event) => setTypedEth(event.target.value)} aria-label="ETH to send" />
                <span>ETH</span>
              </label>
              {browserWallet ? (
                <button className="button button--primary" type="button" disabled={Boolean(busy)} onClick={() => void fundFromBrowser()}>
                  {busy === "browser" ? "Confirm in your wallet…" : "Send with Rabby / MetaMask"}
                </button>
              ) : null}
              {/* Only when the login wallet is itself the Zolva wallet; browser wallet accounts use the button above. */}
              {fundingAddress && fundingAddress === address ? (
                <button className="button button--ghost" type="button" disabled={Boolean(busy)} onClick={() => void fundFromZolva()}>
                  {busy === "fund" ? "Sending…" : "Send from my Zolva wallet"}
                </button>
              ) : null}
            </div>
          </li>
        ) : null}
      </ol>
  );

  // Once it runs, the setup steps fold away behind "Wallet and funding".
  const running = agent.status !== "setup" || !TRENCHES_OPEN;
  return (
    <section className="card trench-setup" aria-label={running ? "Wallet" : "Set it up"}>
      {dialog}
      {running ? (
        <>
          <h2 className="card__title">Wallet</h2>
          <p className="muted">
            {walletLink ?? "No wallet"}
            {wallet ? ` · ${wallet.eth.toFixed(5)} ETH (about $${(wallet.eth * wallet.ethUsd).toFixed(2)}) not in tokens` : ""}
          </p>
          {/* Archived: nothing to fund any more, only the balance and the way to take it out. */}
          {TRENCHES_OPEN ? (
            <details className="trench-details">
              <summary>Wallet and funding</summary>
              {steps}
            </details>
          ) : null}
        </>
      ) : (
        <>
          <h2 className="card__title">Set it up</h2>
          {steps}
          <p className="muted trenches-small">When it is funded, press Start trading at the top.</p>
        </>
      )}

      <div className="trench-inline">
        {agent.status !== "active" && agent.status !== "closed" && agent.walletAddress ? (
          <button className="button button--ghost" type="button" disabled={Boolean(busy)} onClick={() => void withdraw()}>
            {busy === "withdraw" ? "Withdrawing…" : "Withdraw and close"}
          </button>
        ) : null}
        {agent.status === "closed" || (agent.status === "setup" && !funded) ? (
          <button className="button button--ghost" type="button" disabled={Boolean(busy)} onClick={() => void archive()}>
            <i className="ph ph-archive" aria-hidden="true" />
            {busy === "archive" ? "Archiving…" : "Archive"}
          </button>
        ) : null}
      </div>
      {error ? (
        <p className="loss" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
