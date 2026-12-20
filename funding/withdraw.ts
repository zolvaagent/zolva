import type { SpiceWithdrawalSubmissionReview } from "@spicenet-io/spiceflow-ui";
import { isAddress, zeroAddress, type Address } from "viem";

// Leftovers in the Spice Flow funding wallet go back to the user's own paying
// wallet only, on one of the networks the checkout funds from. Never to the
// Zolva wallet (it only receives deposits) and never to an address typed in.
export function checkWithdrawal(review: SpiceWithdrawalSubmissionReview, payer: Address, owner: Address, chainIds: readonly number[]) {
  const recipient = review.recipient?.toLowerCase();
  if (!isAddress(payer) || payer === zeroAddress || payer.toLowerCase() === owner.toLowerCase()) {
    throw new Error("Reconnect your paying wallet to withdraw.");
  }
  if (!recipient || !isAddress(recipient) || recipient !== payer.toLowerCase()) {
    throw new Error("Withdrawals go only to your paying wallet " + payer + ".");
  }
  if (!chainIds.includes(review.chainId)) throw new Error("Choose one of the listed networks.");
  if (!isAddress(review.token)) throw new Error("Choose a token to withdraw.");
}
