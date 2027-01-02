-- Only store the selection, separately from all editorial and score data.
-- This migration runs in a single transaction.
set local lock_timeout = '3s';
set local check_function_bodies = on;

do $guard$
begin
  if (select md5(prosrc) from pg_proc where oid='public.premier_due_v1()'::regprocedure)
      is distinct from '1ae96d778101b47149e55584c0037e90'
    or (select md5(prosrc) from pg_proc where oid='public.coverage_tv_due_v1(integer,uuid)'::regprocedure)
      is distinct from 'e2119e1cdf9bf2e5c1bee3ea6e09f7e8'
    or (select md5(prosrc) from pg_proc where oid='public.coverage_tv_batch_v1(integer,uuid)'::regprocedure)
      is distinct from '6b8eb46c1720446c13667ccc94797a2a'
    or (select md5(prosrc) from pg_proc where oid='public.liga_desk_fixtures_v4()'::regprocedure)
      is distinct from '084e39fb47b51988782c48d3a60a6192'
    then raise exception 'Coverage routines changed during deployment'; end if;
end $guard$;

create schema jornada_coverage;
revoke all on schema jornada_coverage from public, anon, authenticated;
grant usage on schema jornada_coverage to service_role;
create table jornada_coverage.rounds (
  matchday_id uuid primary key references public.matchdays(id) on delete cascade,
  season_id uuid not null references public.seasons(id) on delete cascade,
  teams uuid[] not null,
  locked boolean not null
);
alter table jornada_coverage.rounds enable row level security;
revoke all on jornada_coverage.rounds from public,anon,authenticated,service_role;
grant select on jornada_coverage.rounds to service_role;

-- Only the 2nd division and Ligue 1 remove fixed teams BEFORE ranking.
-- In the other leagues a permanent club in the top N consumes its place.
create function jornada_coverage.refresh_season(p_season uuid)
returns void language plpgsql security invoker set search_path='' as $fn$
declare
  league text;
  season_label text;
  fixed text[];
  places integer;
begin
  select c.slug,s.label into league,season_label from public.seasons s
    join public.competitions c on c.id=s.competition_id where s.id=p_season;
  select f.clubs,f.n into fixed,places from (values
    ('liga-portugal-2', array['benfica-b','fc-porto-b','sporting-cp-b'], 3),
    ('premier-league', array['arsenal','manchester-city','chelsea','manchester-united'], 2),
    ('la-liga', array['fc-barcelona','real-madrid','atletico-de-madrid'], 4),
    ('serie-a', array['juventus','inter-de-milao','ac-milan','fiorentina'], 3),
    ('bundesliga', array['bayern-munchen','borussia-dortmund'], 2),
    ('ligue-1', array['paris-saint-germain'], 1)
  ) f(slug,clubs,n) where f.slug=league;
  if not found then return; end if;
  -- Serialize simultaneous final results in one league, never across leagues.
  perform pg_advisory_xact_lock(174009,hashtext(p_season::text));

  with games as materialized (
    select d.id,d.number,m.home_team_id,m.away_team_id,m.status,m.kickoff_at,
           m.home_score,m.away_score
    from public.matches m join public.matchdays d on d.id=m.matchday_id and d.season_id=m.season_id
    where m.season_id=p_season
  ), days as (
    select id,number,min(kickoff_at) filter(where status not in ('cancelled','postponed')) as first_at,
      bool_or(status in ('live','halftime','finished') or
        (status='scheduled' and kickoff_at<=statement_timestamp())) is true as started
    from games group by id,number
  ), open_days as materialized (
    select d.*, r.teams as previous from days d
    left join jornada_coverage.rounds r on r.matchday_id=d.id and r.season_id=p_season
    where not coalesce(r.locked,false)
  ), results as materialized (
    select g.number,g.kickoff_at, v.club, v.gf, v.ga
    from games g cross join lateral (values
      (g.home_team_id,g.home_score,g.away_score),
      (g.away_team_id,g.away_score,g.home_score)
    ) v(club,gf,ga)
    where g.status='finished' and g.home_score>=0 and g.away_score>=0
  ), ranked as (
    select d.id,t.id as team_id,
      row_number() over (partition by d.id order by
        sum(case when r.gf>r.ga then 3 when r.gf=r.ga then 1 else 0 end)
          - case when league='ligue-1' and season_label='2026/27' and d.number>=15
              and t.slug='olympique-de-marseille' then 1 else 0 end desc,
        sum(r.gf-r.ga) desc,sum(r.gf) desc,lower(t.name),t.slug,t.id) as pos
    from open_days d join results r on r.number<d.number
      and (d.first_at is null or r.kickoff_at is null or r.kickoff_at<d.first_at)
    join public.teams t on t.id=r.club
    where (not d.started or d.previous is null)
      and (league not in ('liga-portugal-2','ligue-1') or not (t.slug=any(fixed)))
    group by d.id,d.number,t.id,t.slug,t.name
  ), picks as (
    select d.id, t.id as team_id from open_days d cross join public.teams t where t.slug=any(fixed)
    union
    select id, team_id from ranked where pos<=places
  )
  insert into jornada_coverage.rounds as dest(matchday_id,season_id,teams,locked)
    select d.id,p_season,
      case when d.started and d.previous is not null then d.previous
           else coalesce(array_agg(p.team_id order by p.team_id) filter(where p.team_id is not null),'{}') end,
      d.started
    from open_days d left join picks p on p.id=d.id
    group by d.id,d.started,d.previous
  on conflict (matchday_id) do update
    set teams=excluded.teams,locked=excluded.locked,season_id=excluded.season_id
    where (not dest.locked or dest.season_id<>excluded.season_id)
      and (dest.teams,dest.locked,dest.season_id) is distinct from (excluded.teams,excluded.locked,excluded.season_id);
