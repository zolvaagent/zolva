-- Prepaid premium API calls (Pillar C, lib/x402/credits.ts): a second payment rail next to
-- x402. A caller with an API key that holds the new `premium` scope pays a premium endpoint from the
-- account's paid credits (the same balance USDG and ZOLVA top-ups fill), with no on-chain settle per
-- call. The charge is taken before the work runs and refunded if the work fails, so a failed call
-- costs nothing. Free (welcome) credits are never spent here.

-- 1. The new scope. The column check is the inline one from 20261113000500_api_keys.sql.
alter table api_keys drop constraint api_keys_scopes_check;
alter table api_keys add constraint api_keys_scopes_check check (
  cardinality(scopes) between 1 and 6
  and scopes <@ array['read:private', 'compute', 'ai', 'agents:write', 'live:stop', 'premium']::text[]
);

-- 2. One row per paid call, for support, audits and the 30 day measure (outside payers, repeat use).
create table api_calls (
  id          bigint generated always as identity primary key,
  owner       text not null references wallets (address) on delete cascade,
  key_id      uuid references api_keys (id) on delete set null,
  endpoint    text not null check (char_length(endpoint) between 1 and 80),
  price_micro bigint not null check (price_micro > 0),
  status      text not null default 'charged' check (status in ('charged', 'refunded')),
  note        text check (char_length(note) <= 200),
  created_at  timestamptz not null default now()
);
create index api_calls_owner_idx on api_calls (owner, created_at desc);
alter table api_calls enable row level security;

alter table ai_ledger drop constraint ai_ledger_kind_check;
alter table ai_ledger add constraint ai_ledger_kind_check check (kind in ('welcome', 'manual', 'spend', 'refund', 'zolva', 'usdg', 'api', 'api_refund'));

-- 3. Charge: takes the price from paid credits in one step (row lock on the balance, so two calls at
-- once can never spend the same cents). call_id is null when the balance is too small; paid_left is
-- the balance after the charge (or the balance that was too small).
create function api_call_charge(p_owner text, p_key_id uuid, p_endpoint text, p_price_micro bigint)
returns table (call_id bigint, paid_left bigint)
language plpgsql
set search_path = ''
as $$
declare
  balance bigint;
  new_id bigint;
begin
  if p_price_micro is null or p_price_micro <= 0 then
    raise exception 'api_call_charge: price must be positive';
  end if;
  select c.paid_micro into balance from public.ai_credits c where c.owner = p_owner for update;
  if balance is null or balance < p_price_micro then
    return query select null::bigint, coalesce(balance, 0);
    return;
  end if;
  update public.ai_credits set paid_micro = paid_micro - p_price_micro, updated_at = now() where owner = p_owner;
  insert into public.api_calls (owner, key_id, endpoint, price_micro) values (p_owner, p_key_id, p_endpoint, p_price_micro) returning id into new_id;
  insert into public.ai_ledger (owner, bucket, delta_micro, kind, note) values (p_owner, 'paid', -p_price_micro, 'api', p_endpoint || ' #' || new_id);
  return query select new_id, balance - p_price_micro;
end;
$$;

-- 4. Refund: gives a charged call's price back once. Returns false if the call was already refunded
-- or does not exist.
create function api_call_refund(p_id bigint, p_note text)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  call_owner text;
  call_price bigint;
begin
  update public.api_calls set status = 'refunded', note = left(p_note, 200)
  where id = p_id and status = 'charged'
  returning owner, price_micro into call_owner, call_price;
  if not found then
    return false;
  end if;
  update public.ai_credits set paid_micro = paid_micro + call_price, updated_at = now() where owner = call_owner;
  insert into public.ai_ledger (owner, bucket, delta_micro, kind, note) values (call_owner, 'paid', call_price, 'api_refund', '#' || p_id);
  return true;
end;
$$;

revoke execute on function public.api_call_charge(text, uuid, text, bigint) from public, anon, authenticated;
grant execute on function public.api_call_charge(text, uuid, text, bigint) to service_role;
revoke execute on function public.api_call_refund(bigint, text) from public, anon, authenticated;
grant execute on function public.api_call_refund(bigint, text) to service_role;
