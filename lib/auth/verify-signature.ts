import { verifyMessage, type Hex, type PublicClient } from "viem";

/**
 * Checks a Sign-In with Ethereum signature for `address`.
 *
 * A regular wallet is checked first with plain ECDSA recovery, with no network call. If that fails, the address may
 * be a smart-contract wallet: a token-bound account (ERC-6551) that an NFT's holder signs for, a Safe, or another
 * ERC-1271 wallet. The chain client then asks the wallet's own `isValidSignature` on Robinhood Chain (viem also
 * covers ERC-6492 for a wallet that is not deployed yet). Any error, or no client, counts as not verified.
 */
export async function verifySignIn(
  address: `0x${string}`,
  message: string,
  signature: Hex,
  client?: Pick<PublicClient, "verifyMessage"> | null,
): Promise<boolean> {
  if (await verifyMessage({ address, message, signature }).catch(() => false)) return true;
  if (!client) return false;
  return client.verifyMessage({ address, message, signature }).catch(() => false);
}
