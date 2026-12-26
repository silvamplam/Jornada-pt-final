-- Preserve all existing authorizations, including revoked device identifiers.
-- Existing rows receive slot 1; each of the two slots may have one open grant.
alter table public.newsroom_browser_access
  add column slot smallint not null default 1 check (slot in (1, 2));
create unique index newsroom_one_open_grant_per_slot
  on public.newsroom_browser_access (slot) where revoked_at is null;
drop index public.newsroom_one_open_grant;
grant insert (slot) on public.newsroom_browser_access to service_role;
