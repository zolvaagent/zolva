/**
 * The one click repair that comes with a refused launch: the server says what to change (lib/agents/create.ts,
 * app/api/agents/route.ts) and the Studio's launch window shows it as a button next to the reason.
 */
export type LaunchFix =
  | { kind: "remove_markets"; symbols: string[] }
  | { kind: "amount"; usd: number }
  /** Another real money agent is running: it is on the dashboard. */
  | { kind: "dashboard" }
  /** A wallet step is missing (permission, money or gas): back to the steps on the page. */
  | { kind: "wallet_steps" };

export function launchFixLabel(fix: LaunchFix): string {
  if (fix.kind === "remove_markets") return `Remove ${fix.symbols.join(", ")}`;
  if (fix.kind === "amount") return `Use $${fix.usd}`;
  return fix.kind === "dashboard" ? "Open my dashboard" : "Go to the wallet step";
}

/** Reads the fix out of an API answer, or null when there is none this page knows. */
export function parseLaunchFix(value: unknown): LaunchFix | null {
  const fix = value as { kind?: unknown; symbols?: unknown; usd?: unknown } | null | undefined;
  if (fix?.kind === "remove_markets" && Array.isArray(fix.symbols) && fix.symbols.length > 0 && fix.symbols.every((symbol) => typeof symbol === "string")) {
    return { kind: "remove_markets", symbols: fix.symbols };
  }
  if (fix?.kind === "amount" && typeof fix.usd === "number" && fix.usd >= 10) return { kind: "amount", usd: fix.usd };
  if (fix?.kind === "dashboard" || fix?.kind === "wallet_steps") return { kind: fix.kind };
  return null;
}