end $fn$;
revoke all on function jornada_coverage.refresh_season(uuid) from public,anon,authenticated,service_role;

-- Statement-level transitions combine bulk imports. A minute tick, a live
-- goal, a TV change or an editor's override does not recompute the standings.
create function jornada_coverage.after_games()
returns trigger language plpgsql security definer set search_path='' as $fn$
declare seasons uuid[]; sid uuid;
begin
  if tg_op='INSERT' then
    select array_agg(distinct season_id order by season_id) into seasons from incoming where matchday_id is not null;
  elsif tg_op='DELETE' then
    select array_agg(distinct season_id order by season_id) into seasons from outgoing where matchday_id is not null;
  else
    select array_agg(distinct v.season_id order by v.season_id) into seasons
    from incoming n join outgoing o using(id)
    cross join lateral (values(n.season_id),(o.season_id)) v(season_id)
    where (n.matchday_id is not null or o.matchday_id is not null)
      and ((n.season_id,n.matchday_id,n.home_team_id,n.away_team_id,n.kickoff_at,n.status)
        is distinct from (o.season_id,o.matchday_id,o.home_team_id,o.away_team_id,o.kickoff_at,o.status)
        or (n.status='finished' and (n.home_score,n.away_score) is distinct from (o.home_score,o.away_score)));
  end if;
  foreach sid in array coalesce(seasons,'{}') loop
    perform jornada_coverage.refresh_season(sid);
  end loop;
  return null;
end $fn$;
revoke all on function jornada_coverage.after_games() from public,anon,authenticated,service_role;

create trigger coverage_on_insert after insert on public.matches
  referencing new table as incoming for each statement execute function jornada_coverage.after_games();
create trigger coverage_on_delete after delete on public.matches
  referencing old table as outgoing for each statement execute function jornada_coverage.after_games();
create trigger coverage_on_update after update on public.matches
  referencing old table as outgoing new table as incoming for each statement execute function jornada_coverage.after_games();

-- Bootstrap only seasons in play. New seasons are handled by the calendar import.
do $seed$
declare sid uuid;
begin
  for sid in
    select s.id from public.seasons s join public.competitions c on c.id=s.competition_id
      where c.is_active and c.slug in ('liga-portugal-2','premier-league','la-liga','serie-a','bundesliga','ligue-1')
        and (s.is_current or exists (select from public.matches m where m.season_id=s.id
          and m.scheduled_date>=(statement_timestamp() at time zone 'Europe/Lisbon')::date-2))
    order by s.id
  loop perform jornada_coverage.refresh_season(sid); end loop;
