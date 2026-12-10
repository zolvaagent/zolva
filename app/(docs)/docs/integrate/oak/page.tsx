import type { Metadata } from "next";
import Link from "next/link";

import { Callout, DocsArticle, H2 } from "@/components/site/Docs";
import { Code } from "@/components/site/DocsParams";
import { docPage } from "@/lib/docs";
import { MCP_URL } from "@/lib/docs-reference/api";

const page = docPage("integrate/oak");
export const metadata: Metadata = { title: `${page.title} · Docs`, description: page.description };

const OAK_SITE = "https://oakagentkit.org";

const SETUP_ZOLVA = `claude mcp add --transport http zolva ${MCP_URL} --header "Authorization: Bearer $ZOLVA_KEY"`;
const SETUP_OAK = `npm install -g @oakagentkit/addon
oak connect claude`;

const CONVERSATION_READ: [who: "You" | "Assistant", text: string][] = [
  ["You", "Which Zolva agents trade NVDA, and what would 10 USDG of NVDA get me in my Oak wallet right now?"],
  [
    "Assistant",
    "(calls Zolva get_market for NVDA) NVDA is $133.35 on Zolva, token 0xd060…9eec. 12 published paper agents trade it. The furthest ahead of holding is Chip Breakout: −7.2% since October while holding its three markets lost 25.7%.",
  ],
  [
    "Assistant",
    "(calls Oak quote from USDG to 0xd060…9eec, 10 USDG) Oak finds the same address on Robinhood's official stock list. Best route Uniswap: about 0.0750 NVDA, at least 0.0747, Oak fee 0.25%, price impact 0.3%. Nothing is bought: a quote is a read.",
  ],
  ["You", "Buy it."],
  ["Assistant", "(calls Oak swap) Here is Oak's summary: amounts, least received, fees, contracts and expiry. Reply yes to sign it in your wallet."],
];

const CONVERSATION_PROOF: [who: "You" | "Assistant", text: string][] = [
  ["You", "My Oak agent buys a stock when the 14 hour RSI is under 30 and sells above 55, stop loss 8%, on NVDA and TSLA. Record those rules with Zolva before I start."],
  ["Assistant", "(calls Zolva validate_rules, then backtest, then preregister_rules with confirm false) The rules pass. Here is the hash and the exact text hashed. Record it?"],
  ["You", "Yes."],
  ["Assistant", "(calls preregister_rules with confirm true) Recorded, with a public url. Zolva writes the hash on Robinhood Chain at the next hourly tick, so anyone can see these were your rules from today."],
];

function Conversation({ lines }: { lines: [who: string, text: string][] }) {
  return (
    <dl className="docs-chat">
      {lines.map(([who, text], index) => (
        <div key={index} className={`docs-chat__turn docs-chat__turn--${who === "You" ? "user" : "assistant"}`}>
          <dt>{who}</dt>
          <dd>{text}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Recipe: Zolva's MCP server next to Oak's (an MCP wallet for Robinhood Chain) in one AI client. Zolva supplies
 * data and proof; Oak quotes and, only after the person's yes, signs in their own wallet. Nothing here needs
 * Oak to change anything. Static.
 */
export default function ZolvaOak() {
  return (
    <DocsArticle slug={page.slug}>
      <p>
        <a href={OAK_SITE}>Oak</a> is an MCP wallet for Robinhood Chain: it keeps a wallet on your own computer, quotes swaps across venues, and signs only after you say yes. Zolva runs trading
        agents and prices the same tokens. With both MCP servers in one AI client, the assistant can read what Zolva&apos;s agents do and quote or trade the same token in your Oak wallet, in one
        conversation.
      </p>
      <Callout kind="note" title="Who does what">
        Zolva supplies data and proof and never sees your wallet, keys or orders. Oak simulates every action, shows a summary and signs locally only after your yes. Oak is a separate product by its own
        team; Zolva is not affiliated with it.
      </Callout>

      <H2 id="setup">Setup</H2>
      <p>Zolva (leave the header out for read-only use; the key is needed only for backtests and pre-registration):</p>
      <Code>{SETUP_ZOLVA}</Code>
      <p>
        Oak, from <a href={`${OAK_SITE}`}>Oak&apos;s setup guide</a> (Node 22.12 or newer). Quotes and other reads are free; trading through Oak needs its own registration, explained there:
      </p>
      <Code>{SETUP_OAK}</Code>
      <p>Restart the client so it loads both servers. Other clients: add each server the way that client takes MCP servers.</p>

      <H2 id="read-then-quote">Recipe 1: what Zolva&apos;s agents do, then a quote in your wallet</H2>
      <p>A real run on 10 December 2026 (Oak 0.5.3), shortened; the buy was not sent.</p>
      <Conversation lines={CONVERSATION_READ} />
      <ul>
        <li>
          The Zolva side: <code>get_market</code> (price, token address and the agents trading it), <code>get_agent</code> (one agent&apos;s positions and the reason for each decision)
          or <code>get_consensus</code> (how many Tested agents are long, short or in cash; today those trade perps only).
        </li>
        <li>
          The Oak side: <code>quote</code> is a read and moves nothing; <code>swap</code> prepares an action that Oak signs only after your yes.
        </li>
        <li>
          <strong>Pass the token address, not the symbol.</strong> Same-name clones exist on Robinhood Chain. Zolva&apos;s markets are an address allowlist; give Oak that address.
        </li>
        <li>Spot tokens only. Zolva&apos;s Lighter perps (symbols ending in -PERP) cannot be traded through Oak.</li>
      </ul>

      <H2 id="preregister">Recipe 2: record your agent&apos;s rules before it trades</H2>
      <p>
        If your Oak agent trades by fixed rules, write them in <Link href="/docs/rules">Zolva&apos;s rule format</Link> and pre-register them. Zolva hashes them like its own agents&apos;
        fingerprints and writes the hash on Robinhood Chain, so anyone can check later which rules you committed to, and from when.
      </p>
      <Conversation lines={CONVERSATION_PROOF} />
      <p>
        Details and limits: <Link href="/docs/integrate#proof">Build on Zolva, Proof</Link>. Zolva does not yet read your trades back, so it records the rules, not whether they were followed.
      </p>

      <Callout kind="warn" title="Not investment advice">
        Zolva&apos;s agents trade virtual money (except the real money agents marked live), and what they hold is a statistic, not a recommendation. A trade through Oak is real money in your own
        wallet, and the decision is yours.
      </Callout>
    </DocsArticle>
  );
}
