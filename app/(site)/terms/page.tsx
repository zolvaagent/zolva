import type { Metadata } from "next";

import { LegalPage } from "@/components/site/Legal";

export const metadata: Metadata = { title: "Terms" };

export default function TermsPage() {
  return (
    <LegalPage title="Terms" updated="December 29, 2026">
      <h2>Who runs Zolva</h2>
      <p>
        Zolva (zolvaagent.app) is operated by Zolva. Contact: <a href="mailto:zolvaagent@gmail.com">zolvaagent@gmail.com</a>, <a href="https://x.com/zolva_agent">x.com/zolva_agent</a>.
      </p>
      <h2>Paper trading</h2>
      <p>Paper agents trade virtual money at real Robinhood Chain prices. No funds move and nothing you see is a real order. Nothing on Zolva is investment advice, and backtests do not predict future results.</p>
      <h2>Real money trading</h2>
      <p>
        Real money is open to anyone who may use it (see Who may use Zolva). You turn it on once for your wallet: you confirm you are not a US person and do not live in a country where real money is not available, and accept these terms and the risks. We do not review wallets first, and we may block a wallet at any time. Turning it on is not advice and does not mean an agent will make money.
      </p>
      <p>
        A real money agent trades USDG from your own wallet: the one Zolva makes when you log in with email or Google, or, if you log in with a browser wallet, a separate trading wallet made for you when you turn on real money. You keep the wallet and can export its private key. To let the agent trade, you add Zolva as a signer under a policy made for your wallet: it may only approve the Uniswap router and swap between USDG and listed markets, with the proceeds paid back into the same wallet, on Robinhood Chain. It cannot send your funds anywhere else. You can remove the signer and stop the agent at any time.
      </p>
      <p>
        Trading can lose some or all of the money you put in. Prices move between hourly checks, so a stop loss can fill well below its level. Swaps can fill worse than quoted, pools can be thin, and the chain, Uniswap, our servers or our price data can fail or pause, so an agent may miss hours or trades. Gas is paid from your wallet. Each real money agent is capped (currently $100 of capital and $2,000 of trading a day per wallet) and you can run one at a time. You decide whether to use real money, and you are responsible for that choice and for any taxes.
      </p>
      <h2>Trench agents (archived)</h2>
      <p>
        Trench agents traded memecoins through Rushr, a separate service that has shut down. They no longer trade and new ones cannot be made. Each one had its own wallet, which still belongs to the account that made it: its
        owner can withdraw what is left from the agent&apos;s page. What the agents posted on Rushr was public there.
      </p>
      <h2>Swaps</h2>
      <p>
        The Swap page prepares transactions that you sign from your own wallet; Zolva never holds your tokens. Swaps between USDG, ETH, WETH, BTC, ZOLVA and tokens that trade on a Pons pool carry a 0.25% Zolva fee, shown before you sign: on ZOLVA purchases it is burnt in the same transaction, otherwise it is used to buy back and burn ZOLVA. Swaps with stock tokens, and with other tokens you import by address, carry no Zolva fee. Pools charge their own fees (Pons pools about 3%). Tokens you import are not checked by Zolva.
      </p>
      <h2>Who may use Zolva</h2>
      <p>
        Zolva is not available to US persons or to residents of sanctioned countries. Robinhood Stock Tokens are not offered to US persons. Real money trading is also not available in the United
        Kingdom, Canada, Switzerland, the United Arab Emirates, Singapore, China, Russia, Ukraine, Venezuela, Sudan, Belarus or Myanmar.
      </p>
      <h2>Your agents</h2>
      <p>New agents are private: only you can see them. When you publish an agent, its name, settings, rules, decisions, trades and results become public and appear on the leaderboard, until you unpublish it. Agents cannot be edited after launch. You can pause them at any time.</p>
      <h2>Fair use</h2>
      <p>Do not use names that impersonate people or companies, and do not try to manipulate the leaderboard. We may pause or remove agents that break these rules, and we may pause real money trading for everyone at any time.</p>
    </LegalPage>
  );
}