end $seed$;

-- PostgREST computed field. One indexed lookup, no standings in public payloads.
create function public.coverage_auto(public.matches)
returns boolean language sql stable security invoker set search_path='' as $fn$
  select case when c.slug='liga-portugal' then true
    when r.matchday_id is not null then ($1).home_team_id=any(r.teams) or ($1).away_team_id=any(r.teams)
    else null end
  from public.competitions c left join jornada_coverage.rounds r
    on r.matchday_id=($1).matchday_id and r.season_id=($1).season_id
  where c.id=($1).competition_id
$fn$;
revoke all on function public.coverage_auto(public.matches) from public,anon,authenticated;
grant execute on function public.coverage_auto(public.matches) to service_role;

-- Preserve the existing runner, pending checks, TV windows and optimistic writes.
create or replace function public.premier_due_v1()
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
      and coalesce(m.coverage_override,public.coverage_auto(m),false)
$$;

create function public.liga_desk_fixtures_v5()
returns table (id uuid, matchday_id uuid, season text, round_no integer,
  home text, away text, kickoff_at timestamptz, status text, home_score integer,
  away_score integer, live_revision bigint, minute integer, live_started_at timestamptz,
  live_base_minute integer, is_clock_running boolean, archive jsonb, stories jsonb, coverage jsonb,
  competition_slug text, home_slug text, away_slug text, coverage_override boolean, premier_goals jsonb, coverage_auto boolean)
language sql stable security invoker set search_path='' as $$
  select f.*,public.coverage_auto(m)
  from public.liga_desk_fixtures_v4() f join public.matches m on m.id=f.id
$$;
revoke all on function public.liga_desk_fixtures_v5() from public,anon,authenticated;
grant execute on function public.liga_desk_fixtures_v5() to service_role;

create or replace function public.coverage_tv_due_v1(p_hours integer, p_match uuid default null)
returns table(id uuid, league text, kickoff_at timestamptz, coverage_override boolean,
  home_slug text, away_slug text, home_names text[], away_names text[], channel_id uuid, current_channel text)
language sql stable security invoker set search_path='' as $$
  select m.id, c.slug::text, m.kickoff_at, m.coverage_override, h.slug::text, a.slug::text,
    array_remove(array[h.name,h.public_name,h.short_name]::text[],null),
    array_remove(array[a.name,a.public_name,a.short_name]::text[],null),
    m.broadcast_channel_id,b.name::text
  from public.matches m
  join public.competitions c on c.id=m.competition_id and c.is_active
  join public.teams h on h.id=m.home_team_id join public.teams a on a.id=m.away_team_id
  left join public.broadcast_channels b on b.id=m.broadcast_channel_id
  where (p_match is null or m.id=p_match) and m.matchday_id is not null
    and m.status='scheduled' and m.kickoff_at>statement_timestamp()
    and m.kickoff_at<=statement_timestamp()+make_interval(hours=>least(72,greatest(0,p_hours)))
    and m.scheduled_date=(m.kickoff_at at time zone 'Europe/Lisbon')::date
    and (m.broadcast_channel_id is null or lower(replace(b.name,' ','')) in ('sporttv','dazn'))
    and c.slug in ('liga-portugal','liga-portugal-2','premier-league','la-liga','serie-a','bundesliga','ligue-1')
    and coalesce(m.coverage_override,public.coverage_auto(m),false)
$$;

create or replace function public.coverage_tv_batch_v1(p_hours integer, p_match uuid default null)
returns table(fixtures jsonb, channels jsonb)
language sql stable security invoker set search_path='' as $$
  select jsonb_agg(to_jsonb(d) || jsonb_build_object('coverage_auto',public.coverage_auto(m))
      order by d.kickoff_at,d.id),
    (select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',b.name)),'[]'::jsonb)
     from public.broadcast_channels b where b.country='Portugal' or (b.country is null and b.name='Sport TV 7'))
  from public.coverage_tv_due_v1(p_hours,p_match) d join public.matches m on m.id=d.id having count(*)>0
$$;

notify pgrst,'reload schema';
