"use client";

import { getEmbeddedConnectedWallet, useCreateWallet, usePrivy, useLoginWithSiwe, useWallets } from "@privy-io/react-auth";
import { assetPositionId, getBestUniV3ExactOutputQuote, relayerService, SpiceFlowProvider, SpiceWithdraw, UNIV3_ROBINHOOD_CONFIG, useSpiceAccount, useSpiceSupply, type Asset } from "@spicenet-io/spiceflow-ui";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { formatEther, formatUnits, getAddress, type Address } from "viem";
import { createConfig, http, injected, useAccount, useConfig, useConnect, useDisconnect, useSignMessage, WagmiProvider } from "wagmi";
import { getAccount } from "wagmi/actions";

import { fundingBalance } from "@/lib/live/funding-balance";
import { shortAddress } from "@/lib/format";
import { ROBINHOOD_CHAIN_ID, USDG } from "@/lib/live/contracts";
import { canFundWith, fundingCalls, fundingToken, hasUnresolvedDelivery, shortfall } from "./calls";
import { fundingChains } from "./chains";
import { WETH } from "@/lib/swap-zolva";

import { canReleaseReview, originalDelivery, type FundingReview } from "./recovery";
import { FundingFees } from "./FundingFees";
import { reviewFundingFees } from "./fees";
import { matchesExecutor, matchesPayer, separateWallet } from "./identity";
import { checkWithdrawal } from "./withdraw";

const chainIds = fundingChains.map((chain) => chain.id);
const rpcOverrides = Object.fromEntries(fundingChains.map((chain) => [chain.id, chain.rpcUrls.default.http[0]]));
// Set production before the first child reads the SDK's shared transport.
const paused = "Spice Flow funding is unavailable. You can still fund manually in Studio.";
const apiUrl = "https://tx-submission-api.spicenet.io";
relayerService.setBaseUrl(apiUrl);

const makeConfig = () => createConfig({
  chains: fundingChains,
  transports: Object.fromEntries(fundingChains.map((chain) => [chain.id, http(rpcOverrides[chain.id])])) as Record<typeof chainIds[number], ReturnType<typeof http>>,
  connectors: [injected()],
  storage: null,
});
const usdg = (amount: bigint) => formatUnits(amount, 6) + " USDG";

function quoteGas(amountOut: bigint, feeTiers = UNIV3_ROBINHOOD_CONFIG.feeTiers) {
  return getBestUniV3ExactOutputQuote({
    chainId: ROBINHOOD_CHAIN_ID, config: UNIV3_ROBINHOOD_CONFIG, feeTiers,
    tokenIn: USDG, tokenOut: WETH, amountOut,
  });
}

type FundingAccount = { payer: Address; executor: Address };
type FundingProps = { owner: Address; targetUsd: number; port: MessagePort; valid: () => boolean };
type Balance = Awaited<ReturnType<typeof fundingBalance>> & { interrupted?: FundingReview };

function checkStudio({ port, owner }: FundingProps, type: "review" | "delivered" | "sync", review?: FundingReview, resolved?: FundingReview) {
  return new Promise<unknown>((resolve, reject) => {
    const { port1, port2 } = new MessageChannel();
    const timeout = setTimeout(() => {
      port1.close();
      reject(new Error("Reconnect your approved wallet in Studio."));
    }, 25_000);
    port1.onmessage = ({ data }) => {
      clearTimeout(timeout);
      if (review && data === "bound") return resolve(port1);
      port1.close();
      resolve(data);
    };
    port.postMessage({ type, owner, review, resolved }, [port2]);
  });
}

export default function SpiceFunding(props: FundingProps) {
  const [config] = useState(makeConfig);
  const [client] = useState(() => new QueryClient());
  return (
    <WagmiProvider config={config} reconnectOnMount={false}>
      <QueryClientProvider client={client}>
        <small>SPICE FLOW &nbsp; / &nbsp; ROBINHOOD CHAIN</small>
        <h1>Fund your Zolva wallet</h1>
        <div className="recipient"><span className="muted">Your Zolva wallet</span><code>{props.owner}</code></div>
        <FundingSession {...props} />
      </QueryClientProvider>
    </WagmiProvider>
  );
}

