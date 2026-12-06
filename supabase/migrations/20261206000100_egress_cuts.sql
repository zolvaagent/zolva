-- Egress cuts (2026-12-06): the project was restricted for exceeding the free plan's egress quota.
--
-- 1. candle_closes_for: the same rows as candle_closes, but only for the given token addresses. Verify and the
--    live replay check need one agent's markets, not all 30 plus tokens, so they send a fraction of the data.
-- 2. agent_live_checks: the live replay check (lib/agents/live-check.ts) is computed once an hour by the tick
--    and stored; agent and proof pages read the stored row instead of reloading the agent's whole history.
--
-- Run before deploying the app: it calls the function and reads the table.

create or replace function public.candle_closes_for(p_from timestamptz, p_tokens text[])
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(token_row order by symbol), '[]'::jsonb)
    from (
      select t.symbol,
             jsonb_build_object(
               'address', t.address,
               'symbol', t.symbol,
               'name', coalesce(t.name, t.symbol),
               'assetClass', t.asset_class,
               'venue', t.venue,
               'candles', coalesce((
                 select jsonb_agg(
                          case when t.venue = 'lighter'
                               then jsonb_build_array(extract(epoch from c.ts)::bigint, c.close, c.funding_rate, c.open_interest)
                               else jsonb_build_array(extract(epoch from c.ts)::bigint, c.close)
                          end
                          order by c.ts)
                   from public.candles c
                  where c.token_address = t.address and c.ts >= p_from
               ), '[]'::jsonb)
             ) as token_row
        from public.tokens t
       where t.enabled and t.address = any(p_tokens)
    ) rows;
$$;

-- Same access as candle_closes: the server (service role) only.
revoke all on function public.candle_closes_for(timestamptz, text[]) from public, anon, authenticated;
grant execute on function public.candle_closes_for(timestamptz, text[]) to service_role;

create table agent_live_checks (
  agent_id    uuid primary key references agents (id) on delete cascade,
  -- The page's report (lib/data/live-check.ts LiveCheckReport), as computed.
  report      jsonb not null,
  checked_at  timestamptz not null default now()
);

-- Written and read only by the server (service role); no public access.
alter table agent_live_checks enable row level security;
