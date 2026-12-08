-- Lab structure setup (2026-12-08, owner: "Ya, buat paper", then "Ya, lanjut bangun versi persis"): the ICT/SMC
-- sweep + change of character setup that Research's pre-registered test passed for paper only
-- (docs/perps-research.md, "ICT/SMC sweep + CHoCH"). An agent with params.structure trades it (lib/engine/structure.ts).
--
-- 1. agent_structure_guard: params.structure only on paper custom rules on perps, with the setup's numbers in range.
--    Real money never runs it. A separate trigger, so agent_venue_guard stays as it is.
-- 2. candle_ranges_for: hourly high and low of the given tokens from p_from, for the paper runner (only when a
--    structure agent is active) and verify. Same access as candle_closes_for: the server only.
--
-- Run before deploying the app: the runner calls the function when a structure agent is active.

create or replace function agent_structure_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.params ? 'structure' then
    if new.strategy <> 'custom' or coalesce(new.params ->> 'venue', 'dex') <> 'perps' or new.mode = 'live' then
      raise exception 'agents_structure_scope: a structure setup is paper custom rules on perps only';
    end if;
    if new.params -> 'structure' ->> 'kind' is distinct from 'sweepChoch'
      or (new.params -> 'structure' ->> 'swingBars')::numeric not between 1 and 12
      or (new.params -> 'structure' ->> 'setupHours')::numeric not between 1 and 168
      or (new.params -> 'structure' ->> 'takeProfitR')::numeric not between 0.5 and 10 then
      raise exception 'agents_structure_range: sweepChoch with swingBars 1 to 12, setupHours 1 to 168, takeProfitR 0.5 to 10';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists agents_structure_guard on agents;
create trigger agents_structure_guard
  before insert or update of params, strategy, mode on agents
  for each row execute function agent_structure_guard();

create or replace function public.candle_ranges_for(p_from timestamptz, p_tokens text[])
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(token_address, ranges), '{}'::jsonb)
    from (
      select c.token_address,
             jsonb_agg(jsonb_build_array(extract(epoch from c.ts)::bigint, c.high, c.low) order by c.ts) as ranges
        from public.candles c
       where c.token_address = any(p_tokens) and c.ts >= p_from
       group by c.token_address
    ) rows;
$$;

revoke all on function public.candle_ranges_for(timestamptz, text[]) from public, anon, authenticated;
grant execute on function public.candle_ranges_for(timestamptz, text[]) to service_role;
