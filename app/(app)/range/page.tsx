import type { Metadata } from "next";
import Link from "next/link";

import { getMarket } from "@/lib/data/market";
import { dayAt, percent, points, price, tone } from "@/lib/format";
import {
  parseRangeQuery,
  pieceLevels,
  RANGE_TEST_AFTER_HOURS,
  RANGE_TEST_HORIZON_HOURS,
  RANGE_TEST_MAX_PCT,
  RANGE_TEST_MAX_PIECES,
  testRange,
  type RangeQuery,
} from "@/lib/range-test";
import { db } from "@/lib/supabase";

export const metadata: Metadata = {
  title: "Test this range",
  description: "How a range order would have done had it been placed at every hour of the last 30 days: how often it filled, what happened next, and against holding. Hypothetical, not advice.",
};
export const dynamic = "force-dynamic";

const TIDEWELL_URL = "https://tidewellfi.app";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * "Test this range" (/range?token=0x…&side=buy&from=5&to=15&pieces=4), linked from Tidewell's Range Orders.
 * The token is looked up by address among the markets Zolva prices (the allowlist), never by symbol. Reads the
 * page market from the edge cache (lib/data/market.ts), shared with every agent page: no database read of its own.
 */
export default async function RangePage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const address = (one(params.token) ?? "").toLowerCase();
  const parsed = parseRangeQuery({ side: one(params.side), from: one(params.from), to: one(params.to), pieces: one(params.pieces) });
  const market = await getMarket(db());
  const markets = market.tokens.filter((token) => token.closes.some((close) => close != null)).sort((a, b) => a.symbol.localeCompare(b.symbol));
  const token = /^0x[0-9a-f]{40}$/.test(address) ? markets.find((candidate) => candidate.address.toLowerCase() === address) : undefined;
  const query: RangeQuery | null = "query" in parsed ? parsed.query : null;
  const result = token && query ? testRange(token.closes, market.startTs, query) : null;
  const latest = token ? [...token.closes].reverse().find((close) => close != null) ?? null : null;
  const buy = query?.side !== "sell";

  return (
    <div className="container page">
      <div className="page__head">
        <div>
          <h1 className="page__title">Test this range</h1>
          <p className="page__lead">
            How a range order would have done had it been placed at every hour of the last 30 days, on Zolva&apos;s hourly prices from Robinhood Chain. Hypothetical, not advice.
          </p>
        </div>
        <a className="button button--primary" href={TIDEWELL_URL} rel="noopener">
          Back to Tidewell
        </a>
      </div>

      <div className="stack">
        <RangeForm markets={markets.map(({ address: value, symbol }) => ({ address: value, symbol }))} address={token?.address ?? address} query={query} />

        {"error" in parsed && <p className="field-error">{parsed.error}</p>}
        {address && !token && (
          <p className="strategy-prompt__note">
            {/^0x[0-9a-f]{40}$/.test(address)
              ? "This token is not covered: Zolva tests only the stock tokens, ETH and BTC it prices hourly. Pick one of those above."
              : "Pick a token above (links name it by its address, token=0x…)."}
          </p>
        )}

        {token && query && !result && <p className="strategy-prompt__note">{token.symbol} does not have enough hourly prices yet to test a range.</p>}

        {token && query && result && (
          <>
            <section className="rules-summary" aria-labelledby="range-setup">
              <h2 className="rules-summary__title" id="range-setup">
                {buy ? "Buy" : "Sell"} {token.symbol}, {query.fromPct}% to {query.toPct}% {buy ? "below" : "above"} the price, in {query.pieces} {query.pieces === 1 ? "piece" : "pieces"}
              </h2>
              <p className="strategy-prompt__note">
                {latest !== null && (
                  <>
                    Placed now at {price(latest)}, the pieces would sit at {pieceLevels(latest, query).map(price).join(", ")}.{" "}
                  </>
                )}
                Tested by placing it at each of {result.placements} hours from {dayAt(result.firstPlacement)} to {dayAt(result.lastPlacement)}, each left open for {RANGE_TEST_HORIZON_HOURS / 24} days.
              </p>
            </section>

            <div className="dash-stats">
              <div className="dash-stat dash-stat--accent">
                <span className="stat__label">Reached the range</span>
                <span className="dash-stat__value">{percent((result.filledAny / result.placements) * 100, { signed: false, digits: 0 })}</span>
                <span className="dash-stat__note muted">
                  {result.filledAny} of {result.placements} placements filled at least one piece within {RANGE_TEST_HORIZON_HOURS / 24} days; {result.filledAll} filled every piece
                  {result.medianHoursToFill !== null ? `. Median wait: ${result.medianHoursToFill} hours` : ""}.
                </span>
              </div>
              <div className="dash-stat">
                <span className="stat__label">What happened next</span>
                <span className="dash-stat__value">
                  {result.after.judged ? percent((result.after.bounced / result.after.judged) * 100, { signed: false, digits: 0 }) : "–"}{" "}
                  <span className="muted" style={{ fontSize: 18, fontWeight: 450 }}>
                    {buy ? "bounced" : "fell back"}
                  </span>
                </span>
                <span className="dash-stat__note muted">
                  {result.after.judged
                    ? `${RANGE_TEST_AFTER_HOURS} hours after the first fill the price was back ${buy ? "above" : "below"} that piece ${result.after.bounced} times and ${buy ? "lower" : "higher"} ${result.after.kept} times (average ${percent(result.after.averageChangePct ?? 0)}).`
                    : "Nothing filled, so there is nothing to judge."}
                </span>
              </div>
              <div className="dash-stat">
                <span className="stat__label">{buy ? "Range vs buying at once" : "Range vs holding"}</span>
                <span className={`dash-stat__value ${tone(result.outcome.rangePct - result.outcome.holdPct)}`}>{points(result.outcome.rangePct - result.outcome.holdPct)}</span>
                <span className="dash-stat__note muted">
                  Average after {RANGE_TEST_HORIZON_HOURS / 24} days: the range {percent(result.outcome.rangePct)} ({buy ? "unfilled pieces kept as cash" : "unsold pieces still held"}),{" "}
                  {buy ? "buying at once" : "holding"} {percent(result.outcome.holdPct)}. The range did better in {result.outcome.rangeBetter} of {result.placements} placements.
                </span>
              </div>
            </div>
          </>
        )}

        <section className="rules-summary" aria-labelledby="range-limits">
          <h2 className="rules-summary__title" id="range-limits">
            What this does not test
          </h2>
          <ul className="strategy-prompt__note">
            <li>Fills are judged on hourly closes: a dip inside an hour that came back before the hour ended is missed.</li>
            <li>Pieces are spaced evenly across the range (the Even shape); Fast in is not modelled.</li>
            <li>The Uniswap fees a range order earns while it waits, and swap costs, are not counted.</li>
            <li>The last 30 days are one stretch of one market. They say little about the next 30. Nothing here is a promise or advice.</li>
          </ul>
          <p className="strategy-prompt__note">
            Prices: <Link href="/docs/markets-and-prices">how Zolva reads them</Link>. Plain price statistics, not a Zolva agent.
          </p>
        </section>
      </div>
    </div>
  );
}

