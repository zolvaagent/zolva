-- Independent price check (replay step 4): the block each on-chain close was read at. The hourly ingest reads every
-- pool at the last block before the hour ends (lib/prices/ingest.ts); storing that block number lets anyone
-- rebuild the close from the pool's Swap logs on a public RPC and check it (npm run verify:local -- <id> --prices),
-- without searching ~8 block timestamps per hour themselves. One row per hour: every pool is read at the same block.
-- Hours before this table are filled by scripts/backfill-candle-blocks.mts.

create table if not exists public.candle_blocks (
  -- Start of the hour, like candles.ts; the close is the pool state at block_number (last block before ts + 1 hour).
  ts            timestamptz primary key check (date_trunc('hour', ts) = ts),
  block_number  bigint not null check (block_number > 0)
);

-- Server-only (service role); the public API serves it per agent. No policies.
alter table public.candle_blocks enable row level security;
