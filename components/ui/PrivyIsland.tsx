"use client";

import { PrivyProvider, useCreateWallet, useExportWallet, useLogin, useLoginWithSiwe, usePrivy, useSendTransaction, useSignMessage, useSigners, type User } from "@privy-io/react-auth";
import { useEffect, useRef } from "react";
import { getAddress } from "viem";

import { useResolvedTheme } from "@/components/ui/ThemeToggle";
import { ROBINHOOD_CHAIN, ROBINHOOD_CHAIN_ID } from "@/lib/chain";
import { signWithBrowserWallet, WalletError } from "@/lib/wallet-client";

/**
 * Email and Google login through Privy, loaded in the browser only
 * (Providers imports this with `ssr: false`). That keeps Privy's large wallet
 * stack out of the server bundle. It renders nothing itself: it hands
 * login/logout to Providers, and Privy draws its own window when used.
 */

export type PrivyHandle = {
  fundingAddress: string | null;
  login: () => void;
  logout: () => Promise<void>;
  /** Real money spike (owner only): lets Zolva's signer act on the embedded wallet under a policy. */
  addSigner: (address: string, signerId: string, policyIds: string[]) => Promise<void>;
  /** Removes every signer from the embedded wallet. */
  removeSigners: (address: string) => Promise<void>;
  /**
   * Opens Privy's own window with the embedded wallet's private key. The key is
   * shown in an iframe on Privy's domain, so Zolva never sees it. Throws when
   * the Privy session has ended (the user must log in with email or Google again).
   */
  exportWallet: (address: string) => Promise<void>;
  /** Sends a transaction from the embedded wallet on Robinhood Chain; Privy shows its own confirm window. */
  /** `value`: ETH sent along, in wei (native ETH swaps); none for plain contract calls. */
  sendTransaction: (address: string, to: string, data: `0x${string}`, value?: bigint) => Promise<`0x${string}`>;
  /**
   * Signs a plain text message (personal_sign) with the embedded wallet. Privy shows its own confirm window with
   * `ui`'s title, description and button, so the user sees what they sign.
   */
  signMessage: (address: string, message: string, ui: { title: string; description: string; buttonText: string }) => Promise<string>;
  /**
   * Browser wallet accounts: opens a Privy session for `owner` (the wallet they logged in to Zolva with) and
   * makes their embedded trading wallet if there is none. Asks for one signature, or none while the session
   * lasts. Zolva's own login does not change. Throws WalletError, with an empty message when the user closed the prompt.
   */
  openTradingWallet: (owner: string) => Promise<{ address: string; accessToken: string }>;
};

/** The user's embedded Ethereum wallet, lowercase. */
function embeddedAddress(user: User | null | undefined): string | null {
  const wallet = user?.linkedAccounts.find((account) => account.type === "wallet" && account.chainType === "ethereum" && account.walletClientType === "privy");
  return wallet?.type === "wallet" ? wallet.address.toLowerCase() : null;
}

/** Whether the user logged in to Privy with this browser wallet. */
const holdsBrowserWallet = (user: User | null, owner: string) =>
  Boolean(user?.linkedAccounts.some((account) => account.type === "wallet" && account.walletClientType !== "privy" && account.address.toLowerCase() === owner.toLowerCase()));

type PrivyIslandProps = {
  appId: string;
  onReady: (handle: PrivyHandle) => void;
  onAccessToken: (accessToken: string) => void;
  onFailure: (message: string | null) => void;
};

export default function PrivyIsland({ appId, ...bridge }: PrivyIslandProps) {
  // Privy draws its own login window; keep it in the same theme as the page.
  const theme = useResolvedTheme();
  return (
    <PrivyProvider
      appId={appId}
      config={{
        loginMethods: ["email", "google"],
        appearance: { theme, accentColor: "#8075ff", logo: "/img/brand/zolva-mark.png" },
        // Email and Google users get a wallet, which becomes their account.
        embeddedWallets: { ethereum: { createOnLogin: "users-without-wallets" } },
        // Paying with ZOLVA sends a transaction on Robinhood Chain from the embedded wallet.
        defaultChain: ROBINHOOD_CHAIN,
        supportedChains: [ROBINHOOD_CHAIN],
      }}
    >
      <PrivyBridge {...bridge} />
    </PrivyProvider>
  );
}

