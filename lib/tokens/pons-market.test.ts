import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { USDG } from "../live/contracts";
import { stockIsToken0 } from "./official";

/** The values of the one tokens row the PONS migration inserts, by column name. */
function ponsRow(): Record<string, string> {
  const sql = readFileSync(new URL("../../supabase/migrations/20261210000400_pons_market.sql", import.meta.url), "utf8");
  const match = sql.match(/insert into tokens \(([^)]*)\)\s*values \(([^)]*)\)/s);
  if (!match) throw new Error("The PONS migration has no tokens insert");
  const columns = match[1].split(",").map((column) => column.trim());
  const values = match[2].split(",").map((value) => value.trim().replace(/^'|'$/g, ""));
  return Object.fromEntries(columns.map((column, index) => [column, values[index]]));
}

describe("PONS market migration", () => {
  const row = ponsRow();

  it("lists the Pons token by its fixed lowercase address", () => {
    expect(row.address).toBe("0x39dbed3a2bd333467115de45665cc57f813c4571");
    expect([row.symbol, row.name, row.token_decimals]).toEqual(["PONS", "Pons", "18"]);
  });

  it("prices it from a Uniswap v4 pool id, with the token order Uniswap uses", () => {
    expect(row.pool_kind).toBe("v4");
    expect(row.price_pool).toMatch(/^0x[0-9a-f]{64}$/);
    // The pool pairs PONS with USDG; Uniswap puts the lower address first.
    expect(row.stock_is_token0).toBe(String(stockIsToken0(row.address, USDG)));
  });

  it("is a paper crypto market with no Chainlink feed and no official-list claim", () => {
    expect(row.asset_class).toBe("crypto");
    expect(row.enabled).toBe("true");
    expect(row.verified_official).toBe("false");
    // A feed column here would claim a cross-check that does not exist.
    expect(Object.keys(row)).not.toContain("chainlink_feed");
  });
});
