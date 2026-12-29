-- Real money for browser wallet logins (2026-12-29).
--
-- An account that logs in with MetaMask, Rabby or another browser wallet can now have a trading
-- wallet: a Privy embedded wallet of the same person, linked once. Until now a live agent always
-- traded from the wallet its owner logged in with, so nothing checked that the two belong together.
-- From here the database does: a live agent may only use a wallet allowlisted for its own owner.
--
-- Safe to run before the new code is deployed: the old code inserts live_wallets rows without an
-- owner, and the trigger below fills it in.

-- One trading wallet per account, one account per trading wallet. The link is permanent: it stays
-- after the signer is removed, so the owner can always find the wallet their money is in.
create table trading_wallets (
  owner           text primary key references wallets (address)
                    check (owner = lower(owner) and owner ~ '^0x[0-9a-f]{40}$'),
  address         text not null unique check (address = lower(address) and address ~ '^0x[0-9a-f]{40}$'),
  -- The Privy user who proved both wallets are theirs, and the Privy id of the trading wallet.
  privy_user_id   text not null,
  privy_wallet_id text not null,
  linked_at       timestamptz not null default now(),
  check (owner <> address)
);
alter table trading_wallets enable row level security;

-- Every wallet allowlisted so far is its owner's own login wallet.
alter table live_wallets add column owner text check (owner = lower(owner) and owner ~ '^0x[0-9a-f]{40}$');
update live_wallets set owner = address;
alter table live_wallets alter column owner set not null;
create index live_wallets_owner_idx on live_wallets (owner);

-- An allowlisted wallet belongs to the account that logs in with it, or to the account it is linked to.
create function live_wallet_owner_guard() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  linked text;
begin
  new.owner := coalesce(new.owner, new.address);
  select t.owner into linked from public.trading_wallets t where t.address = new.address;
  if new.owner <> coalesce(linked, new.address) then
    raise exception 'live_wallet_wrong_owner: % is not the trading wallet of %', new.address, new.owner;
  end if;
  return new;
end;
$$;

create trigger live_wallets_owner_guard
  before insert or update on live_wallets
  for each row execute function live_wallet_owner_guard();

-- Same as 20261210000300_live_applications, plus: the allowlisted wallet must be the owner's.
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
  if new.lighter_account_index is null and not exists (select 1 from public.live_wallets w where w.address = new.trading_wallet and w.owner = new.owner) then
    raise exception 'live_wallet_not_allowed: % is not on the live allowlist of %', new.trading_wallet, new.owner;
  end if;
  select case when new.lighter_account_index is null then max_spot_capital_usd else max_agent_capital_usd end
    into cap from public.live_settings where id = 1;
  if new.start_capital > cap then
    raise exception 'live_capital_over_cap: % is above the % cap', new.start_capital, cap;
  end if;
  return new;
end;
$$;
