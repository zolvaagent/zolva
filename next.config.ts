import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

import { TRENCHES_OPEN } from "./lib/trench/open";

const dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * The git commit this build was made from, for the replay record (lib/data/verify.ts): a local replay checks out the
 * same engine. Marked -dirty when the tree had uncommitted changes; empty (reported as null) outside a git checkout.
 */
function buildCommit(): string {
  try {
    const head = execSync("git rev-parse HEAD", { cwd: dirname }).toString().trim();
    const dirty = execSync("git status --porcelain --untracked-files=no", { cwd: dirname }).toString().trim() !== "";
    return dirty ? `${head}-dirty` : head;
  } catch {
    return "";
  }
}

const nextConfig: NextConfig = {
  env: { ZOLVA_COMMIT: process.env.ZOLVA_COMMIT ?? buildCommit() },
  // The agent builder was called the Forge until 2026-10-16. Old links keep
  // working, query string included (e.g. /forge?stock=NVDA).
  async redirects() {
    // trade.zolvaagent.app is the terminal's own address. It sends visitors to /trade on the main domain rather
    // than serving the page itself, so the Zolva login (a host-only cookie) and Privy's allowed origin stay one.
    // Temporary (307) so the address can later serve the terminal directly without browsers having cached this.
    const tradeHost = [{ type: "host" as const, value: "trade.zolvaagent.app" }];
    return [
      { source: "/forge", destination: "/studio", permanent: true },
      // Old links to the hidden Trenches pages. Temporary, so browsers do not remember it if they come back.
      ...(TRENCHES_OPEN ? [] : [{ source: "/trenches/:path*", destination: "/agents", permanent: false }]),
      { source: "/", has: tradeHost, destination: "https://zolvaagent.app/trade", permanent: false },
      { source: "/:market([A-Za-z]+-PERP|[A-Za-z]+-perp)", has: tradeHost, destination: "https://zolvaagent.app/trade/:market", permanent: false },
      { source: "/:path*", has: tradeHost, destination: "https://zolvaagent.app/trade", permanent: false },
    ];
  },
  async rewrites() {
    // ERC-8004 agentURI and endpoint-domain verification file (lib/erc8004.ts).
    return [{ source: "/.well-known/agent-registration.json", destination: "/api/erc8004/registration" }];
  },
  turbopack: {
    // Pinned so Turbopack does not walk up and pick an unrelated lockfile.
    root: dirname,
  },
};

export default nextConfig;

// Exposes Cloudflare bindings (and .dev.vars secrets) to `next dev`.
initOpenNextCloudflareForDev();