function PrivyBridge({ onReady, onAccessToken, onFailure }: Omit<PrivyIslandProps, "appId">) {
  const { ready, authenticated, user, getAccessToken, logout } = usePrivy();
  const fundingAddress = ready && authenticated ? embeddedAddress(user) : null;
  const { addSigners, removeSigners } = useSigners();
  const { exportWallet } = useExportWallet();
  const { sendTransaction } = useSendTransaction();
  const { signMessage } = useSignMessage();
  const { generateSiweMessage, loginWithSiwe } = useLoginWithSiwe();
  const { createWallet } = useCreateWallet();
  // A caller keeps its handle across openTradingWallet, which logs in to Privy and so spans several renders.
  // The wallet calls below read Privy's newest functions and state here, not the ones from before that login.
  const latest = useRef({ ready, authenticated, user, createWallet, getAccessToken, addSigners, removeSigners, exportWallet, sendTransaction, generateSiweMessage, loginWithSiwe });
  useEffect(() => {
    latest.current = { ready, authenticated, user, createWallet, getAccessToken, addSigners, removeSigners, exportWallet, sendTransaction, generateSiweMessage, loginWithSiwe };
  });
  // Only react to logins started from our modal. The flag is also kept in sessionStorage, so a
  // login that leaves the page (an OAuth redirect) is still finished when the visitor comes back.
  const pending = useRef(false);
  const isPending = () => pending.current || readPendingLogin();
  const setPending = (value: boolean) => {
    pending.current = value;
    writePendingLogin(value);
  };
  const { login } = useLogin({
    onComplete: async () => {
      if (!isPending()) return;
      setPending(false);
      const accessToken = await getAccessToken();
      if (accessToken) onAccessToken(accessToken);
      else onFailure("Sign in failed. Please try again.");
    },
    onError: (code) => {
      if (!isPending()) return;
      setPending(false);
      // Closing the Privy window is not an error worth showing.
      onFailure(code === "exited_auth_flow" ? null : "Sign in failed. Please try again.");
    },
  });

  useEffect(() => {
    onReady({
      fundingAddress,
      login: () => {
        // Privy not loaded (blocked script, bad app ID): say so instead of doing nothing.
        if (!ready) return onFailure("Email and Google sign in is unavailable right now. Please use a wallet or try again later.");
        setPending(true);
        // A Privy session can outlive Zolva's (after logging out of Zolva only, or switching
        // accounts). Privy then refuses to open its login window ("already logged in"), so end
        // that session first and let the user pick the account again.
        if (authenticated) {
          logout()
            .catch(() => undefined)
            .finally(() => login({ loginMethods: ["email", "google"] }));
          return;
        }
        login({ loginMethods: ["email", "google"] });
      },
      logout,
      addSigner: async (address, signerId, policyIds) => {
        await latest.current.addSigners({ address, signers: [{ signerId, policyIds }] });
      },
      removeSigners: async (address) => {
        await latest.current.removeSigners({ address });
      },
      exportWallet: async (address) => {
        await latest.current.exportWallet({ address });
      },
      sendTransaction: async (address, to, data, value) => {
        const { hash } = await latest.current.sendTransaction({ to, data, chainId: ROBINHOOD_CHAIN_ID, ...(value ? { value } : {}) }, { address });
        return hash;
      },
      signMessage: async (address, message, ui) => {
        const { signature } = await signMessage({ message }, { address, uiOptions: { ...ui, showWalletUIs: true } });
        return signature;
      },
      openTradingWallet: async (owner) => {
        if (!latest.current.ready) throw new WalletError("The secure wallet window is still loading. Try again in a moment.");
        // An email login left unfinished must not pick up this Privy login and switch the Zolva account.
        setPending(false);
        if (latest.current.authenticated && !holdsBrowserWallet(latest.current.user, owner)) {
          await logout();
          await until(() => !latest.current.authenticated && !latest.current.user);
        }
        if (!latest.current.authenticated) {
          // From `latest`: the login function from before a logout still sees the old user and refuses.
          const message = await latest.current.generateSiweMessage({ address: getAddress(owner), chainId: `eip155:${ROBINHOOD_CHAIN_ID}` });
          const signature = await signWithBrowserWallet(owner, message);
          await latest.current.loginWithSiwe({ message, signature });
          await until(() => latest.current.authenticated && holdsBrowserWallet(latest.current.user, owner));
        }
        const address = embeddedAddress(latest.current.user) ?? (await latest.current.createWallet()).address.toLowerCase();
        const accessToken = await latest.current.getAccessToken();
        if (!accessToken) throw new WalletError("Your wallet session has ended. Please try again.");
        return { address, accessToken };
      },
    });
  }, [onReady, onFailure, ready, authenticated, fundingAddress, login, logout, signMessage]);

  return null;
}

/** Waits for Privy's React state to catch up with a finished login or logout. */
async function until(done: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (done()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new WalletError("The secure wallet window did not answer. Reload the page and try again.");
}

const PENDING_KEY = "zolva_privy_login";
/** A started login counts for 10 minutes, long enough for an OAuth round trip. */
const PENDING_MS = 10 * 60 * 1000;

function readPendingLogin(): boolean {
  try {
    const started = Number(sessionStorage.getItem(PENDING_KEY));
    return Number.isFinite(started) && started > 0 && Date.now() - started < PENDING_MS;
  } catch {
    return false;
  }
}

function writePendingLogin(value: boolean): void {
  try {
    if (value) sessionStorage.setItem(PENDING_KEY, String(Date.now()));
    else sessionStorage.removeItem(PENDING_KEY);
  } catch {
    // Storage blocked: the in-memory flag still covers popup logins.
  }
}
