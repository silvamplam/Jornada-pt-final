-- Only changes visible on the scoreboard advance the per-game version.
-- UPDATE holds the row lock, so concurrent corrections cannot share a revision.
alter table public.matches
  add column live_revision integer not null default 0;

create function public.advance_match_live_revision()
returns trigger language plpgsql
set search_path = ''
as $$
begin
  new.live_revision := old.live_revision;
  if row(new.status, new.minute, new.live_started_at, new.live_base_minute,
         new.is_clock_running, new.home_score, new.away_score)
     is distinct from
     row(old.status, old.minute, old.live_started_at, old.live_base_minute,
         old.is_clock_running, old.home_score, old.away_score) then
    new.live_revision := old.live_revision + 1;
  end if;
  return new;
end;
$$;

revoke all on function public.advance_match_live_revision() from public, anon, authenticated;

create trigger advance_match_live_revision
before update on public.matches
for each row execute function public.advance_match_live_revision();

notify pgrst, 'reload schema';
