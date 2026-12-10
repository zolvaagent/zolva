-- ERC-8004 validations (owner's yes 2026-12-10, docs/erc8004-validation.md): Zolva answers validation requests
-- sent to its notary wallet on the Validation Registry on Robinhood Chain (0x8004cc84…ab58). Claim 1 is
-- `zolva-prereg:1:<preregistration id>`: "this agent's rules were pre-registered on Zolva and the hash is on
-- chain". The hourly tick finds new requests on chain, checks them (lib/erc8004/validation.ts) and sends
-- validationResponse; the exact JSON it hashed is kept here and served at
-- GET /api/public/v1/validations/{requestHash}. Run before deploying the app.

create table erc8004_validations (
  -- keccak256 of request_uri, the registry's key for the request.
  request_hash       text primary key check (request_hash ~ '^0x[0-9a-f]{64}$'),
  -- ERC-8004 agent id (uint256, kept as text).
  agent_id           text not null check (agent_id ~ '^[0-9]{1,78}$'),
  request_uri        text not null,
  -- The address that sent validationRequest (the agent's owner or operator) and its transaction.
  requester          text not null,
  request_tx         text not null check (request_tx ~ '^0x[0-9a-f]{64}$'),
  requested_at       timestamptz not null,
  preregistration_id uuid references preregistrations (id),
  -- pending: to check or waiting for the pre-registration's anchor; answered: response sent;
  -- ignored: not a claim Zolva answers (no transaction is sent, so it costs nothing).
  status             text not null default 'pending' check (status in ('pending', 'answered', 'ignored')),
  reason             text,
  response           smallint check (response between 0 and 100),
  -- The exact JSON text whose keccak256 is response_hash (served as is).
  response_json      text,
  response_hash      text check (response_hash ~ '^0x[0-9a-f]{64}$'),
  response_tx        text check (response_tx ~ '^0x[0-9a-f]{64}$'),
  responded_at       timestamptz,
  created_at         timestamptz not null default now()
);

alter table erc8004_validations enable row level security;

-- The tick reads only what is still to answer.
create index erc8004_validations_pending on erc8004_validations (created_at) where status = 'pending';
