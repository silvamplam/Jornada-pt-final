begin;

-- Keep the previous reader available to instances on the preceding release.
-- Do not load article bodies, photographs or the full edition to detect a goal.
create function public.liga_desk_fixtures_v2()
returns table (id uuid, matchday_id uuid, season text, round_no integer,
  home text, away text, kickoff_at timestamptz, status text, home_score integer,
  away_score integer, live_revision bigint, minute integer, live_started_at timestamptz,
  live_base_minute integer, is_clock_running boolean, archive jsonb, stories jsonb)
language sql stable security invoker set search_path = ''
as $$
  select f.*, case when f.status <> 'finished' then (
    select jsonb_agg(jsonb_build_object('id',a.id,'label',a.label,'version',a.updated_at))
      from public.editorial_articles a
      where a.matchday_id=f.matchday_id and a.status='published'
        and a.label ~* '(^|\|)[[:space:]]*(direto|em direto|ao vivo|onzes|onzes oficiais)[[:space:]]*(\||$)'
  ) end from public.liga_desk_fixtures_v1() f
$$;
revoke all on function public.liga_desk_fixtures_v2() from public,anon,authenticated;
grant execute on function public.liga_desk_fixtures_v2() to service_role;

-- A score and the matching live headline become visible at the same commit.
-- A simultaneous editorial save wins over the automatic text. The score can
-- still advance. An unchanged clock tick is not a reason to touch an article.
create function public.liga_score_copy_v1(
  p_match uuid, p_round uuid, p_kickoff timestamptz, p_version bigint, p_status text,
  p_change jsonb, p_article uuid, p_old_label text, p_edited timestamptz,
  p_label text, p_title text, p_subtitle text)
returns table (live_revision integer, edited timestamptz)
language plpgsql security invoker set search_path = ''
as $$
declare
  previous public.matches%rowtype;
  desired public.matches%rowtype;
  new_revision integer;
  written timestamptz;
begin
  select m.* into previous from public.matches m join public.competitions c on c.id=m.competition_id
    where c.slug='liga-portugal' and m.id=p_match and m.matchday_id=p_round and m.manual_override
      and m.kickoff_at=p_kickoff and m.kickoff_at between now()-interval '5 hours' and now()
      and m.live_revision=p_version and m.status=p_status and m.status in ('scheduled','live','halftime')
      and (m.status <> 'live' or m.is_clock_running) for update of m;
  if not found then return; end if;
  desired := pg_catalog.jsonb_populate_record(previous,p_change);
  if desired.status is null or desired.status not in ('live','halftime','finished')
     or desired.home_score is null or desired.away_score is null
     or desired.home_score not between 0 and 99 or desired.away_score not between 0 and 99
     or desired.is_clock_running is distinct from (desired.status='live')
     or (desired.status='finished' and p_kickoff>now()-interval '90 minutes')
     or (previous.status,previous.home_score,previous.away_score)
        is not distinct from (desired.status,desired.home_score,desired.away_score) then
    return;
  end if;
  update public.matches m set home_score=desired.home_score,away_score=desired.away_score,
    status=desired.status,minute=desired.minute,live_base_minute=desired.live_base_minute,
    live_started_at=desired.live_started_at,is_clock_running=desired.is_clock_running
    where m.id=p_match returning m.live_revision into new_revision;
  if p_old_label ~* '(^|\|)[[:space:]]*(direto|em direto|ao vivo|onzes|onzes oficiais)[[:space:]]*(\||$)'
    and length(p_title) between 4 and 145 and length(p_subtitle) between 4 and 320
    and length(p_label) between 5 and 140
    and ((desired.status<>'finished' and p_label like 'DIRETO | %')
      or (desired.status='finished' and strpos(p_label,' '||desired.home_score||'-'||desired.away_score||' ')>0))
  then
    update public.editorial_articles a set label=p_label,title=p_title,subtitle=p_subtitle,updated_at=now()
      where a.id=p_article and a.status='published' and a.matchday_id=p_round
        and a.label=p_old_label and a.updated_at=p_edited
      returning a.updated_at into written;
  end if;
  return query select new_revision,written;
end;
$$;
revoke all on function public.liga_score_copy_v1(uuid,uuid,timestamptz,bigint,text,jsonb,uuid,text,timestamptz,text,text,text)
  from public,anon,authenticated;
grant execute on function public.liga_score_copy_v1(uuid,uuid,timestamptz,bigint,text,jsonb,uuid,text,timestamptz,text,text,text)
  to service_role;

commit;
