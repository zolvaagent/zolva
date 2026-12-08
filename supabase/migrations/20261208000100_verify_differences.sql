-- The most recent hours a paper agent's replay did not match (lib/agents/verify.ts, at most 20, oldest first),
-- each { at: unix seconds, detail: plain words }, so the proof page can list them. Empty when every hour matches.
alter table agent_verify_status
  add column differences jsonb not null default '[]'::jsonb
  check (jsonb_typeof(differences) = 'array' and jsonb_array_length(differences) <= 20);