/** A plain GET form: changing the range reloads the page with new link parameters (no script needed). */
function RangeForm({ markets, address, query }: { markets: { address: string; symbol: string }[]; address: string; query: RangeQuery | null }) {
  return (
    <form className="rules-summary" method="get" action="/range" aria-label="Range to test">
      <div style={{ display: "grid", gap: "var(--space-200)", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", alignItems: "end" }}>
        <label className="stack" style={{ gap: "var(--space-75)" }}>
          <span className="label">Token</span>
          <select className="input" name="token" defaultValue={address}>
            <option value="">Pick a token</option>
            {markets.map((market) => (
              <option key={market.address} value={market.address}>
                {market.symbol}
              </option>
            ))}
          </select>
        </label>
        <label className="stack" style={{ gap: "var(--space-75)" }}>
          <span className="label">Side</span>
          <select className="input" name="side" defaultValue={query?.side ?? "buy"}>
            <option value="buy">Buy as it falls</option>
            <option value="sell">Sell as it rises</option>
          </select>
        </label>
        <label className="stack" style={{ gap: "var(--space-75)" }}>
          <span className="label">From %</span>
          <input className="input" name="from" type="number" min={0} max={RANGE_TEST_MAX_PCT} step="0.1" defaultValue={query?.fromPct ?? 5} />
        </label>
        <label className="stack" style={{ gap: "var(--space-75)" }}>
          <span className="label">To %</span>
          <input className="input" name="to" type="number" min={0.1} max={RANGE_TEST_MAX_PCT} step="0.1" defaultValue={query?.toPct ?? 15} />
        </label>
        <label className="stack" style={{ gap: "var(--space-75)" }}>
          <span className="label">Pieces</span>
          <input className="input" name="pieces" type="number" min={1} max={RANGE_TEST_MAX_PIECES} step="1" defaultValue={query?.pieces ?? 4} />
        </label>
        <button className="button button--dark" type="submit" style={{ height: 48 }}>
          Test
        </button>
      </div>
    </form>
  );
}
