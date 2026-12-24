// Renders the share card of /2026 from lib/wrapped/2026.json with headless Edge (as render-brand.mjs does):
// public/img/wrapped-2026.png, 2400 x 1260. It is both the link preview and the "Save the card" download.
//
//   npm run wrapped:card      (after npm run wrapped:freeze; then bump ?v= in app/2026/page.tsx)
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { MARK_PATH } from "../lib/wrapped/figures.ts";
import { gridPoints } from "../lib/wrapped/scenes.ts";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const out = fileURLToPath(new URL("../public/img/wrapped-2026.png", import.meta.url));
const data = JSON.parse(readFileSync(new URL("../lib/wrapped/2026.json", import.meta.url), "utf8"));

const signed = (pct) => `${pct < 0 ? "−" : "+"}${Math.abs(pct).toFixed(1)}%`;
const rows = [
  [`${Math.round(data.agentHours / 8766)} years`, `of watching the market, in ${Math.round(data.hours / 24)} days`],
  [`1 in ${Math.round(data.decisions / data.trades)}`, "decisions became a trade"],
  [signed(data.best.pct), `trade of the year, ${data.best.symbol}`],
  [signed(data.worst.pct), `one to forget, ${data.worst.symbol}`],
];

const html = `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Inter:opsz,wght@14..32,500;14..32,700&display=block" rel="stylesheet">
<style>
  * { box-sizing: border-box; margin: 0; }
  body { position: relative; width: 1200px; height: 630px; padding: 60px 64px; overflow: hidden; background: #9896ff; color: #121116; font: 500 21px/1.3 Inter, sans-serif; }
  h1 { font-size: 88px; line-height: 0.96; letter-spacing: -0.045em; }
  dl { display: grid; grid-template-columns: 196px auto; gap: 18px 0; align-items: baseline; margin-top: 44px; }
  dt { font-weight: 700; font-size: 40px; line-height: 1; letter-spacing: -0.04em; }
  footer { position: absolute; left: 64px; bottom: 44px; font-size: 17px; }
  svg { position: absolute; right: 56px; top: 78px; width: 470px; height: 470px; }
</style></head><body>
<h1>Zolva 2026,<br>wrapped</h1>
<dl>${rows.map(([value, text]) => `<dt>${value}</dt><dd>${text}</dd>`).join("")}</dl>
<svg viewBox="0 0 1 1"></svg>
<footer>zolvaagent.app/2026. Virtual dollars, real prices. Past results don’t predict future ones.</footer>
<script>
  ${gridPoints.toString()}
  const size = 400, context = Object.assign(document.createElement("canvas"), { width: size, height: size }).getContext("2d");
  context.scale(size / 640, size / 640); context.translate(-181, -181);
  context.fill(new Path2D(${JSON.stringify(MARK_PATH)}), "evenodd");
  const pixels = context.getImageData(0, 0, size, size).data;
  const { points, step } = gridPoints((x, y) => pixels[(Math.floor(y) * size + Math.floor(x)) * 4 + 3] > 128, size, ${data.hours});
  document.querySelector("svg").innerHTML = points.map(([x, y]) => '<circle cx="' + x + '" cy="' + y + '" r="' + step * 0.36 + '" fill="#121116"/>').join("");
</script></body></html>`;

const work = mkdtempSync(join(tmpdir(), "zolva-wrapped-"));
try {
  const page = join(work, "card.html");
  writeFileSync(page, html);
  execFileSync(EDGE, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=2", "--window-size=1200,630", "--virtual-time-budget=8000", `--user-data-dir=${join(work, "profile")}`, `--screenshot=${out}`, `file:///${page.replaceAll("\\", "/")}`], { stdio: "ignore" });
} finally {
  rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
console.log(out);
