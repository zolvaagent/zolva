import type { Asset, BuildActionCallsContext, Call, relayerService } from "@spicenet-io/spiceflow-ui";
import { encodeAbiParameters, encodeFunctionData, encodePacked, erc20Abi, isAddress, parseAbi, parseAbiParameters, parseUnits, zeroAddress, type Address } from "viem";

import { ROBINHOOD_CHAIN_ID, USDG } from "../lib/live/contracts.ts";
import { UNIVERSAL_ROUTER, WETH } from "../lib/swap-zolva.ts";

export const fundingToken = { chainId: ROBINHOOD_CHAIN_ID, address: USDG, symbol: "USDG", decimals: 6 } as const;

type DeliveryService = Pick<typeof relayerService, "getWalletActions" | "getIntentRecoveryStatus">;

export async function hasUnresolvedDelivery(
  service: DeliveryService, owner: Address, signal: AbortSignal, purpose: "funding" | "withdrawal" = "funding",
) {
  const actions = await service.getWalletActions(owner, { signal });
  for (const action of actions) {
    if (!action.autoContinue || action.status !== "error") continue;
    const steps = action.intents[0]?.steps;
    if (action.intents.length !== 1 || !steps?.length || steps.some((step, index) => step.index !== index)) {
      throw new Error("Previous payment details are incomplete.");
    }
    // Withdrawals can return funds on a different network from Studio.
    if (purpose === "funding" && steps.at(-1)?.chainId !== ROBINHOOD_CHAIN_ID) continue;
    // A stopped route can still own a debit even if credit failed or the source hash is missing.
    const recovery = await service.getIntentRecoveryStatus(action.actionId, 0, { signal });
    if (recovery !== "completed" && recovery !== "cancelled") return true;
  }
  return false;
}

export function shortfall(target: string, usdgRaw: string, ethWei: string, minimumEth: number) {
  if (!/^\d{1,12}(\.\d{0,6})?$/.test(target) || Number(target) < 10) return null;
  const usdg = parseUnits(target, 6) - BigInt(usdgRaw);
  const gas = parseUnits(String(minimumEth), 18) - BigInt(ethWei);
  return { usdg: usdg > 0n ? usdg : 0n, gas: gas > 0n ? gas : 0n };
}

// The Zolva wallet is a recipient only, including on the source chain.
export function canFundWith(asset: Asset, owner: Address, payer: Address, executor: Address) {
  const expected = asset.location === "external" ? payer : executor;
  return !!asset.owner && isAddress(asset.owner) && asset.owner !== zeroAddress && asset.owner.toLowerCase() !== owner.toLowerCase() &&
    asset.owner.toLowerCase() === expected.toLowerCase();
}

export type GasPurchase = { fee: number; maximum: bigint };

// The signed Spice intent already binds the expiry of the whole batch.
const routerAbi = parseAbi(["function execute(bytes commands,bytes[] inputs) payable"]);

function transfer(to: Address, amount: bigint): Call {
  return { to: USDG, value: 0n, data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [to, amount] }) };
}

// Only the separate Spice executor runs these calls, in one atomic destination batch.
export function fundingCalls(owner: Address, executor: Address, usdg: bigint, gas: bigint, purchase: GasPurchase | null, amount: bigint, context: BuildActionCallsContext): Call[] {
  // Universal Router treats addresses 1 and 2 as aliases for the caller and itself.
  if (!isAddress(owner) || BigInt(owner) <= 2n || !isAddress(executor) || executor === zeroAddress ||
    executor.toLowerCase() === owner.toLowerCase() || context.executorAddress?.toLowerCase() !== executor.toLowerCase() ||
    context.userAddress.toLowerCase() !== owner.toLowerCase() || context.beneficiary?.toLowerCase() !== owner.toLowerCase() ||
    context.chainId !== ROBINHOOD_CHAIN_ID || context.destinationToken.toLowerCase() !== USDG ||
    usdg < 0n || amount <= 0n || amount !== usdg + (purchase?.maximum ?? 0n)) {
    throw new Error("Wallet or funding amount changed. Review the deposit again.");
  }
  const calls = usdg ? [transfer(owner, usdg)] : [];
  if (!gas && !purchase) return calls;
  if (!purchase || purchase.maximum <= 0n || gas <= 0n) throw new Error("A gas quote is required.");

  // V3 exact output takes a reversed path. Pay from the router's prefunded
  // balance, unwrap to the user and return the unused gas budget in USDG.
  const path = encodePacked(["address", "uint24", "address"], [WETH, purchase.fee, USDG]);
  const inputs = [
    // Router 2.1.2 expects a price limit array. The single hop is bounded by amountInMax.
    encodeAbiParameters(parseAbiParameters("address, uint256, uint256, bytes, bool, uint256[]"), [UNIVERSAL_ROUTER, gas, purchase.maximum, path, false, []]),
    encodeAbiParameters(parseAbiParameters("address, uint256"), [owner, gas]),
    encodeAbiParameters(parseAbiParameters("address, address, uint256"), [USDG, owner, 0n]),
  ];
  calls.push(transfer(UNIVERSAL_ROUTER, purchase.maximum), {
    to: UNIVERSAL_ROUTER, value: 0n,
    data: encodeFunctionData({ abi: routerAbi, functionName: "execute", args: ["0x010c04", inputs] }),
  });
  return calls;
}
