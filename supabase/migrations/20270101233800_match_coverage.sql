begin;
set local lock_timeout = '4s';
set local check_function_bodies = on;

alter table public.matches
  add column coverage_override boolean,
  add column premier_goals jsonb;
comment on column public.matches.coverage_override is 'NULL follows league policy. True selects this match only, false keeps results only.';

-- The match editor checks the same snapshot at write time. Do not accept
-- choices from an open tab after kickoff, even if the feed is late.
create function public.lock_match_coverage_v1() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if old.coverage_override is distinct from new.coverage_override and
     (old.status <> 'scheduled' or new.status <> 'scheduled'
       or coalesce(old.kickoff_at, (old.scheduled_date+1)::timestamp at time zone 'Europe/Lisbon') <= statement_timestamp()) then
    raise exception 'coverage-locked';
  end if;
  return new;
end $$;
revoke all on function public.lock_match_coverage_v1() from public,anon,authenticated;
create trigger lock_match_coverage_v1 before update of coverage_override on public.matches
for each row execute function public.lock_match_coverage_v1();

-- A newly confirmed scorer can arrive after the numeric score.
do $check$
begin
  if (select md5(prosrc) from pg_proc where oid='public.advance_match_live_revision()'::regprocedure)
      <> '6f965a96a443cc7644efbdf9b5025ebe' then raise exception 'scoreboard changed'; end if;
end $check$;
create or replace function public.advance_match_live_revision()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  new.live_revision := old.live_revision;
  if row(new.status,new.minute,new.live_started_at,new.live_base_minute,
         new.is_clock_running,new.home_score,new.away_score,new.premier_goals)
     is distinct from
     row(old.status,old.minute,old.live_started_at,old.live_base_minute,
         old.is_clock_running,old.home_score,old.away_score,old.premier_goals) then
    new.live_revision := old.live_revision + 1;
  end if;
  return new;
end $$;

-- Bound all source work to games actually due. The same predicate guards
-- the scheduler, the batch and the optimistic final write.
create function public.premier_due_v1()
returns table(id uuid, home_slug text, away_slug text)
language sql stable security invoker set search_path='' as $$
  select m.id,h.slug::text,a.slug::text
    from public.matches m
    join public.competitions c on c.id=m.competition_id and c.slug='premier-league' and c.is_active
    join public.teams h on h.id=m.home_team_id
    join public.teams a on a.id=m.away_team_id
    where m.matchday_id is not null and m.manual_override
      and m.kickoff_at between now()-interval '5 hours' and now()
      and (m.status in ('scheduled','halftime') or (m.status='live' and m.is_clock_running))
      and coalesce(m.coverage_override,
        h.slug in ('arsenal','chelsea','manchester-city','manchester-united') or
        a.slug in ('arsenal','chelsea','manchester-city','manchester-united'))
$$;

create function public.liga_desk_fixtures_v4()
returns table (id uuid, matchday_id uuid, season text, round_no integer,
  home text, away text, kickoff_at timestamptz, status text, home_score integer,
  away_score integer, live_revision bigint, minute integer, live_started_at timestamptz,
  live_base_minute integer, is_clock_running boolean, archive jsonb, stories jsonb, coverage jsonb,
  competition_slug text, home_slug text, away_slug text, coverage_override boolean, premier_goals jsonb)
language sql stable security invoker set search_path='' as $$
  select f.*, 'liga-portugal'::text,null::text,null::text,m.coverage_override,null::jsonb
  from public.liga_desk_fixtures_v3() f join public.matches m on m.id=f.id
  where m.coverage_override is not false
  union all
  select m.id,m.matchday_id,s.label::text,d.number::int,h.name::text,a.name::text,
    m.kickoff_at,m.status::text,m.home_score,m.away_score,m.live_revision::bigint,m.minute,
    m.live_started_at,m.live_base_minute,m.is_clock_running,null::jsonb,null::jsonb,null::jsonb,
    'premier-league',p.home_slug,p.away_slug,m.coverage_override,m.premier_goals
  from public.premier_due_v1() p join public.matches m on m.id=p.id
  join public.matchdays d on d.id=m.matchday_id and d.season_id=m.season_id
  join public.seasons s on s.id=m.season_id and s.competition_id=m.competition_id
  join public.teams h on h.id=m.home_team_id join public.teams a on a.id=m.away_team_id
