-- Real money by application (owner decision 2026-12-10, docs/real-money-users-plan.md).
--
-- Anyone may apply for real money; the owner approves each wallet. Until then the wallet can add
-- no Zolva signer (spot), launch no live or DCA agent, and create no trench agent. The database
-- enforces it for live agents (live_agent_guard); the app checks it for the signer setup and trench.
--
-- Also: spot gets its own capital cap (max_spot_capital_usd, $100), apart from the Lighter cap
-- (max_agent_capital_usd, $500 for the owner's perps agent), and admin_wallets says whose linked
-- Telegram chats hear about new applications.

create table live_applications (
  address        text primary key references wallets (address) on delete cascade
                   check (address = lower(address) and address ~ '^0x[0-9a-f]{40}$'),
  status         text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  -- What the applicant declared, at the time they declared it.
  residence      text not null check (residence ~ '^[A-Z]{2}$'),
  not_us_person  boolean not null check (not_us_person),
  -- cf-ipcountry when they applied (null in local dev).
  ip_country     text check (ip_country is null or ip_country ~ '^[A-Z]{2}$'),
  venue          text not null check (venue in ('spot', 'perps', 'trench', 'any')),
  capital_usd    numeric not null check (capital_usd > 0 and capital_usd <= 1000000),
  contact        text check (contact is null or length(contact) <= 100),
  note           text check (note is null or length(note) <= 500),
  terms_accepted_at timestamptz not null,
  risk_accepted_at  timestamptz not null,
  created_at     timestamptz not null default now(),
  decided_at     timestamptz,
  decision_note  text check (decision_note is null or length(decision_note) <= 300)
);
create index live_applications_pending_idx on live_applications (created_at) where status = 'pending';
alter table live_applications enable row level security;

-- The owner's own wallets were live before applications existed.
insert into live_applications (address, status, residence, not_us_person, venue, capital_usd, note, terms_accepted_at, risk_accepted_at, decided_at, decision_note)
select w.address, 'approved', 'ZZ', true, 'any', 500, 'owner wallet', now(), now(), now(), 'owner, approved by migration'
from wallets w
-- 0xc740: the owner's email login wallet (confirmed 2026-12-10), their second account for testing.
where w.address in ('0x235c3ccea156dfbbc31ee37c07a7292c4506f628', '0x54e63f5927a165098677a11721a84974beb4d159', '0xc740042341949c950e8baa6b4b18fac01613a9b4')
on conflict (address) do nothing;

alter table live_settings add column max_spot_capital_usd numeric not null default 100 check (max_spot_capital_usd > 0);
alter table live_settings add column admin_wallets text[] not null default array['0x235c3ccea156dfbbc31ee37c07a7292c4506f628'];

-- Same as 20261115000100_perps_live, plus: the owner must hold an approved application, and spot
-- agents use the spot cap.
create or replace function live_agent_guard() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  cap numeric;
begin
  if new.mode <> 'live' then
    return new;
  end if;
  if not exists (select 1 from public.live_applications a where a.address = new.owner and a.status = 'approved') then
    raise exception 'live_not_approved: % has no approved real money application', new.owner;
  end if;
  if new.lighter_account_index is null and not exists (select 1 from public.live_wallets w where w.address = new.trading_wallet) then
    raise exception 'live_wallet_not_allowed: % is not on the live allowlist', new.trading_wallet;
  end if;
  select case when new.lighter_account_index is null then max_spot_capital_usd else max_agent_capital_usd end
    into cap from public.live_settings where id = 1;
  if new.start_capital > cap then
    raise exception 'live_capital_over_cap: % is above the % cap', new.start_capital, cap;
  end if;
  return new;
end;
$$;

-- The running replay check per live agent (lib/data/live-check.ts StoredLiveState), so the hourly job
-- replays only the new hour instead of every hour since the agent went live (egress, plan section 6a).
alter table agent_live_checks add column state jsonb;
