-- Only for an isolated local database with the public.matches baseline and
-- the live_revision migration applied. No foreign tables or existing rows needed.
begin;
create temporary table scoreboard_test (like public.matches including defaults);
create trigger test_live_revision before update on scoreboard_test
for each row execute function public.advance_match_live_revision();

do $test$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  rev integer;
begin
  assert exists (
    select 1 from pg_trigger where tgrelid = 'public.matches'::regclass
    and tgfoid = 'public.advance_match_live_revision()'::regprocedure
    and tgenabled = 'O'
  );
  insert into scoreboard_test (id, competition_id, season_id, home_team_id, away_team_id)
  select game, gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid()
  from unnest(array[a, b]) as t(game);

  update scoreboard_test set status='live', minute=1, home_score=0, away_score=0
    where id=a and live_revision=0 returning live_revision into rev;
  assert rev=1;
  update scoreboard_test set venue='Luz', live_revision=99 where id=a returning live_revision into rev;
  assert rev=1;
  update scoreboard_test set home_score=1 where id=a returning live_revision into rev;
  assert rev=2;
  update scoreboard_test set home_score=1 where id=a returning live_revision into rev;
  assert rev=2;
  update scoreboard_test set home_score=0 where id=a and live_revision=1;
  assert not found;
  update scoreboard_test set home_score=0 where id=a and live_revision=2 returning live_revision into rev;
  assert rev=3;
  update scoreboard_test set status='halftime', minute=45 where id=a returning live_revision into rev;
  assert rev=4;
  update scoreboard_test set status='live', live_base_minute=46, is_clock_running=true, live_started_at=now()
    where id=a returning live_revision into rev;
  assert rev=5;
  update scoreboard_test set status='finished', minute=null, is_clock_running=false
    where id=a returning live_revision into rev;
  assert rev=6;
  assert (select live_revision=0 from scoreboard_test where id=b);
end;
$test$;
rollback;
