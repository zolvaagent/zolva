-- Rules fingerprint on chain (lib/agents/anchor.ts, owner's yes 2026-12-07): the Robinhood Chain transaction
-- that recorded each agent's rules_hash, and the block time it was recorded at.
-- Set once, never changed afterwards (the trigger keeps the first value), like rules_hash itself.
-- Run before deploying the app: it selects these columns.

alter table agents add column rules_anchor_tx text check (rules_anchor_tx ~ '^0x[0-9a-f]{64}$');
alter table agents add column rules_anchor_at timestamptz;

create or replace function agents_keep_rules_anchor() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.rules_anchor_tx is not null then
    new.rules_anchor_tx := old.rules_anchor_tx;
    new.rules_anchor_at := old.rules_anchor_at;
  end if;
  return new;
end;
$$;

create trigger agents_rules_anchor
  before update on agents
  for each row execute function agents_keep_rules_anchor();

-- The tick's retry looks for agents with a hash and no anchor; the partial index keeps that read tiny.
create index agents_unanchored on agents (created_at) where rules_hash is not null and rules_anchor_tx is null;
