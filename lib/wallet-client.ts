"use client";

import { encodeFunctionData, erc20Abi, getAddress, toHex } from "viem";
import { createSiweMessage } from "viem/siwe";

import { ROBINHOOD_CHAIN, ROBINHOOD_CHAIN_ID } from "@/lib/chain";
import { beginSessionChange } from "@/lib/live/funding-session";
import { linkWalletMessage } from "@/lib/tiers";

type Eip1193Provider = {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
};

// The injected wallet, typed here rather than with a global `Window.ethereum`: Privy's types declare that property as
// `any`, and two global declarations with different types fail the type check depending on file order.
const injectedWallet = (): Eip1193Provider | undefined => (window as Window & { ethereum?: Eip1193Provider }).ethereum;

export class WalletError extends Error {}

export function hasInjectedWallet(): boolean {
  return typeof window !== "undefined" && Boolean(injectedWallet());
}

/**
 * Sign-In with Ethereum through the browser's injected wallet (MetaMask,
 * Rabby, Coinbase Wallet, Brave). Signing is free: no transaction, no gas.
 * Resolves with the signed-in address; throws WalletError with a message for
 * the user, or an empty message when the user just closed the prompt.
 */
export async function signInWithWallet(): Promise<string> {
  const ethereum = injectedWallet();
  if (!ethereum) {
    throw new WalletError("No wallet found in this browser. Install MetaMask, Rabby or Coinbase Wallet, or open Zolva in your wallet's browser.");
  }

  try {
    const [account] = (await ethereum.request({ method: "eth_requestAccounts" })) as string[];
    const { nonce } = (await fetch("/api/auth/nonce").then((r) => r.json())) as { nonce: string };

    const message = createSiweMessage({
      address: getAddress(account),
      chainId: ROBINHOOD_CHAIN_ID,
      domain: window.location.host,
      uri: window.location.origin,
      nonce,
      version: "1",
      statement: "Sign in to Zolva. This is free and does not send a transaction.",
      expirationTime: new Date(Date.now() + 10 * 60 * 1000),
    });
    const signature = await ethereum.request({ method: "personal_sign", params: [message, account] });

    // The browser applies Set-Cookie before the login response body is read.
    const finish = beginSessionChange();
    const response = await fetch("/api/auth/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, signature }),
    }).then((result) => {
      finish(result.ok);
      return result;
    }, (cause: unknown) => {
      finish(false);
      throw cause;
    });
    const body = (await response.json().catch(() => ({}))) as { address?: string; error?: string };
    if (!response.ok || !body.address) throw new WalletError(body.error ?? "Sign in failed. Please try again.");
    return body.address;
  } catch (cause) {
    if (cause instanceof WalletError) throw cause;
    // Code 4001: the user closed or rejected the wallet prompt.
    if ((cause as { code?: number }).code === 4001) throw new WalletError("");
    throw new WalletError("Sign in failed. Please try again.");
  }
}

/**
 * Lets the browser wallet's current account count its ZOLVA for the signed-in Zolva
 * account (linkWalletMessage: free, no transaction). Resolves with the server's new
 * membership state; throws WalletError like signInWithWallet.
 */
export async function linkExtraWallet<T>(account: string): Promise<T> {
  const ethereum = injectedWallet();
  if (!ethereum) throw new WalletError("No wallet found in this browser. Open Zolva in a browser with MetaMask, Rabby or Coinbase Wallet.");
  try {
    const [wallet] = (await ethereum.request({ method: "eth_requestAccounts" })) as string[];
    const { nonce } = (await fetch("/api/auth/nonce").then((r) => r.json())) as { nonce: string };
    const signature = await ethereum.request({ method: "personal_sign", params: [linkWalletMessage(wallet, account, nonce), wallet] });
    const response = await fetch("/api/membership/wallets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ wallet, signature }),
    });
    const body = (await response.json().catch(() => ({}))) as T & { error?: string };
    if (!response.ok) throw new WalletError(body.error ?? "Adding the wallet failed. Please try again.");
    return body;
  } catch (cause) {
    if (cause instanceof WalletError) throw cause;
    if ((cause as { code?: number }).code === 4001) throw new WalletError("");
    throw new WalletError("Adding the wallet failed. Please try again.");
  }
}

