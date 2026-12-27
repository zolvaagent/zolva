import type { Metadata } from "next";
import Link from "next/link";

import { Callout, DocsArticle, H2 } from "@/components/site/Docs";
import { docPage } from "@/lib/docs";
import { PREMIUM_ENDPOINTS } from "@/lib/x402/catalog";
import { X402_ASSET } from "@/lib/x402/protocol";

const page = docPage("premium-api");
export const metadata: Metadata = { title: `${page.title} · Docs`, description: page.description };

const BASE = "https://zolvaagent.app/api/x402/v1";

const BACKTEST_BODY = `{
  "strategy": "mean_reversion",
  "markets": ["NVDA", "ETH"],
  "days": 30,
  "capital": 10000,
  "maxPositionPct": 33,
  "stopLossPct": 8
}`;

const PAYMENT_HEADER = `{
  "x402Version": 1,
  "scheme": "exact",
  "network": "robinhood",
  "payload": {
    "signature": "0x…",
    "authorization": { "from": "0xYou", "to": "<payTo>", "value": "20000",
      "validAfter": "…", "validBefore": "…", "nonce": "0x<32 random bytes>" }
  }
}`;

/** The paid endpoints over x402, with USDG on Robinhood Chain. */
export default function PremiumApi() {
  return (
    <DocsArticle slug={page.slug}>
      <H2 id="overview">Overview</H2>
      <p>
        The premium API sells fresh analysis per call, paid in USDG on Robinhood Chain with{" "}
        <a href="https://www.x402.org" target="_blank" rel="noopener noreferrer">
          x402
        </a>
        . No account and no key: a person or an AI agent pays for each call with one signature, and Zolva pays the gas. Everything that proves how agents trade stays free in the{" "}
        <Link href="/docs/public-api">Public API</Link>.
      </p>
      <ul>
        {Object.values(PREMIUM_ENDPOINTS).map((endpoint) => (
          <li key={endpoint.path}>
            <code>
              {endpoint.method} {endpoint.path}
            </code>
            : <strong>{endpoint.price} USDG</strong> over x402, or <strong>{endpoint.prepaid} USD</strong> of prepaid credits. {endpoint.description}
            {"proof" in endpoint ? (
              <>
                {" "}
                <a href={endpoint.proof}>Proof page</a>.
              </>
            ) : null}
          </li>
        ))}
      </ul>
      <p>
        <code>GET {BASE}</code> is free and says whether the premium API is open, the prices and Zolva&apos;s receiving address.
      </p>
      <Callout kind="note" title="Open since November 6, 2026">
        Payments settle on Robinhood Chain in about a second. Every payment goes straight from your wallet to Zolva&apos;s address, so each one is on Blockscout.
      </Callout>

      <H2 id="rails">Two ways to pay</H2>
      <ul>
        <li>
          <strong>x402, per call (no account).</strong> Each call is paid in USDG with one signature and settled on chain. Best for agents that call now and then. How it works is below.
        </li>
        <li>
          <strong>Prepaid credits (API key).</strong> Send <code>Authorization: Bearer zk_…</code> with a key that holds the <code>premium</code> scope (make one in{" "}
          <Link href="/settings#api-keys">Settings</Link>). The lower prepaid price comes out of your account&apos;s paid credits, which you <Link href="/settings#credits">top up</Link> with USDG or ZOLVA. There is no
          payment per call, so it is cheaper and faster for agents that poll every hour. Free credits do not pay for API calls.
        </li>
      </ul>
      <p>
        With a key, the answer carries <code>X-Zolva-Credits-Charged</code> and <code>X-Zolva-Credits-Left</code> (USD). Too few credits answers <code>402</code> with code{" "}
        <code>out_of_credits</code>; a key without the premium scope answers <code>403</code>. Both charge nothing, and a call that fails on our side is refunded. Over{" "}
        <Link href="/docs/mcp">MCP</Link>, the same key adds the paid tools <code>get_signal_detail</code> and <code>get_signal_portfolio</code>, paid the same way.
      </p>

      <H2 id="paying">How paying with x402 works</H2>
      <ol>
        <li>
          Call the endpoint. Without payment it answers <code>402 Payment Required</code> with <code>accepts</code>: the price in USDG base units (<code>maxAmountRequired</code>, 6
          decimals), <code>payTo</code>, the asset and the network.
        </li>
        <li>
          Sign an EIP-3009 <code>TransferWithAuthorization</code> for exactly that amount to <code>payTo</code>, valid for at most 5 minutes, with a random 32 byte nonce. The EIP-712 domain is
          name <code>Global Dollar</code>, version <code>1</code>, chain id <code>4663</code>, verifying contract USDG (<code className="mono">{X402_ASSET}</code>).
        </li>
        <li>
          Call again with the payment, base64 encoded, in the <code>X-PAYMENT</code> header.
        </li>
        <li>
          Zolva checks the payment, does the work, sends your transfer on chain and only then answers. The <code>X-PAYMENT-RESPONSE</code> header (base64 JSON) holds the transaction hash.
        </li>
      </ol>
      <pre className="docs-code">
        <code>{PAYMENT_HEADER}</code>
      </pre>
      <ul>
        <li>
          <strong>Network:</strong> <code>robinhood</code> (Robinhood Chain, chain id 4663); <code>eip155:4663</code> is accepted too. The large x402 facilitators do not support Robinhood Chain yet,
          so Zolva settles payments itself.
        </li>
        <li>
          <strong>Wallets:</strong> regular wallets (65 byte signatures). Smart contract wallets are not supported yet.
        </li>
        <li>
          <strong>You only pay for an answer.</strong> A bad request is refused with <code>400</code> before any payment is asked for. If the work fails on our side, the payment is not sent.
        </li>
        <li>
          Each signed payment works once, whichever x402 version carries it. Reusing it returns <code>402</code> with &ldquo;already used&rdquo;.
        </li>
        <li>
          <strong>Sent but not confirmed yet:</strong> if your transfer was sent but its confirmation is late, the answer is <code>402</code> with <code>settlement_pending</code> and the
          transaction hash. Do not sign a new payment: send the same request with the same payment header again a minute later. You get the result once the transfer lands, or a note
          that nothing was taken if it never does.
        </li>
      </ul>

      <H2 id="x402-v2">x402 v2</H2>
      <p>
        The same endpoints also speak x402 v2, with the same price, USDG and EIP-3009 signature. Only the wrapping differs:
      </p>
      <ul>
        <li>
          Every <code>402</code> also carries a <code>PAYMENT-REQUIRED</code> header: base64 JSON with <code>x402Version: 2</code>, the resource, and one <code>accepts</code> entry with{" "}
          <code>amount</code> (USDG base units), <code>payTo</code>, the asset and network <code>eip155:4663</code>.
        </li>
        <li>
          Send the payment in a <code>PAYMENT-SIGNATURE</code> header, with that entry echoed unchanged as <code>accepted</code>. Only the <code>eip3009</code> transfer method is accepted.
        </li>
        <li>
          The result carries a <code>PAYMENT-RESPONSE</code> header with the transaction hash.
        </li>
        <li>
          Send <code>X-PAYMENT</code> or <code>PAYMENT-SIGNATURE</code>. The same v2 payment in both headers is accepted as v2; two different values are refused with{" "}
          <code>400</code>.
        </li>
      </ul>

      <H2 id="scan">GET /scan</H2>
      <p>
        Every market at the latest hourly close, deepest dip first: <code>symbol</code>, <code>name</code>, <code>address</code>, <code>assetClass</code>, <code>price</code>,{" "}
        <code>change1hPct</code>, <code>change24hPct</code>, <code>zscore48h</code> (distance from the 48 hour average in standard deviations; Lab · Dip Hunter buys below −2.5),{" "}
        <code>rsi14h</code> and <code>trend24h</code> (above or below the 24 hour average). <code>asOf</code> is the hour the closes are from. New closes arrive a few minutes past each hour.
      </p>

      <H2 id="backtest">POST /backtest</H2>
      <p>
        Replays a strategy with Zolva&apos;s engine, the same one the agents and the <Link href="/studio">Studio</Link> use, on the last 1 to 30 days of hourly closes. Body:
      </p>
      <pre className="docs-code">
        <code>{BACKTEST_BODY}</code>
      </pre>
      <ul>
        <li>
          <code>strategy</code>: <code>momentum</code>, <code>mean_reversion</code> or <code>custom</code>. For <code>custom</code>, add <code>rules</code> in the same shape the Studio uses; see{" "}
          <Link href="/docs/strategies">Strategies</Link>.
        </li>
        <li>
          <code>markets</code>: 1 to 3 symbols or token addresses from <Link href="/markets">Markets</Link>. Only Zolva&apos;s allowlisted tokens are accepted, never a lookalike.
        </li>
        <li>
          Optional, with defaults: <code>days</code> (30), <code>capital</code> (10000), <code>maxPositionPct</code> (33), <code>stopLossPct</code> (8).
        </li>
        <li>
          Optional <code>compact</code> (<code>true</code> or <code>false</code>, default <code>false</code>): a short answer for clients that read only the start of an answer (some AI agents read about
          8,000 characters). Same <code>settings</code> and <code>result</code>, then <code>exits</code> (closing trades by what closed them: signal, stop_loss, take_profit, max_hold), the newest 10
          trades with the engine&apos;s reasoning, and the equity once a day. <code>compact</code> at the top says how many trades there were in all. About 4 thousand characters, however many trades.
          The price is the same.
        </li>
      </ul>
      <p>
        The answer has <code>result</code> (<code>returnPct</code>, <code>holdReturnPct</code>, <code>edgePts</code>, <code>maxDrawdownPct</code>, <code>winRatePct</code>,{" "}
        <code>roundTrips</code>), every trade with the engine&apos;s reasoning, and the equity curve every 4 hours next to holding. Every trade pays 0.5% for fees and slippage.
      </p>
      <H2 id="signals">GET /signals/vol-trend</H2>
      <p>
        The Vol Trend rule on the 6 Lighter perps of the Vol Trend Portfolio 2x agent, the only strategy family that passed Zolva&apos;s 6 year test. Every answer comes from the same engine
        function and settings as that agent&apos;s paper twin, so the signal and the agent cannot disagree. The free <Link href="/docs/public-api">Public API</Link> has the short form (
        <code>/api/public/v1/signals/vol-trend</code>); the paid answer adds, per market:
      </p>
      <ul>
        <li>
          <code>entry</code> (what an agent with no position does this hour: <code>long</code>, <code>short</code> or <code>none</code>) and <code>held</code> (what the paper twin holds).
        </li>
        <li>
          <code>levels</code>: <code>longAbove</code> and <code>shortBelow</code>, the 1,200 hour average plus and minus 3%. Between them the rule keeps what it holds.
        </li>
        <li>
          <code>position</code>: the twin&apos;s side, <code>since</code>, <code>entryPrice</code>, <code>movePct</code> since entry, <code>exposurePct</code> (notional as a percent of its
          equity) and <code>valuePct</code>.
        </li>
        <li>
          <code>entrySize</code>: what the rule opens this hour from an empty account, as <code>exposurePct</code> and <code>marginPct</code> of equity (volatility target, split over 6
          markets, 2x).
        </li>
        <li>
          <code>funding</code>: the 7 day funding rate in percent a year and <code>shortsAllowed</code>. The rule only shorts while shorts are not paying longs.
        </li>
      </ul>
      <p>
        Plus <code>grossExposurePct</code>, <code>cashPct</code> and <code>source</code> with the{" "}
        <a href="https://zolvaagent.app/agents/5ae87c74-4d8e-4f6d-86ab-25bdde995dea/proof">paper twin&apos;s proof page</a> and the{" "}
        <a href="https://zolvaagent.app/agents/5367c640-2be9-43a4-8323-c5c6ddeb33da/proof">real money twin&apos;s</a>. The answer changes once an hour and is cached for 5 minutes.
      </p>
      <Callout kind="note" title="A trend rule, not a top or bottom call">
        Vol Trend goes long or short after a move is under way and exits after it breaks, so it misses the turn on both ends. It is built to hold the middle of big moves.
      </Callout>

      <H2 id="portfolio">GET /signals/vol-trend/portfolio</H2>
      <p>
        The paper twin&apos;s open positions at its own weights, scaled to <code>?capital=</code> (100 to 1,000,000 USD, default 10,000): per position <code>side</code>, <code>since</code>,{" "}
        <code>entryPrice</code>, <code>price</code>, <code>movePct</code>, <code>exposurePct</code>, <code>notionalUsd</code> and <code>valueUsd</code>; then <code>cashUsd</code> and the markets
        it holds nothing in, with what the rule says there.
      </p>

      <Callout kind="warn" title="Not predictions">
        A backtest replays the past with paper money, and a signal reports what a rule says and what a paper agent holds. Results are hypothetical, past results do not predict future
        ones, and nothing here is investment advice.
      </Callout>
    </DocsArticle>
  );
}
