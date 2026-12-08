-- Settings versions (owner's yes 2026-12-08): every change to an agent's trading settings (strategy, params,
-- token_addresses) is kept as a numbered version with the time the database made it. The app then hashes each
-- new version like the rules fingerprint (lib/agents/fingerprint.ts) and writes it on Robinhood Chain
-- (lib/agents/anchor-send.ts); replays use the settings that were in force each hour.
--
-- An agent that never changed has no rows: its only version is the agents row itself (rules_hash,
-- rules_anchor_tx). On its first change the trigger stores version 1 (the old settings, from the agent's start)
-- and version 2 (the new ones), so the history is complete from then on. Agents without a fingerprint (trench
-- agents) are not versioned. Run before deploying the app: it selects this table.

create table agent_settings_versions (
  agent_id         uuid not null references agents (id) on delete cascade,
  version          integer not null check (version >= 1),
  -- When these settings took effect. Set by the database (now() in the trigger) unless time_source says otherwise.
  valid_from       timestamptz not null,
  strategy         text not null,
  params           jsonb not null,
  token_addresses  text[] not null,
  -- SHA-256 of the settings (fingerprint zr1). Version 1 copies the agent's rules_hash; later versions are
  -- hashed by the app (the canonical text is built in TypeScript), so they start null.
  rules_hash       text check (rules_hash ~ '^[0-9a-f]{64}$'),
  -- 'database': valid_from was set by this trigger. 'zolva': entered by hand, for the change made on
  -- 2026-12-08 before this table existed; the proof page says so.
  time_source      text not null default 'database' check (time_source in ('database', 'zolva')),
  -- The Robinhood Chain transaction that recorded rules_hash, and its block time. Version 1's is on the agents row.
  anchor_tx        text check (anchor_tx ~ '^0x[0-9a-f]{64}$'),
  anchor_at        timestamptz,
  primary key (agent_id, version)
);

alter table agent_settings_versions enable row level security;

-- The tick hashes and anchors versions that are missing either; the partial index keeps that read tiny.
create index agent_settings_versions_pending on agent_settings_versions (valid_from)
  where version > 1 and anchor_tx is null;

-- History is append-only: the settings and their time never change; the hash and the anchor are set once.
create or replace function agent_settings_versions_keep() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.agent_id := old.agent_id;
  new.version := old.version;
  new.valid_from := old.valid_from;
  new.strategy := old.strategy;
  new.params := old.params;
  new.token_addresses := old.token_addresses;
  new.time_source := old.time_source;
  if old.rules_hash is not null then new.rules_hash := old.rules_hash; end if;
  if old.anchor_tx is not null then
    new.anchor_tx := old.anchor_tx;
    new.anchor_at := old.anchor_at;
  end if;
  return new;
end;
$$;

create trigger agent_settings_versions_keep
  before update on agent_settings_versions
  for each row execute function agent_settings_versions_keep();

-- Records a change to the trading settings of an agent that has a fingerprint, whatever made it (the app,
-- a script or SQL typed by hand).
create or replace function agents_record_settings_version() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  last_version integer;
begin
  if old.rules_hash is null then return new; end if;
  if (new.strategy, new.params, new.token_addresses) is not distinct from (old.strategy, old.params, old.token_addresses) then
    return new;
  end if;
  select max(version) into last_version from public.agent_settings_versions where agent_id = new.id;
  if last_version is null then
    insert into public.agent_settings_versions (agent_id, version, valid_from, strategy, params, token_addresses, rules_hash)
    values (old.id, 1, old.created_at, old.strategy, old.params, old.token_addresses, old.rules_hash);
    last_version := 1;
  end if;
  insert into public.agent_settings_versions (agent_id, version, valid_from, strategy, params, token_addresses)
  values (new.id, last_version + 1, now(), new.strategy, new.params, new.token_addresses);
  return new;
end;
$$;

create trigger agents_settings_version
  after update of strategy, params, token_addresses on agents
  for each row execute function agents_record_settings_version();

-- The change made before this table existed: live agent 5367c640 (Vol Trend Portfolio 2x on Lighter), sizing
-- target 20% -> 40% and portfolio.backtestDropPct (20) removed, on 2026-12-08 around 04:10 UTC (docs/tasks.md,
-- owner's choice). Version 1 is the settings it had until then (identical to its paper twin 5ae87c74, same
-- rules_hash); version 2 is the current row.
insert into agent_settings_versions (agent_id, version, valid_from, strategy, params, token_addresses, rules_hash)
select id, 1, created_at, strategy,
  jsonb_set(jsonb_set(params, '{sizing,targetPct}', '20'), '{portfolio,backtestDropPct}', '20'),
  token_addresses, rules_hash
from agents where id = '5367c640-2be9-43a4-8323-c5c6ddeb33da';

insert into agent_settings_versions (agent_id, version, valid_from, strategy, params, token_addresses, time_source)
select id, 2, '2026-12-08T04:10:00Z', strategy, params, token_addresses, 'zolva'
from agents where id = '5367c640-2be9-43a4-8323-c5c6ddeb33da';