// A replacement popup has no original hook to resume. It can only read the
// original SDK action and ask Studio to verify the two destination balances.
function InterruptedFunding({ studio, review }: { studio: FundingProps; review: FundingReview }) {
  const delivery = useQuery({
    queryKey: ["interrupted", studio.owner],
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async ({ signal }) => {
      const result = await originalDelivery(relayerService, review, AbortSignal.any([signal, AbortSignal.timeout(15_000)]));
      const current = await checkStudio(studio, "sync") as Balance | false;
      if (!current || !studio.valid()) throw new Error("Studio unavailable");
      if (result === "unresolved" ||
          (result === "completed" && (current.usdg < review.usdg || current.eth < review.eth))) return "unresolved";
      if (await checkStudio(studio, "review", undefined, review) !== true) throw new Error("Studio unavailable");
      return result;
    },
  });
  const completed = delivery.data === "completed";
  const cancelled = delivery.data === "cancelled";
  return <>
    <p role="status">{completed ? "Funding confirmed. Both balances are updated." :
      cancelled ? "The previous payment was cancelled. Check your balances before funding again." :
      delivery.isFetching ? "Checking the original payment…" :
      "Delivery is unconfirmed. Do not send another payment."}</p>
    {completed || cancelled ? <button type="button" className="button" onClick={() => window.close()}>Return to Studio</button> :
      <button type="button" className="text-link" disabled={delivery.isFetching} onClick={() => void delivery.refetch()}>Check delivery</button>}
  </>;
}

