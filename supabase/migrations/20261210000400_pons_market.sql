-- $PONS: the token of the Pons launchpad on Robinhood Chain, as a paper market next to ETH and BTC.
-- The owner chose to list it on 2026-12-10, after Robinhood Crypto announced it, knowing it misses two
-- rules in docs/crypto-markets.md:
--   * no USDG pool above about $1M: the deepest Uniswap USDG pool is the v4 0.3% one, about $248K
--     (GeckoTerminal, 2026-12-10), while the PONS/WETH 1% v3 pool holds about $1.2M;
--   * no Chainlink feed, so the hourly close is not cross-checked (chainlink_feed stays null). The
--     15% spike filter in lib/prices still applies.
-- Checked on chain on 2026-12-10 with ROBINHOOD_RPC_URL: name "Pons", symbol PONS, 18 decimals, total supply
-- 1,000,000,000, and the pool id below is initialised in the v4 PoolManager with PONS as token0
-- (0x39db... is lower than USDG 0x5fc5...) at about $0.108. The contract address comes from KuCoin's and
-- GeckoTerminal's PONS pages; it is not on Chainlink's token directory, so verified_official is false.
-- Paper only: the live runner skips v4 pools, and the swap card lists v3 pools only.
-- Hourly history comes from `npm run backfill -- PONS` (it also sets history_start), run after this migration.
insert into tokens (address, symbol, name, price_pool, pool_kind, stock_is_token0, token_decimals, verified_official, enabled, asset_class)
values (
  '0x39dbed3a2bd333467115de45665cc57f813c4571',
  'PONS',
  'Pons',
  '0x4be9657ec9002e528f4f17a5c43edc525a07f888f7b180c2afbf75e096c4f38a',
  'v4',
  true,
  18,
  false,
  true,
  'crypto'
)
on conflict (address) do nothing;
