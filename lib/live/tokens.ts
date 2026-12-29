import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Addresses a real money agent can trade: enabled tokens on a Uniswap v3 pool, which is what SwapRouter02 and the
 * wallet policy allow. The one list behind the Studio, the launch check and the wallet policy.
 */
export async function liveTokenAddresses(db: SupabaseClient): Promise<string[]> {
  const { data, error } = await db.from("tokens").select("address").eq("enabled", true).eq("pool_kind", "v3");
  if (error) throw new Error(`Loading the real money markets failed: ${error.message}`);
  return (data as { address: string }[]).map((row) => row.address);
}
