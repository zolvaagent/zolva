import { privateKeyToAccount } from "viem/accounts";
import { describe, expect, it, vi } from "vitest";

import { verifySignIn } from "./verify-signature";

const owner = privateKeyToAccount(`0x${"12".repeat(32)}`);
const other = privateKeyToAccount(`0x${"34".repeat(32)}`);
const CONTRACT_WALLET = "0xc0b60dd250e1f8baaf1011b70e1ee298b8258e06"; // an ERC-6551 token-bound account on Robinhood Chain
const message = "zolvaagent.app wants you to sign in with your Ethereum account";

describe("verifySignIn", () => {
  it("accepts a regular wallet by ECDSA recovery, with no chain call", async () => {
    const client = { verifyMessage: vi.fn() };
    const signature = await owner.signMessage({ message });
    expect(await verifySignIn(owner.address, message, signature, client)).toBe(true);
    expect(client.verifyMessage).not.toHaveBeenCalled();
  });

  it("asks the chain for a smart-contract wallet, and trusts only its answer", async () => {
    const signature = await owner.signMessage({ message });
    const yes = { verifyMessage: vi.fn().mockResolvedValue(true) };
    expect(await verifySignIn(CONTRACT_WALLET, message, signature, yes)).toBe(true);
    expect(yes.verifyMessage).toHaveBeenCalledWith({ address: CONTRACT_WALLET, message, signature });
    const no = { verifyMessage: vi.fn().mockResolvedValue(false) };
    expect(await verifySignIn(CONTRACT_WALLET, message, signature, no)).toBe(false);
  });

  it("refuses a wrong signer, a failed chain call, or no client", async () => {
    const signature = await other.signMessage({ message });
    expect(await verifySignIn(owner.address, message, signature, null)).toBe(false);
    const broken = { verifyMessage: vi.fn().mockRejectedValue(new Error("rpc down")) };
    expect(await verifySignIn(CONTRACT_WALLET, message, signature, broken)).toBe(false);
    expect(await verifySignIn(CONTRACT_WALLET, message, signature)).toBe(false);
  });
});
