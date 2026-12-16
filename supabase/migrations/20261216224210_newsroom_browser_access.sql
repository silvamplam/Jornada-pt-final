-- Only a digest of a random browser credential. No user passwords or session tokens.
create table public.newsroom_browser_access (
  device_id text primary key check (device_id ~ '^[0-9a-f]{32}$'),
  granted_at timestamptz not null default now(),
  revoked_at timestamptz
);
-- Keep revoked identifiers to prevent re-enrolment of an old browser secret.
-- An expired grant must also be closed before a new one is issued.
create unique index newsroom_one_open_grant on public.newsroom_browser_access ((true))
  where revoked_at is null;
alter table public.newsroom_browser_access enable row level security;
revoke all on public.newsroom_browser_access from public, anon, authenticated, service_role;
grant select, insert (device_id), update (revoked_at) on public.newsroom_browser_access to service_role;
