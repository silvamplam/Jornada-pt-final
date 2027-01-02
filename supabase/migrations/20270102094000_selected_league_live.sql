-- Extend the current job without enabling any editorial jobs. Keep the
-- previous endpoints usable by in-flight workers during the rolling deploy.
set local lock_timeout='3s';
set local check_function_bodies=on;

do $guard$
begin
  if (select md5(prosrc) from pg_proc where oid='public.premier_due_v1()'::regprocedure)
      is distinct from '4e3203a6076fe79518768255b50bce81'
    or (select md5(prosrc) from pg_proc where oid='public.liga_desk_fixtures_v5()'::regprocedure)
      is distinct from '5e13f4bf265d54b747ad9d18edf50518'
    or (select md5(prosrc) from pg_proc where oid='public.premier_step_v1(uuid,timestamptz,bigint,text,text,text,int,int,int,jsonb)'::regprocedure)
      is distinct from '51dae04f0d4925317bb1d2ddf113ca58'
    then raise exception 'Live routines changed during deployment'; end if;
end $guard$;

create function public.league_live_due_v1()
returns table(id uuid, league text, home_slug text, away_slug text)
language sql stable security invoker set search_path='' as $$
  select m.id,c.slug::text,h.slug::text,a.slug::text
    from public.matches m
    join public.competitions c on c.id=m.competition_id and c.is_active
      and c.slug in ('liga-portugal-2','premier-league','la-liga','serie-a','bundesliga','ligue-1')
    join public.seasons s on s.id=m.season_id and s.competition_id=c.id
    join public.matchdays d on d.id=m.matchday_id and d.season_id=m.season_id
    join public.teams h on h.id=m.home_team_id
    join public.teams a on a.id=m.away_team_id
    where m.manual_override and h.id<>a.id and h.slug<>a.slug
      and m.kickoff_at between now()-interval '5 hours' and now()
      and (m.status in ('scheduled','halftime') or (m.status='live' and m.is_clock_running))
      and coalesce(m.coverage_override,public.coverage_auto(m),false)
$$;

create function public.liga_desk_fixtures_v6()
returns table (id uuid, matchday_id uuid, season text, round_no integer,
  home text, away text, kickoff_at timestamptz, status text, home_score integer,
  away_score integer, live_revision bigint, minute integer, live_started_at timestamptz,
  live_base_minute integer, is_clock_running boolean, archive jsonb, stories jsonb, coverage jsonb,
  competition_slug text, home_slug text, away_slug text, coverage_override boolean, premier_goals jsonb, coverage_auto boolean)
language sql stable security invoker set search_path='' as $$
  select f.*, 'liga-portugal'::text,null::text,null::text,m.coverage_override,null::jsonb,true
  from public.liga_desk_fixtures_v3() f join public.matches m on m.id=f.id
  where m.coverage_override is not false
  union all
  select m.id,m.matchday_id,s.label::text,d.number::int,h.name::text,a.name::text,
    m.kickoff_at,m.status::text,m.home_score,m.away_score,m.live_revision::bigint,m.minute,
    m.live_started_at,m.live_base_minute,m.is_clock_running,null::jsonb,null::jsonb,null::jsonb,
    p.league,p.home_slug,p.away_slug,m.coverage_override,m.premier_goals,public.coverage_auto(m)
  from public.league_live_due_v1() p join public.matches m on m.id=p.id
  join public.matchdays d on d.id=m.matchday_id and d.season_id=m.season_id
  join public.seasons s on s.id=m.season_id and s.competition_id=m.competition_id
  join public.teams h on h.id=m.home_team_id join public.teams a on a.id=m.away_team_id
$$;

create function public.league_live_step_v1(
  p_id uuid,p_league text,p_kickoff timestamptz,p_version bigint,p_home_slug text,p_away_slug text,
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
  if not found or not exists(select from public.league_live_due_v1() d where d.id=p_id and d.league=p_league
      and d.home_slug=p_home_slug and d.away_slug=p_away_slug) then return; end if;
  age:=extract(epoch from now()-m.kickoff_at)/60;
  if (p_phase in ('live','halftime','finished') and p_minute between 1 and 130
     and p_home between coalesce(m.home_score,0) and 40 and p_away between coalesce(m.away_score,0) and 40
     and jsonb_typeof(p_goals)='array') is not true then return; end if;
  if (p_phase='finished' and (age<90 or p_minute<>90)) or (p_phase='halftime' and (p_minute<>45 or age<43 or coalesce(m.live_base_minute,m.minute,0)>45))
    or (p_phase='live' and (p_minute>age+3 or (p_minute>45 and age<54)
      or (p_minute<=45 and (m.status='halftime' or coalesce(m.live_base_minute,m.minute,0)>45))
      or p_minute+2<coalesce(m.live_base_minute,m.minute,0))) then return; end if;
  -- A numeric update can precede the complete list of confirmed scorers.
  -- Never accept a partial list or attach a goal to the wrong side.
  if jsonb_array_length(p_goals)>0 and (
    (select count(*) from jsonb_array_elements(p_goals) g where g->>'side'='home')<>p_home
    or (select count(*) from jsonb_array_elements(p_goals) g where g->>'side'='away')<>p_away
    or exists(
    select from jsonb_array_elements(p_goals) g
    where (g->>'side' in ('home','away') and jsonb_typeof(g->'name')='string' and length(btrim(g->>'name')) between 1 and 100
      and jsonb_typeof(g->'minute')='number' and (g->>'minute')::numeric between 1 and least(120,p_minute+1)
      and (g->>'minute')~'^[0-9]{1,3}$'
      and (not (g?'added') or (jsonb_typeof(g->'added')='number' and (g->>'added')~'^[0-9]{1,2}$'))) is not true
  )) then return; end if;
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

revoke all on function public.league_live_due_v1(),public.liga_desk_fixtures_v6(),
  public.league_live_step_v1(uuid,text,timestamptz,bigint,text,text,text,int,int,int,jsonb) from public,anon,authenticated;
grant execute on function public.league_live_due_v1(),public.liga_desk_fixtures_v6(),
  public.league_live_step_v1(uuid,text,timestamptz,bigint,text,text,text,int,int,int,jsonb) to service_role;

-- Only replace the game gate. Keep the cadence, TV predicate, credentials
-- and enabled/disabled state of the existing job intact.
do $patch$
declare j record; cmd text;
begin
  select jobid,command into strict j from cron.job where jobname='jornada-liga-diretos-resumos-v1';
  if md5(j.command) is distinct from '7e9f7a6a6aa6ecf7826ff0a7f618f52a'
    then raise exception 'Live schedule changed during deployment'; end if;
  cmd:=replace(j.command,'public.premier_due_v1()','public.league_live_due_v1()');
  if cmd=j.command then raise exception 'Live gate not found'; end if;
  perform cron.alter_job(j.jobid,command:=cmd);
end $patch$;
notify pgrst,'reload schema';