function FundingSession(props: FundingProps) {
  const { authenticated, ready, user, logout } = usePrivy();
  // Keep the checkout attached to its original wallets even if the extension
  // changes accounts. Keep the same SDK instance for pending payment recovery.
  const [bound, setBound] = useState<(FundingAccount & { checkOnly?: boolean }) | null>(null);
  const bind = useCallback((account: FundingAccount | null) => setBound(previous => account ? previous ?? account : null), []);
  const { createWallet } = useCreateWallet();
  const { generateSiweMessage, loginWithSiwe } = useLoginWithSiwe();
  const config = useConfig();
  const { address: payer, chainId } = useAccount();
  const requirePayer = () => {
    const current = getAccount(config);
    if (!props.valid() || !payer || current.address !== payer || current.chainId !== chainId) {
      throw new Error("Paying wallet changed.");
    }
  };
  const connect = useConnect();
  // A browser extension can announce the same provider through EIP-6963
  // and window.ethereum. Keep distinct wallets even when their names match.
  const discovered = connect.connectors.filter(candidate => candidate.id !== "injected");
  const legacy = (window as Window & { ethereum?: unknown }).ethereum;
  const duplicate = useQuery({
    queryKey: ["injected-provider", ...discovered.map(candidate => candidate.uid)],
    enabled: !!legacy && discovered.length > 0,
    queryFn: async () => {
      const providers = await Promise.all(discovered.map(candidate => candidate.getProvider().catch(() => undefined)));
      return providers.includes(legacy);
    },
    staleTime: Infinity,
  });
  const choices = discovered.length && (!legacy || duplicate.data) ? discovered : connect.connectors;
  const [connectorUid, setConnectorUid] = useState("");
  const { disconnect } = useDisconnect();
  const { signMessageAsync } = useSignMessage();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { wallets, ready: walletReady } = useWallets();
  const wallet = getEmbeddedConnectedWallet(wallets)?.address.toLowerCase() as Address | undefined;
  const balance = useQuery({
    queryKey: ["recipient", props.owner], queryFn: async () => {
      const value = await checkStudio(props, "sync") as Balance | false;
      if (!value || typeof value.usdg !== "bigint" || typeof value.eth !== "bigint") throw new Error("Wallet unavailable.");
      return value;
    },
    retry: 1, refetchOnWindowFocus: false, refetchOnReconnect: false, staleTime: Infinity,
  });

  const { refetch: reloadStudio } = balance;
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.data === "check-delivery" && !bound) void reloadStudio();
    };
    props.port.addEventListener("message", receive);
    return () => props.port.removeEventListener("message", receive);
  }, [props.port, reloadStudio, bound]);

  // A reopened popup can still have a Privy session for the original
  // payment. Check that account before letting a different payer replace it.
  const leaveAccount = async () => {
    if (!authenticated) return true;
    if (!walletReady || !user) return false;
    const prior = user.linkedAccounts.find(a => a.type === "wallet" && a.chainType === "ethereum" && a.walletClientType === "privy");
    if (prior?.type === "wallet") {
      const address = prior.address.toLowerCase() as Address;
      if (!separateWallet(address, props.owner) || (wallet && address !== wallet)) return false;
      const signal = AbortSignal.timeout(15_000);
      const pending = await relayerService.getWalletActions(address, { pendingOnly: true, signal });
      if (pending.length || await hasUnresolvedDelivery(relayerService, address, signal)) return false;
    }
    requirePayer();
    await logout();
    return true;
  };
  const reconnect = "Reconnect your original paying wallet to check its payment before switching accounts.";
  const disconnectPayer = async () => {
    if (busy || bound) return;
    setBusy(true);
    setError("");
    try {
      if (await leaveAccount()) disconnect();
      else setError(reconnect);
    } catch {
      setError(reconnect);
    } finally {
      setBusy(false);
    }
  };

  // The only ownership signature is from the separate source wallet. Zolva's
  // login, credentials and trading wallet never enter the signing interface.
  const verify = async () => {
    if (busy || !payer || !chainId || !separateWallet(payer, props.owner)) return;
    setBusy(true);
    setError("");
    try {
      if (!await leaveAccount()) return setError(reconnect);
      requirePayer();
      const message = await generateSiweMessage({ address: getAddress(payer), chainId: `eip155:${chainId}` });
      const permission = await checkStudio(props, "review");
      if (permission === "paused") return setError(paused);
      if (permission !== true || !props.valid()) throw new Error();
      requirePayer();
      const signature = await signMessageAsync({ account: payer, message });
      requirePayer();
      await loginWithSiwe({ message, signature, connectorType: "injected" });
    } catch {
      setError("Wallet verification did not finish. Check your paying wallet and try again.");
    } finally {
      setBusy(false);
    }
  };

  if (!balance.data && balance.isError) return <button type="button" onClick={() => void balance.refetch()}>Try checking balances again</button>;
  if (!balance.data) return <span role="status">Checking your wallet…</span>;
  const status = balance.data;
  if (status.interrupted) return <InterruptedFunding studio={props} review={status.interrupted} />;
  const connector = choices.length === 1 ? choices[0] : choices.find(candidate => candidate.uid === connectorUid);
  const connectionError: Error | null = connect.error;
  const connectButton = (
    <>
      {choices.length > 1 && (
        <label>
          Paying wallet
          <select className="input" value={connector?.uid ?? ""} disabled={busy || connect.isPending}
            onChange={event => { setConnectorUid(event.target.value); connect.reset(); }}>
            <option disabled value="">Choose wallet</option>
            {choices.map(candidate => <option key={candidate.uid} value={candidate.uid}>{candidate.id === "injected" ? "Browser wallet" : candidate.name}</option>)}
          </select>
        </label>
      )}
      <button type="button" className="button button--primary" disabled={busy || connect.isPending || !connector}
        onClick={() => { if (connector) { setError(""); connect.connect({ connector }); } }}>
        {connect.isPending ? "Connecting…" : "Connect paying wallet"}
      </button>
      {connectionError && <span role="alert">
        {connectionError.name === "ProviderNotFoundError" ? "Open this page in a browser with a wallet and try again." :
          connectionError.name === "UserRejectedRequestError" ? "Wallet connection cancelled." :
          "Could not connect. Check your wallet and try again."}
      </span>}
    </>
  );
  const form = (account: FundingAccount, interrupted?: ReactNode) => (
    <SpiceFlowProvider key={account.payer + account.executor} network="mainnet" mode="7702" appName="Zolva" supportedChainIds={chainIds}
      apiUrl={apiUrl} rpcOverrides={rpcOverrides} theme={{ dark: true, primaryColor: "#7054cc" }}>
      <FundingForm {...props} {...account} bind={bind} bound={!!bound} interrupted={interrupted} checkOnly={!!bound?.checkOnly}
        switching={busy} switchError={error} status={status} refresh={() => void balance.refetch()} disconnectPayer={disconnectPayer} />
    </SpiceFlowProvider>
  );
  if (bound) {
    const matches = ready && authenticated && user && walletReady && wallet === bound.executor && payer === bound.payer &&
      matchesExecutor(user, props.owner, payer, wallet);
    // Once interrupted, this window may reconcile the original payment only.
    // An empty backend list is not proof that an in-flight request failed.
    if (!matches && !bound.checkOnly) setBound({ ...bound, checkOnly: true });
    return form(bound, matches ? null : <>
      <p role="alert">Reconnect your original paying wallet {shortAddress(bound.payer)} to check delivery. Do not send another payment.</p>
      {!payer && connectButton}
    </>);
  }
  if (!ready) return <span role="status">Checking your wallet…</span>;
  if (!payer) return (
    <>
      <p>Connect the browser wallet you want to pay from. Your Zolva wallet only receives USDG and ETH.</p>
      {connectButton}
    </>
  );
  const changeWallet = <button type="button" className="text-link" disabled={busy} onClick={disconnectPayer}>Disconnect paying wallet</button>;
  if (!separateWallet(payer, props.owner)) return (
    <>
      <span role="alert">Choose a different paying wallet. Your Zolva wallet can only receive funds.</span>
      {changeWallet}
    </>
  );
  if (!authenticated || !user || !matchesPayer(user, props.owner, payer)) return (
    <>
      <p>Sign a free message with {shortAddress(payer)} to verify your paying wallet with Spice Flow. This does not move funds or approve spending.</p>
      <button type="button" className="button button--primary" disabled={busy || !chainId} onClick={verify}>
        {busy ? "Verifying wallet…" : "Verify paying wallet"}
      </button>
      {error && <span role="alert">{error}</span>}
      {changeWallet}
    </>
  );
  if (!walletReady) return <span role="status">Loading your funding wallet…</span>;
  // A first-time payer may not yet have an embedded wallet for the routed payment.
  const hasWallet = user.linkedAccounts.some(a => a.type === "wallet" && a.chainType === "ethereum" && a.walletClientType === "privy");
  if (!wallet && !hasWallet) {
    const create = async () => {
      if (busy || !props.valid()) return;
      setBusy(true);
      setError("");
      try {
        const permission = await checkStudio(props, "review");
        if (permission === "paused") return setError(paused);
        if (permission !== true || !props.valid()) throw new Error();
        requirePayer();
        await createWallet();
      } catch {
        setError("Could not create your funding wallet. Reopen funding from Studio.");
      } finally {
        setBusy(false);
      }
    };
    return <>
      <p>Create a separate Spice Flow wallet to route your deposit. Your Zolva wallet remains the recipient.</p>
      <button type="button" className="button button--primary" disabled={busy} onClick={create}>
        {busy ? "Creating wallet…" : "Create funding wallet"}
      </button>
      {error && <span role="alert">{error}</span>}
      {changeWallet}
    </>;
  }
  if (!wallet || !matchesExecutor(user, props.owner, payer, wallet)) {
    return <><span role="alert">Could not verify a separate funding wallet. Reconnect your paying wallet.</span>{changeWallet}</>;
  }
  return form({ payer, executor: wallet });
}