/**
 * Signs a plain text message (personal_sign) with the browser wallet, only as `account`. Throws
 * WalletError like signInWithWallet, also when the wallet is switched to another account.
 */
export async function signWithBrowserWallet(account: string, message: string): Promise<string> {
  const ethereum = injectedWallet();
  if (!ethereum) throw new WalletError("No wallet found in this browser. Open Zolva in the browser or wallet app you logged in with.");
  try {
    const [current] = (await ethereum.request({ method: "eth_requestAccounts" })) as string[];
    if (current?.toLowerCase() !== account.toLowerCase()) throw new WalletError("Switch your wallet to the account you logged in with, then try again.");
    return (await ethereum.request({ method: "personal_sign", params: [message, current] })) as string;
  } catch (cause) {
    if (cause instanceof WalletError) throw cause;
    if ((cause as { code?: number }).code === 4001) throw new WalletError("");
    throw new WalletError("The wallet did not sign the message. Please try again.");
  }
}

/** ERC-20 transfer(to, raw) calldata. */
export function transferCall(to: string, raw: bigint): `0x${string}` {
  return encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [to as `0x${string}`, raw] });
}

/** The ERC-20 call that sends `raw` base units to the burn address. */
export function burnCall(burnAddress: string, raw: bigint): `0x${string}` {
  return transferCall(burnAddress, raw);
}

/**
 * Sends one transaction from the browser wallet (MetaMask, Rabby...), switching it to
 * Robinhood Chain first. Resolves with the hash; throws WalletError (empty message when the
 * user closed the prompt). `failure` is the message for anything else.
 */
export async function sendFromBrowserWallet(to: string, data: `0x${string}`, failure: string, value?: bigint): Promise<`0x${string}`> {
  const ethereum = injectedWallet();
  if (!ethereum) throw new WalletError("No wallet found in this browser.");
  try {
    const [from] = (await ethereum.request({ method: "eth_requestAccounts" })) as string[];
    const chainId = toHex(ROBINHOOD_CHAIN_ID);
    try {
      await ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId }] });
    } catch (cause) {
      // 4902: the wallet does not know Robinhood Chain yet.
      if ((cause as { code?: number }).code !== 4902) throw cause;
      await ethereum.request({
        method: "wallet_addEthereumChain",
        params: [{ chainId, chainName: ROBINHOOD_CHAIN.name, nativeCurrency: ROBINHOOD_CHAIN.nativeCurrency, rpcUrls: ROBINHOOD_CHAIN.rpcUrls.default.http, blockExplorerUrls: [ROBINHOOD_CHAIN.blockExplorers.default.url] }],
      });
    }
    // value: ETH sent along (native ETH swaps), as hex wei.
    return (await ethereum.request({ method: "eth_sendTransaction", params: [{ from, to, data, ...(value ? { value: toHex(value) } : {}) }] })) as `0x${string}`;
  } catch (cause) {
    if (cause instanceof WalletError) throw cause;
    if ((cause as { code?: number }).code === 4001) throw new WalletError("");
    throw new WalletError(failure);
  }
}

/** Sends ZOLVA to the burn address from the browser wallet. Resolves with the transaction hash; throws WalletError. */
export async function sendBurnFromBrowserWallet(token: string, burnAddress: string, raw: bigint): Promise<`0x${string}`> {
  return sendFromBrowserWallet(token, burnCall(burnAddress, raw), "Sending the ZOLVA failed. Check you have ZOLVA and a little ETH for gas, then try again.");
}
