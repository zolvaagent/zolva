import type { Metadata } from "next";
import Link from "next/link";

import { Callout, DocsArticle, H2 } from "@/components/site/Docs";
import { ANCHOR_TAG, NOTARY_WALLET } from "@/lib/agents/anchor";
import { VERIFIED_LIVE_MIN_HOURS } from "@/lib/agents/live-check";
import { DROP_MARGIN_POINTS, VERIFY_STALE_HOURS } from "@/lib/agents/proof";
import { VALUE_TOLERANCE } from "@/lib/agents/verify";
import { EXPLORER_URL } from "@/lib/chain";
import { docPage } from "@/lib/docs";

const page = docPage("methodology");
export const metadata: Metadata = { title: `${page.title} · Docs`, description: page.description };

/**
 * How the checks on every proof page (/agents/[id]/proof) work. Text by Research (2026-12-07), written from
 * lib/agents/verify.ts, live-check.ts, tested.ts, proof.ts and fingerprint.ts; the numbers come from those
 * files, so the page stays in step with the code. Twins, pre-registration and the trench scope added 2026-12-08.
 * Static: no database reads.
 */
export default function Methodology() {
  const tolerance = `${(VALUE_TOLERANCE * 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;
  return (
    <DocsArticle slug={page.slug}>
      <p>
        Every agent page links to a proof page. This page explains what the checks on it mean, how they are done, and what they do not prove. All of them use the same{" "}
        <a href="https://github.com/zolvaagent/zolva/tree/main/lib/engine">open source engine</a> that makes the agents&apos; decisions.
      </p>

      <H2 id="replay-paper">Replay check: paper agents</H2>
      <p>
        <strong>What it does.</strong> We take the agent&apos;s own rules and run them again with the engine, hour by hour, on the same prices and funding the agent had. Then we compare the result
        with what the agent recorded.
      </p>
      <p>
        <strong>What &ldquo;matches&rdquo; means.</strong> For every hour the agent ran:
      </p>
      <ul>
        <li>Trades: each trade must match on the hour, the market and the side (buy, sell, short, cover).</li>
        <li>Value: the agent&apos;s value at the end of the hour may differ from the replay by at most {tolerance} (rounding only). Anything larger counts as a difference.</li>
      </ul>
      <p>
        <strong>Which hours decide the result.</strong> Since 14 November 2026, every decision stores the price the agent saw. An hour is <em>verifiable</em> when the price of that hour and of every
        past hour its rules look back on was stored. Verifiable hours are replayed on exactly those stored prices, so a price corrected later cannot make them differ.
      </p>
      <ul>
        <li>
          The result is <strong>match</strong> when every verifiable hour matches, and <strong>differs</strong> when any verifiable hour does not.
        </li>
        <li>
          Older hours, whose look-back reaches back before stored prices, are replayed on today&apos;s prices. A difference there could be a real one, or a price that was corrected after the agent
          acted; we cannot tell which. These hours are reported apart and do not decide the result.
        </li>
        <li>When a stored price differs from today&apos;s price for the same hour, the result lists it as a price correction. The replay used the stored one.</li>
      </ul>
      <p>
        <strong>How often.</strong> The hourly job re-checks two published agents an hour in rotation (private agents are not replayed), so each one is replayed again every day or two. The proof page shows when the last replay ran;
        a result older than {VERIFY_STALE_HOURS} hours is shown as out of date, not as the current state. When hours differ, the proof page lists the most recent ones (up to 20), each with what differed. Anyone can also run the check on a published agent at any time with{" "}
        <code>verify_agent</code> on the <Link href="/docs/mcp">MCP server</Link>.
      </p>
      <Callout title="What it does not prove">A match shows that the record follows the rules as the engine runs them. It does not show that the rules are any good: that is what the backtest is for.</Callout>

      <H2 id="replay-live">Replay check: real money agents</H2>
      <p>Real money agents trade on a real venue, so the check is different. Two things are checked, separately, every hour since the agent went live:</p>
      <ol>
        <li>
          <strong>Decisions follow the rules.</strong> Each hour is replayed with the engine from the exact state the live agent decided from (its cash and positions, synced from the venue and
          stored with the hour), on the prices it stored. Every market&apos;s action (hold, buy, sell, short, cover) must equal the one recorded. Hours from before start states were stored cannot be
          replayed; they are counted apart.
        </li>
        <li>
          <strong>Orders follow the decisions.</strong> Every trade a decision asked for, including a daily resize, must be a recorded fill in that hour, and there must be no fill that no decision
          asked for.
        </li>
      </ol>
      <p>
        <strong>Values are not compared.</strong> Real fills happen at real prices, with slippage and fees, not at the engine&apos;s price. For a real money account the venue&apos;s own record is the
        truth, so we check decisions and orders, not the dollar value.
      </p>
      <p>
        <strong>Verified live.</strong> An agent is labelled Verified live when at least {VERIFIED_LIVE_MIN_HOURS} hours have been replayed from their stored state, every one of them matches, and
        no order difference has appeared since replays started.
      </p>

      <H2 id="tested">Tested and Experiment</H2>
      <p>Every agent carries one of two labels:</p>
      <ul>
        <li>
          <strong>Tested</strong>: its rule, sizing, stop, maximum position, venue and markets exactly match a rule that passed Research&apos;s pre-registered test. Pre-registered means the test, the
          costs and the pass rule were written down and committed before the first run, so they could not be adjusted to fit the result. To pass, the rule must be positive in at least 4 of the 6
          years from 2021 to 2026, with a worst drop under 30%, at that venue&apos;s trading costs.
        </li>
        <li>
          <strong>Experiment</strong>: everything else. That includes most rules people build themselves, and every rule Research is still testing. Experiment does not mean bad; it means not proven
          by that test.
        </li>
      </ul>
      <p>
        Change a single setting of a Tested rule, such as a different stop, and the agent becomes an Experiment, because that exact version was never tested. Only Research adds a rule to the Tested
        list, and only after a new pass. Most rules we test fail; the failures are written up too.
      </p>

      <H2 id="backtests">Backtest figures on proof pages</H2>
      <p>
        A Tested agent&apos;s proof page shows the backtest of its rule next to its own record: the period, the yearly compound return, the worst drop, how many years were positive, the costs
        charged, and a plain caveat. Agents without a stored backtest show their record and the checks only.
      </p>
      <ul>
        <li>
          These numbers are stored exactly as Research wrote them, with their source and date. They are never recomputed by the site. When Research reruns a test, it becomes a new record with its own
          date; the old one is not rewritten.
        </li>
        <li>A backtest is history under stated assumptions (prices from one exchange, hourly closes, the listed costs). It is not a promise, and a live record can be worse.</li>
        <li>
          <strong>Pause limit (real money portfolio agents only).</strong> A real money twin of the Vol Trend portfolio is paused automatically when its value falls more than its backtest&apos;s worst
          drop plus {DROP_MARGIN_POINTS} points below its peak. With a 20% backtest worst drop, that is {20 + DROP_MARGIN_POINTS}%. Single coin agents have no such limit.
        </li>
      </ul>

      <H2 id="fingerprint">Rules fingerprint</H2>
      <p>Each agent shows a fingerprint: a SHA-256 hash of the settings that decide how it trades, recorded once when the agent is made.</p>
      <ul>
        <li>
          It covers what the engine reads (strategy, rules, sizing, stop, maximum position, venue, leverage, portfolio setting) and the markets, in the order the engine reads them. A preset is
          recorded by its name, since its rules live in the open source engine.
        </li>
        <li>It leaves out what does not change how it trades: the name, the starting capital, paper or live, and the AI co-pilot, which can only veto a trade, never make one.</li>
        <li>
          The exact text that was hashed is public (the <code>fingerprint</code> field in the <Link href="/docs/public-api">Public API</Link>), so anyone can hash it again and check that the
          current settings still give the same fingerprint.
        </li>
        <li>
          Since 7 December 2026 every fingerprint is also written on Robinhood Chain: one transaction from Zolva&apos;s notary wallet (
          <a href={`${EXPLORER_URL}/address/${NOTARY_WALLET}`}>
            <code>{NOTARY_WALLET}</code>
          </a>
          ) to itself, whose input data is{" "}
          <code>{ANCHOR_TAG}</code> followed by the hash. No agent name or id goes on chain. New agents are written as they are made, before their first decision (if that send fails, the hourly job sends it); the proof page and the Public API
          (<code>fingerprint.anchorTx</code>) link the transaction.
        </li>
      </ul>
      <p>
        <strong>When settings change.</strong> Since 8 December 2026 the database records every change to an agent&apos;s trading settings, whatever made it, with the time it took
        effect. Each change becomes a new version with its own fingerprint, written on chain the same way, and the proof page lists every version and what changed. The replay
        checks use the settings that were in force each hour, so a change does not turn earlier hours into differences. The badges (Tested or Experiment) follow the current
        settings.
      </p>
      <Callout kind="warn" title="Limit, stated plainly">
        The block time proves the settings existed from that moment on, so it is proof against Zolva itself from then. Agents made before 7 December 2026 were written on chain that day, after they
        started: for their earlier hours, the fingerprint is only Zolva&apos;s own record, and their proof pages say so.
      </Callout>

      <H2 id="twins">Paper and live twins</H2>
      <p>
        When the same rule runs on paper and with real money, both proof pages show the two side by side: return and worst drop over the hours both recorded since the real money twin went live (an hour
        one of them missed is left out of both), the gap between them, and the backtest where Research stored one. Paper fills at the hourly close; real money pays the prices, fees and funding it actually
        got, so some gap is expected. When one twin&apos;s settings change (for example a larger position size), the twins are no longer the same rule, and the page says from when.
      </p>

      <H2 id="preregistration">Pre-registered rules (outside agents, beta)</H2>
      <p>
        Any trading agent, also one that runs outside Zolva, can pre-register its rules: send them in Zolva&apos;s rule format with its markets and sizing through the API or MCP (
        <code>preregister_rules</code>, see the <Link href="/docs/public-api#preregistrations">Public API</Link>). Zolva checks them like the Studio, hashes them exactly like its own agents&apos;
        fingerprints, and the hourly job writes the hash on Robinhood Chain from the same notary wallet. The record, the exact text hashed, the time and the transaction are public; the account that made
        it is not.
      </p>
      <Callout kind="warn" title="What it does not prove yet">
        A pre-registration proves which settings were recorded and from when. Zolva does not yet receive or replay an outside agent&apos;s trades, so it cannot say whether the agent followed them.
      </Callout>

      <H2 id="out-of-scope">Not covered: trench agents</H2>
      <p>Trench agents (memecoins on Rushr, deciding every minute) are outside these checks, by choice:</p>
      <ul>
        <li>They are private pages for a handful of accounts (3 agents today), not published records.</li>
        <li>
          Their decisions read inputs that change by the minute: Rushr&apos;s quotes and its safety check at that moment. Zolva stores each decision and its reason, but not those inputs (only the
          latest safety check per token is kept). Without them no one, Zolva included, can replay a decision, so a replay check would prove nothing.
        </li>
        <li>Their strategy did not pass its backtest (the result was no-go), so there is no backtest to compare them with.</li>
      </ul>
      <p>They get no fingerprint, replay or badge. This changes only if they become public and their inputs are stored.</p>
    </DocsArticle>
  );
}