// The SDK sources the withdrawal from the authenticated Spice Flow account.
// Only the external wallet verified in this session can receive it.
function Withdraw({ studio, payer, executor, onClose }: FundingAccount & { studio: FundingProps; onClose: (confirmed: boolean) => void }) {
  const config = useConfig();
  const { ownerAddress } = useSpiceAccount();
  const active = useRef(false);
  useLayoutEffect(() => {
    active.current = ownerAddress?.toLowerCase() === executor;
    return () => { active.current = false; };
  }, [ownerAddress, executor]);

  return <SpiceWithdraw
    isOpen
    recipient={payer}
    destinationChainIds={chainIds}
    closeOnBackdropClick={false}
    onClose={() => onClose(false)}
    onWithdrawSuccess={() => { if (active.current) onClose(true); }}
    beforeSubmit={async (review) => {
      // Paying wallet only (never the Zolva wallet), on a network we fund from.
      checkWithdrawal(review, payer, studio.owner, chainIds);
      const { recipient } = review;
      const current = () => active.current && studio.valid() && getAccount(config).address === payer;
      if (!current() || recipient.toLowerCase() !== payer.toLowerCase()) throw new Error("Reconnect your original paying wallet.");
      const signal = AbortSignal.timeout(15_000);
      const [session, pending, stopped] = await Promise.all([
        checkStudio(studio, "sync") as Promise<Balance | false>,
        relayerService.getWalletActions(executor, { pendingOnly: true, signal }),
        hasUnresolvedDelivery(relayerService, executor, signal, "withdrawal"),
      ]);
      if (!current() || !session || typeof session.usdg !== "bigint" || typeof session.eth !== "bigint") {
        throw new Error("Reopen Spice Flow from Studio and verify your paying wallet.");
      }
      if (session.interrupted || pending.length || stopped) throw new Error("Check your previous payment before withdrawing.");
    }}
  />;
}

