create role anon;
create role authenticated;
create role service_role bypassrls;
create table public.competitions(id uuid primary key default gen_random_uuid(), slug text unique, is_active boolean default true);
create table public.seasons(id uuid primary key default gen_random_uuid(), competition_id uuid references public.competitions, label text default '2026/27', is_current boolean default true, starts_on date, ends_on date);
create table public.matchdays(id uuid primary key default gen_random_uuid(), season_id uuid references public.seasons, number int not null, starts_on date);
create table public.teams(id uuid primary key default gen_random_uuid(), slug text unique, name text, public_name text, short_name text);
create table public.broadcast_channels(id uuid primary key default gen_random_uuid(), name text, country text);
create table public.matches(id uuid primary key default gen_random_uuid(), competition_id uuid references public.competitions, season_id uuid references public.seasons, matchday_id uuid references public.matchdays, home_team_id uuid references public.teams, away_team_id uuid references public.teams,
status text default 'scheduled', kickoff_at timestamptz, scheduled_date date, home_score int, away_score int, broadcast_channel_id uuid references public.broadcast_channels,
manual_override boolean default true, live_revision bigint default 0, minute int, live_started_at timestamptz, live_base_minute integer,is_clock_running boolean default false, coverage_override boolean, premier_goals jsonb);
create index matches_season on public.matches(season_id);
create index matches_matchday on public.matches(matchday_id);
grant select on all tables in schema public to service_role;
create function public.liga_desk_fixtures_v3()
returns table (id uuid, matchday_id uuid, season text, round_no integer,
  home text, away text, kickoff_at timestamptz, status text, home_score integer,
  away_score integer, live_revision bigint, minute integer, live_started_at timestamptz,
  live_base_minute integer, is_clock_running boolean, archive jsonb, stories jsonb, coverage jsonb)
language sql stable as $$
  select m.id,m.matchday_id,s.label,d.number,h.name,a.name,m.kickoff_at,m.status,m.home_score,m.away_score,m.live_revision,m.minute,m.live_started_at,m.live_base_minute,m.is_clock_running,null::jsonb,null::jsonb,null::jsonb
  from public.matches m join public.seasons s on s.id=m.season_id join public.matchdays d on d.id=m.matchday_id
  join public.teams h on h.id=m.home_team_id join public.teams a on a.id=m.away_team_id
  join public.competitions c on c.id=m.competition_id and c.slug='liga-portugal'
$$;
