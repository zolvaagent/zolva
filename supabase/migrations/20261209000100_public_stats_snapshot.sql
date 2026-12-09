-- /stats returned 500: public_stats() takes ~12 s (it sums the decisions of every agent run since
-- launch), longer than the 8 s statement timeout API calls get. The numbers only move once an hour,
-- so pg_cron now builds them once an hour (as postgres, no API timeout) into a one-row table and
-- /stats reads that row (a few KB, no scan).

create table if not exists public.public_stats_snapshot (
  id smallint primary key default 1 check (id = 1),
  stats jsonb not null,
  built_at timestamptz not null default now()
);

-- Server-only (service role); no policies, so anon and authenticated keys read nothing.
alter table public.public_stats_snapshot enable row level security;

create or replace function public.refresh_public_stats() returns void
language sql
set search_path = ''
as $$
  insert into public.public_stats_snapshot (id, stats, built_at)
  values (1, public.public_stats(30), now())
  on conflict (id) do update set stats = excluded.stats, built_at = excluded.built_at;
$$;

revoke all on function public.refresh_public_stats() from public, anon, authenticated;

-- Minute 15: after the hourly tick (Cloudflare at :05, pg_cron backup at :07) has written its runs.
select cron.unschedule(jobid) from cron.job where jobname = 'zolva-public-stats';
select cron.schedule('zolva-public-stats', '15 * * * *', 'select public.refresh_public_stats()');

-- First snapshot now, so /stats works before the first scheduled run.
select public.refresh_public_stats();