$$;

create function public.premier_step_v1(
  p_id uuid,p_kickoff timestamptz,p_version bigint,p_home_slug text,p_away_slug text,
  p_phase text,p_minute int,p_home int,p_away int,p_goals jsonb)
returns table(live_revision bigint)
language plpgsql security invoker set search_path='' as $$
declare
  m public.matches%rowtype;
  age numeric;
  goals jsonb;
begin
  select x.* into m from public.matches x where x.id=p_id and x.kickoff_at=p_kickoff
    and x.live_revision=p_version for update;
  if not found or not exists(select from public.premier_due_v1() d where d.id=p_id
      and d.home_slug=p_home_slug and d.away_slug=p_away_slug) then return; end if;
  age:=extract(epoch from now()-m.kickoff_at)/60;
  if (p_phase in ('live','halftime','finished') and p_minute between 0 and 130
     and p_home between coalesce(m.home_score,0) and 40 and p_away between coalesce(m.away_score,0) and 40
     and jsonb_typeof(p_goals)='array') is not true then return; end if;
  if (p_phase='finished' and age<90) or (p_phase='halftime' and (age<43 or coalesce(m.live_base_minute,0)>45))
    or (p_phase='live' and (p_minute>age+3 or (p_minute>45 and age<54)
      or (p_minute<=45 and (m.status='halftime' or m.live_base_minute>45))
      or p_minute+2<coalesce(m.live_base_minute,0))) then return; end if;
  if jsonb_array_length(p_goals)>p_home+p_away or exists(
    select from jsonb_array_elements(p_goals) g
    where (g->>'side' in ('home','away') and length(btrim(g->>'name')) between 1 and 100
      and jsonb_typeof(g->'minute')='number' and (g->>'minute')::integer between 0 and 130) is not true
  ) then return; end if;
  goals:=case when jsonb_array_length(p_goals)>=coalesce(jsonb_array_length(m.premier_goals),0)
    then p_goals else m.premier_goals end;
  if m.status=p_phase and m.home_score=p_home and m.away_score=p_away
     and coalesce(m.premier_goals,'[]')=goals and (p_phase<>'live' or
      abs(p_minute-m.live_base_minute-floor(extract(epoch from now()-m.live_started_at)/60))<=1)
    then return; end if;
  return query update public.matches x set status=p_phase, home_score=p_home, away_score=p_away,
    minute=p_minute, live_base_minute=case when p_phase='live' then p_minute end,
    live_started_at=case when p_phase='live' then now() end, is_clock_running=(p_phase='live'),
    premier_goals=goals
    where x.id=p_id and x.live_revision=p_version returning x.live_revision::bigint;
end $$;

revoke all on function public.premier_due_v1(),public.liga_desk_fixtures_v4(),
  public.premier_step_v1(uuid,timestamptz,bigint,text,text,text,int,int,int,jsonb) from public,anon,authenticated;
grant execute on function public.premier_due_v1(),public.liga_desk_fixtures_v4(),
  public.premier_step_v1(uuid,timestamptz,bigint,text,text,text,int,int,int,jsonb) to service_role;

-- Preserve the existing 30 s job, URL, credentials, token and timeout.
do $patch$
declare j record; cmd text;
begin
  select jobid,command into strict j from cron.job where jobname='jornada-liga-diretos-resumos-v1';
  if md5(j.command)<>'5a7f01b946f2f4b7c53b10f26d0bb4d7' then raise exception 'cron command changed'; end if;
  cmd:=replace(j.command,'where case when extract(second',
    'where exists (select 1 from public.premier_due_v1()) or case when extract(second');
  cmd:=replace(cmd,'from jornada_private.liga_due_matches_v1()',
    'from jornada_private.liga_due_matches_v1() d join public.matches x on x.id=d.match_id where x.coverage_override is not false');
  cmd:=replace(cmd,'and m.manual_override and m.matchday_id is not null',
    'and m.coverage_override is not false and m.manual_override and m.matchday_id is not null');
  if position('premier_due_v1' in cmd)=0 or position('x.coverage_override' in cmd)=0
      or position('m.coverage_override' in cmd)=0 then raise exception 'cron predicate changed'; end if;
  perform cron.alter_job(j.jobid,command:=cmd);
end $patch$;
notify pgrst,'reload schema';
commit;