function FundingForm(props: FundingProps & FundingAccount & {
  status: Balance;
  bind: (account: FundingAccount | null) => void;
  bound: boolean;
  interrupted?: ReactNode;
  checkOnly: boolean;
  switching: boolean;
  switchError: string;
  disconnectPayer: () => void;
  refresh: () => void;
}) {
  const { status, targetUsd, refresh, owner, executor } = props;
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const [confirmed, setConfirmed] = useState(false);
  const [withdrawal, setWithdrawal] = useState<"closed" | "open" | "confirmed">("closed");
  const { payer, bind } = props;
  const config = useConfig();
  const [target, setTarget] = useState(() => String(targetUsd));
  const need = shortfall(target, status.usdg.toString(), status.eth.toString(), 0.00002);
  const [chainId, setChainId] = useState<number>();
  const [source, setSource] = useState<Asset | null>(null);

  const gas = need?.gas ?? 0n;
  const gasQuote = useQuery({
    queryKey: ["gas", gas.toString()],
    enabled: gas > 0n,
    queryFn: async () => {
      const route = await quoteGas(gas);
      // A 0.5% swap limit, rounded up to the next USDG base unit.
      return { fee: route.fee, maximum: (route.amountIn * 1005n + 999n) / 1000n };
    },
    retry: 2,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const purchase = gas && !gasQuote.isError ? gasQuote.data ?? null : null;
  const amount = (need?.usdg ?? 0n) + (purchase?.maximum ?? 0n);
  const paymentAmount = formatUnits(amount, 6);
  // A stopped payout leaves the SDK's pending list before its reservation
  // necessarily clears. Ask the existing recovery owner about recent routes.
  const delivery = useQuery({
    queryKey: ["robinhood-delivery", executor],
    enabled: !!need && amount > 0n,
    retry: 1,
    refetchOnWindowFocus: false,
    // Only this Spice account owns the action. Never query recovery on the receiving wallet.
    queryFn: ({ signal }) => hasUnresolvedDelivery(relayerService, executor, signal),
  });
  const review = useRef<FundingReview | null>(null);
  const response = useRef<MessagePort | null>(null);
  const enteredExecution = useRef(false);
  const [interrupted, setInterrupted] = useState<FundingReview | null>(null);
  const fundingEnabled = withdrawal !== "open" && !props.interrupted && !!need && amount > 0n && (!gas || !!purchase);
  const flow = useSpiceSupply({
    enabled: fundingEnabled,
    destinationToken: fundingToken, recipient: owner, amountDirection: "output", paymentAmount, maxSlippage: 0.005,
    selectedAsset: source && (!gas || purchase) ? { asset: source, amount: paymentAmount } : null,
    includeExternalWalletAssets: true,
    includeCrossChainEmbeddedAssets: true,
    buildActionCalls: (total, context) => fundingCalls(owner, executor, need?.usdg ?? 0n, gas, purchase, total, context),
    beforeSubmit: async ({ feeQuote, selectedAsset }) => {
      if (props.checkOnly || props.interrupted) throw new Error("Check the original payment before funding.");
      // Recheck the reviewed pool before any source funding. Never widen the cap.
      const [current, price, prior] = await Promise.all([
        fundingBalance(owner),
        purchase ? quoteGas(gas, [purchase.fee]).catch(() => null) : null,
        delivery.refetch({ throwOnError: true }),
      ]);
      if (prior.data !== false) throw new Error("Check the previous delivery before funding.");
      if (current.usdg !== status.usdg || current.eth !== status.eth) {
        refresh();
        throw new Error("Wallet status changed. Review the new balance before funding.");
      }
      if (purchase && (!price || price.amountIn > purchase.maximum)) {
        setSource(null);
        void gasQuote.refetch();
        throw new Error("Gas quote changed. Select an asset to review the new amount.");
      }
      if (!selectedAsset || !source || assetPositionId(selectedAsset.asset) !== assetPositionId(source) ||
        !canFundWith(selectedAsset.asset, owner, payer, executor) || !feeQuote || feeQuote !== flow.feeQuote ||
        !reviewFundingFees(selectedAsset.asset, feeQuote, executor) ||
        feeQuote.actionDefinition?.context.executorAddress?.toLowerCase() !== executor ||
        feeQuote.actionDefinition?.context.beneficiary?.toLowerCase() !== owner.toLowerCase() ||
        feeQuote.destinationAmount !== amount) {
        throw new Error("Funding quote changed. Review the deposit again.");
      }
      if (!need || !active.current || !props.valid() || review.current) throw new Error("Check the original payment before funding.");
      const original = { executor, usdg: status.usdg + need.usdg, eth: status.eth + need.gas };
      const channel = await checkStudio(props, "review", original);
      if (channel === "paused") throw new Error(paused);
      if (!(channel instanceof MessagePort)) {
        refresh();
        throw new Error("Reopen funding from Agent Studio.");
      }
      if (!active.current || !props.valid() || getAccount(config).address !== payer) {
        channel.postMessage(null);
        channel.close();
        throw new Error("Return to Agent Studio to check your wallet.");
      }
      response.current = channel;
      review.current = original;
      enteredExecution.current = false;
      bind({ payer, executor });
    },
    onSubmit: () => { enteredExecution.current = true; },
    onSuccess: async () => {
      const current = await checkStudio(props, "delivered") as Balance | false;
      if (!need || !current || current.usdg < status.usdg + need.usdg || current.eth < status.eth + need.gas) {
        throw new Error("Waiting for both balances on Robinhood Chain.");
      }
      response.current?.postMessage(null);
      response.current?.close();
      review.current = null;
      setConfirmed(true);
      setSource(null);
    },
  });

  const { assets, fees, quote, status: progress } = flow;
  const busy = props.switching || progress.pending || progress.isExecuting || progress.finalizing || !!progress.finalizationError || progress.submissionStatus === "unknown";
  useLayoutEffect(() => {
    if (progress.pending || delivery.data) bind({ payer, executor });
  }, [progress.pending, delivery.data, bind, payer, executor]);
  useLayoutEffect(() => {
    const original = review.current;
    if (!original) return;
    if (progress.actionId || progress.idempotencyKey) {
      if (original.idempotencyKey || (original.actionId && !progress.idempotencyKey)) return;
      if (progress.user && progress.user.toLowerCase() !== executor) return;
      review.current = { ...original, actionId: progress.actionId, idempotencyKey: progress.idempotencyKey };
      response.current?.postMessage({ actionId: progress.actionId, idempotencyKey: progress.idempotencyKey });
    } else if (!original.actionId && !original.idempotencyKey && canReleaseReview(progress, enteredExecution.current)) {
      // An error before admission (including a declined prompt) has no delivery to check.
      review.current = null;
      response.current?.postMessage(null);
      response.current?.close();
      bind(null);
    }
  }, [progress, bind, executor]);
  const pending = useRef(false);
  const executing = useRef(false);
  const { refetch: checkDelivery } = delivery;
  useEffect(() => {
    // Recheck once when a submitted payment stops, including in this tab.
    if (executing.current && !progress.isExecuting && (progress.pending || (progress.actionId && progress.error))) {
      void checkDelivery({ cancelRefetch: false });
    }
    executing.current = progress.isExecuting;
    // A previous visit may have ended while the backend was still settling.
    // This tab's onSuccess already verified both balances with Studio.
    if (confirmed) pending.current = false;
    else if (progress.pending) pending.current = true;
    else if (pending.current && !busy && !progress.recoveryChecking && !progress.recoveryError) {
      pending.current = false;
      // The SDK retires its progress on cancellation. Check the original
      // reference before allowing another review, even in the same popup.
      if (review.current && (review.current.actionId || review.current.idempotencyKey)) setInterrupted(review.current);
      void checkDelivery({ cancelRefetch: false });
      refresh();
    }
  }, [progress.isExecuting, progress.pending, progress.actionId, progress.error, progress.recoveryChecking, progress.recoveryError, busy, confirmed, checkDelivery, refresh]);

  // Background tabs can miss a chain read. Ask the SDK to refresh balances only.
  const { refreshWalletAssets } = assets;
  useEffect(() => {
    if (!assets.error || assets.refreshing || busy) return;
    const resume = () => {
      if (!document.hidden && navigator.onLine) void refreshWalletAssets();
    };
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [assets.error, assets.refreshing, busy, refreshWalletAssets]);

  const options = assets.selectable.filter((asset) => canFundWith(asset, owner, payer, executor));
  const tokens = options.filter((asset) => asset.location === "rollup" ? chainId === 0 : asset.chainId === chainId);
  const selected = source && tokens.find((asset) => assetPositionId(asset) === assetPositionId(source));
  // The SDK caps a quote at the selected balance and caches it by position.
  if (!busy && source && selected && source.balance !== selected.balance) setSource(selected);
  const previousSource = useRef<Asset | null>(null);
  const { refreshQuote } = quote;
  useLayoutEffect(() => {
    const previous = previousSource.current;
    previousSource.current = source;
    if (source && previous && assetPositionId(previous) === assetPositionId(source) && previous.balance !== source.balance) {
      refreshQuote();
    }
  }, [source, refreshQuote]);

  if (props.interrupted) return props.interrupted;
  if (withdrawal === "open" && !props.checkOnly) {
    return <Withdraw studio={props} payer={payer} executor={executor} onClose={success => {
      setWithdrawal(success ? "confirmed" : "closed");
      void refreshWalletAssets();
      void flow.refreshStatus();
    }} />;
  }

  // An idle supply controller can stay in its initial checking state when
  // Studio is already funded. Withdraw checks its own wallet history on submit.
  const withdrawalBlocked = busy || props.checkOnly || (fundingEnabled && progress.recoveryChecking) || !!progress.recoveryError ||
    (!confirmed && !!progress.error && props.bound);
  const withdraw = (
    <div className="withdraw">
      <div>
        <strong>Spice Flow wallet · {shortAddress(executor)}</strong>
        <span className="muted" role="status">{withdrawal === "confirmed" ? "Withdrawal confirmed" : "Return to paying wallet"} · {shortAddress(payer)}</span>
      </div>
      <button type="button" disabled={withdrawalBlocked} onClick={() => {
        if (review.current) return setInterrupted(review.current);
        setSource(null);
        setWithdrawal("open");
      }}>Withdraw</button>
    </div>
  );

  if (confirmed) return (
    <>
      <strong role="status">Funding confirmed</strong>
      <p>Both balances are updated. Return to Studio to choose your capital. Trading stays off until you launch.</p>
      <button type="button" className="button" onClick={() => window.close()}>Return to Studio</button>
      {withdraw}
    </>
  );

  if (need && (need.usdg || need.gas) && !progress.isExecuting && !progress.finalizing && !progress.finalizationError &&
    (delivery.data || delivery.isError || progress.pending || (progress.submissionStatus === "unknown" && props.checkOnly))) {
    return (
      <>
        <strong>Funding wallet · {shortAddress(executor)}</strong>
        <div role="status">
          {delivery.data ? "A previous transfer to Robinhood Chain stopped. Recovery is unconfirmed. Do not send another payment." :
            delivery.isError || progress.recoveryError ? "Unable to check previous payments. No new payment will be sent." :
            "A previous wallet transaction is pending. Wait for confirmation before funding."}
        </div>
        <button className="text-link" type="button" disabled={delivery.isFetching}
          onClick={() => {
            void delivery.refetch();
            void flow.refreshStatus();
            // A pending payment refreshes both balances when the SDK reports it settled.
            if (!progress.pending) refresh();
          }}>
          {delivery.isFetching ? "Checking delivery…" : "Check delivery"}
        </button>
      </>
    );
  }

  if (interrupted && need && (need.usdg || need.gas)) return <InterruptedFunding studio={props} review={interrupted} />;

  if (props.checkOnly) return (
    <>
      <p role="status">{progress.finalizationError
        ? "Verifying delivery. Check both balances again before making another deposit."
        : "Your wallet changed during funding. Check the original payment before sending again."}</p>
      <span>{usdg(status.usdg)} and {formatEther(status.eth)} ETH in your Zolva wallet</span>
      <button type="button" className="text-link" disabled={delivery.isFetching || progress.finalizing} onClick={() => {
        void checkDelivery();
        if (progress.finalizationError) flow.retryFinalization();
        else void flow.refreshStatus();
        // The SDK can retire a finalization callback when the wallet changes.
        // Always refresh Studio's chain balances independently of that callback.
        refresh();
      }}>Check delivery</button>
    </>
  );

  if (!need) {
    return <>
      {withdraw}
      <Target target={target} change={setTarget} error="Enter at least 10 USDG with up to six decimal places." />
    </>;
  }
  if (!need.usdg && !need.gas) return (
    <>
      {withdraw}
      <Target target={target} change={setTarget} />
      <span role="status">Your wallet already covers this amount and gas.</span>
    </>
  );

  const stale = source && !selected && flow.selectedAsset?.asset.balanceStatus === "stale";
  // While signing, the SDK retains the submitted quote even if an RPC read
  // removes the source from the list of spendable assets.
  const payment = progress.isExecuting ? source : selected;
  const feeReview = payment && flow.feeQuote ? reviewFundingFees(payment, flow.feeQuote, executor) : null;
  const reviewed = selected && feeReview && fees.ready && !gasQuote.isFetching && flow.feeQuote?.destinationAmount === amount;
  const invalidFee = selected && fees.ready && flow.feeQuote && !feeReview;
  const error = progress.error || fees.error || quote.quoteError || (!selected && assets.error);
  return (
    <>
      {withdraw}
      <p>{usdg(status.usdg)} and {formatEther(status.eth)} ETH in your Zolva wallet</p>
      <Target target={target} change={(value) => { setSource(null); setTarget(value); }} disabled={busy} />
      {!props.bound && <button type="button" className="text-link" disabled={busy} onClick={props.disconnectPayer}>Disconnect paying wallet</button>}
      {props.switchError && <span role="alert">{props.switchError}</span>}
      <div className="wallet-funding__pair">
        <label>
          From network
          <select className="input" value={chainId ?? ""} disabled={busy} onChange={(event) => { setChainId(Number(event.target.value)); setSource(null); }}>
            <option disabled value="">Choose network</option>
            {fundingChains.map((chain) => <option key={chain.id} value={chain.id}>{chain.name}</option>)}
            {options.some((asset) => asset.location === "rollup") && <option value={0}>Spicenet</option>}
          </select>
        </label>
        <label>
          Pay with
          <select className="input" disabled={busy || !tokens.length} value={selected ? assetPositionId(selected) : ""}
            onChange={(event) => setSource(tokens.find((asset) => assetPositionId(asset) === event.target.value) ?? null)}>
            <option disabled value="">{stale ? source.symbol + " · balance unavailable" : assets.loading ? "Loading…" : "Choose asset"}</option>
            {tokens.map((asset) => <option key={assetPositionId(asset)} value={assetPositionId(asset)}>
              {asset.symbol} · {formatUnits(asset.balance, asset.decimals)} {asset.owner && shortAddress(asset.owner)}
            </option>)}
          </select>
        </label>
      </div>
      {chainId !== undefined && !assets.loading && !tokens.length && !assets.error && !stale && <span className="muted">No eligible balance on this network. Choose another network or switch paying wallets.</span>}
      {assets.error && !selected && !busy && (
        <button type="button" className="text-link" disabled={assets.refreshing} onClick={() => void refreshWalletAssets()}>
          {assets.refreshing ? "Refreshing balances…" : "Refresh balances"}
        </button>
      )}
      <span className="muted">To {shortAddress(owner)} on Robinhood Chain</span>
      <div className="wallet-funding__pair">
        <span>Trading balance receives<strong>{usdg(need.usdg)}</strong></span>
        <span>Gas balance receives<strong>{formatEther(need.gas)} ETH</strong></span>
      </div>
      {purchase && <span>USDG converted to native ETH · up to {usdg(purchase.maximum)}</span>}
      {gasQuote.isError && <button type="button" className="text-link" disabled={busy} onClick={() => void gasQuote.refetch()}>Gas quote unavailable. Try again</button>}
      {feeReview && (progress.isExecuting || (!busy && reviewed)) && (
        <>
          <FundingFees review={feeReview} executor={executor} />
          <span className="muted">Smart wallet delegation (EIP-7702) can persist on your Spice Flow wallet. Your Zolva wallet grants no approvals. Funding does not start trading.</span>
          <span className="muted">Any unused funds stay in your Spice Flow wallet ({shortAddress(executor)}). Reconnect this paying wallet and choose Withdraw to send available funds back.</span>
        </>
      )}
      <div role="status">
        {progress.finalizationError ? "Verifying delivery. Check both balances again before making another deposit." :
          progress.recoveryError ? "Unable to check pending funding. No new payment will be sent." :
          busy ? progress.statusMsg || "Funding pending…" :
          invalidFee ? "Cannot verify fee payment. Choose another asset." :
          flow.amount.isInsufficientBalance ? "Insufficient balance including fees." :
          error ? <span className="field-error">{error}</span> :
          progress.recoveryChecking || delivery.isLoading ? "Checking for pending funding…" :
          gasQuote.isFetching || (selected && !reviewed) ? "Getting quote…" : null}
      </div>
      {progress.finalizationError ? (
        <button type="button" className="text-link" onClick={flow.retryFinalization}>Check balances again</button>
      ) : progress.recoveryError ? (
        <button type="button" className="text-link" onClick={() => void flow.refreshStatus()}>Check pending funding</button>
      ) : (
        <button className="button button--primary" type="button" disabled={delivery.data !== false || delivery.isFetching || !reviewed || busy || !flow.canExecute} onClick={() => {
          void flow.submit();
        }}>
          {busy ? "Funding pending…" : "Confirm funding"}
        </button>
      )}
    </>
  );
}

function Target({ target, change, error, disabled }: { target: string; change: (value: string) => void; error?: string; disabled?: boolean }) {
  return (
    <label>
      Target wallet balance (USDG)
      <input className="input" inputMode="decimal" value={target} disabled={disabled} onChange={(event) => change(event.target.value)} />
      {error && <span className="field-error">{error}</span>}
    </label>
  );
}
