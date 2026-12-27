-- Telegram alerts for agents (owner 2026-12-27, from a user's request on X): a message on Telegram when
-- one of your agents trades, and optionally when its AI co-pilot passes on a rule signal. They go to the
-- chat linked in telegram_links (the Wallet Guardian link), one message per agent per hour.
--
-- telegram_alerts: trades. null means the default: on for real money agents, off for paper agents.
-- telegram_vetoes: co-pilot vetoes, off unless the owner turns them on.
-- The tick reads these columns only for agents that traded or were vetoed in the hour it just wrote.

alter table agents
  add column telegram_alerts boolean,
  add column telegram_vetoes boolean not null default false;

comment on column agents.telegram_alerts is 'Telegram trade alerts; null = default (on for live, off for paper).';
comment on column agents.telegram_vetoes is 'Telegram alerts when the AI co-pilot passes on a rule signal.';
