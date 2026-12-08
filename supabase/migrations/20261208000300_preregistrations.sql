-- Pre-registered rules (owner's yes 2026-12-08, Pillar A5 MVP): an outside agent records its trading settings
-- with Zolva before it trades on them. Zolva validates the rules (parseRules), hashes the settings like an
-- agent's rules fingerprint (zr1, lib/agents/fingerprint.ts) and the hourly tick writes the hash on Robinhood
-- Chain from the notary wallet. The hash, the settings, the time and the transaction are public
-- (GET /api/public/v1/preregistrations/{id}); the account that made it is not.
--
-- Free beta: made with an API key (compute scope), at most 50 a day per account (api_key_claim). No trade feed
-- is replayed yet. Run before deploying the app.

create table preregistrations (
  id               uuid primary key default gen_random_uuid(),
  -- The account (wallet address) whose API key made it. Never shown publicly.
  owner            text not null,
  key_id           uuid references api_keys (id) on delete set null,
  -- A label the caller typed (user text, shown as such).
  label            text not null check (char_length(label) between 1 and 80),
  -- The settings in the agents table's shape, so the same fingerprint function hashes both.
  strategy         text not null,
  params           jsonb not null,
  token_addresses  text[] not null,
  -- SHA-256 of `input`, the canonical settings text (fingerprint zr1).
  rules_hash       text not null check (rules_hash ~ '^[0-9a-f]{64}$'),
  input            text not null,
  created_at       timestamptz not null default now(),
  -- The Robinhood Chain transaction that recorded rules_hash, and its block time; set once by the tick.
  anchor_tx        text check (anchor_tx ~ '^0x[0-9a-f]{64}$'),
  anchor_at        timestamptz,
  -- The same settings registered twice by one account return the first record (the earlier time is the proof).
  unique (owner, rules_hash)
);

alter table preregistrations enable row level security;

-- The tick reads what is still to be written on chain; the partial index keeps that read tiny.
create index preregistrations_pending on preregistrations (created_at) where anchor_tx is null;

-- A record never changes; only the transaction is set, once.
create or replace function preregistrations_keep() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.id := old.id;
  new.owner := old.owner;
  new.key_id := old.key_id;
  new.label := old.label;
  new.strategy := old.strategy;
  new.params := old.params;
  new.token_addresses := old.token_addresses;
  new.rules_hash := old.rules_hash;
  new.input := old.input;
  new.created_at := old.created_at;
  if old.anchor_tx is not null then
    new.anchor_tx := old.anchor_tx;
    new.anchor_at := old.anchor_at;
  end if;
  return new;
end;
$$;

create trigger preregistrations_keep
  before update on preregistrations
  for each row execute function preregistrations_keep();
