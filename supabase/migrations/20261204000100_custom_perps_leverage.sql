-- Leverage on custom perps rules (2026-12-04, owner approved the "Lab features for paper users" plan,
-- longs too): a paper custom rules agent on perps may set params.leverage from 1 to 3. Its longs and
-- shorts are then leverage x the margin they put in (positions.margin). Bounce short keeps 1 to 10,
-- real money stays at 1x, and Lab portfolios (params.portfolio) are unchanged.
--
-- Same as the guard in 20261125000500_perps_live_portfolio.sql (the newest), except the leverage block.

create or replace function agent_venue_guard() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  agent_venue text := coalesce(new.params ->> 'venue', 'dex');
begin
  if agent_venue not in ('dex', 'perps') then
    raise exception 'agent_venue_invalid: %', agent_venue;
  end if;
  if agent_venue = 'perps' and new.mode = 'live' and new.lighter_account_index is null then
    raise exception 'agents_live_no_perps: perps agents are paper only unless Zolva assigned a Lighter account';
  end if;
  if new.lighter_account_index is not null and (agent_venue <> 'perps' or new.mode <> 'live') then
    raise exception 'agents_lighter_scope: a Lighter account is only for live perps agents';
  end if;
  if new.strategy in ('spike_fade', 'dip_fade', 'bounce_short') and agent_venue <> 'perps' then
    raise exception 'agents_spot_no_shorts: spot is long only; shorts trade perps';
  end if;
  if new.params -> 'rules' ? 'shortEntry' and (new.strategy <> 'custom' or agent_venue <> 'perps') then
    raise exception 'agents_spot_no_shorts: short rules trade perps only';
  end if;
  if new.params ? 'leverage' then
    if new.strategy not in ('bounce_short', 'custom') or agent_venue <> 'perps' then
      raise exception 'agents_leverage_scope: only bounce short or custom rules on perps can use leverage';
    end if;
    if (new.params ->> 'leverage')::numeric < 1 or (new.params ->> 'leverage')::numeric > 10 then
      raise exception 'agents_leverage_range: leverage must be between 1 and 10';
    end if;
    -- Custom rules (the Studio and the API): at most 3x (USER_MAX_LEVERAGE in lib/engine/engine.ts).
    if new.strategy = 'custom' and (new.params ->> 'leverage')::numeric > 3 then
      raise exception 'agents_leverage_range: custom rules use at most 3x';
    end if;
    -- Real money stays at 1x until the leverage research gate (plan section 2) says otherwise.
    if new.mode = 'live' and (new.params ->> 'leverage')::numeric > 1 then
      raise exception 'agents_live_leverage: live perps agents trade at 1x';
    end if;
  end if;
  if new.params ? 'sizing' then
    -- Spot sizing is allowed since 20261116000800_live_voltrend_prep.sql; this file is applied after it.
    if new.strategy <> 'custom' then
      raise exception 'agents_sizing_scope: only custom rules can use volatility sizing';
    end if;
    if new.params -> 'sizing' ->> 'kind' is distinct from 'volTarget'
      or (new.params -> 'sizing' ->> 'targetPct')::numeric not between 1 and 100
      or (new.params -> 'sizing' ->> 'hours')::numeric not between 24 and 1200 then
      raise exception 'agents_sizing_range: volTarget with targetPct 1 to 100 and hours 24 to 1200';
    end if;
  end if;
  -- Lab portfolio (equal sleeves at account leverage): custom rules with volatility sizing on perps.
  -- Paper at 1 to 3x; live only on a Lighter account Zolva assigned, and at most 2x (Research's hard limit).
  if new.params ? 'portfolio' then
    if new.strategy <> 'custom' or agent_venue <> 'perps' or not (new.params ? 'sizing') then
      raise exception 'agents_portfolio_scope: a portfolio is custom rules with volatility sizing on perps';
    end if;
    if new.mode = 'live' and new.lighter_account_index is null then
      raise exception 'agents_portfolio_scope: a live portfolio needs a Lighter account';
    end if;
    if (new.params -> 'portfolio' ->> 'leverage')::numeric is null
      or (new.params -> 'portfolio' ->> 'leverage')::numeric not between 1 and (case when new.mode = 'live' then 2 else 3 end) then
      raise exception 'agents_portfolio_range: portfolio leverage must be between 1 and 3 (live: at most 2)';
    end if;
  end if;
  if exists (
    select 1
      from unnest(new.token_addresses) as chosen(address)
      left join public.tokens t on t.address = chosen.address
     where coalesce(t.venue, '') <> case agent_venue when 'perps' then 'lighter' else 'uniswap' end
  ) then
    raise exception 'agent_venue_mismatch: a % agent can only trade % markets', agent_venue, case agent_venue when 'perps' then 'Lighter perps' else 'DEX' end;
  end if;
  return new;
end;
$$;
