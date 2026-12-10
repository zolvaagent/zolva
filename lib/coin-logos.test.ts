import { existsSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const root = new URL("../", import.meta.url);

describe("coin logos", () => {
  const source = readFileSync(new URL("components/ui/TickerAvatar.tsx", root), "utf8");
  const files = [...source.matchAll(/src: "(\/img\/coins\/[^"]+)"/g)].map((match) => match[1]);

  it("lists the PONS logo", () => {
    expect(files).toContain("/img/coins/PONS.png");
  });

  it("has a file in public/ for every logo the avatar points at", () => {
    expect(files.length).toBeGreaterThan(5);
    for (const file of files) expect(existsSync(new URL(`public${file}`, root)), file).toBe(true);
  });

  it("keeps the PONS logo a real PNG (a wrong download would show a broken image)", () => {
    const bytes = readFileSync(new URL("public/img/coins/PONS.png", root));
    expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect(bytes.length).toBeLessThan(200_000);
  });
});
