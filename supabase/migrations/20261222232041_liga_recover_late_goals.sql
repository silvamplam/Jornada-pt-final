begin;

-- Reuse the existing batch only when a final score is missing clips.
create or replace function public.liga_desk_fixtures_v3()
returns table (id uuid, matchday_id uuid, season text, round_no integer,
  home text, away text, kickoff_at timestamptz, status text, home_score integer,
  away_score integer, live_revision bigint, minute integer, live_started_at timestamptz,
  live_base_minute integer, is_clock_running boolean, archive jsonb, stories jsonb, coverage jsonb)
language sql stable security invoker set search_path=''
as $$
  select f.*,jsonb_strip_nulls(jsonb_build_object(
    'clips',case when f.status in ('live','halftime') then k.goal_clips
      when late.pending then coalesce(k.goal_clips,'[]'::jsonb) end,
    'source',k.fixture_no,'article',k.article_id,'ready',k.lineups is not null,
    'squad',case when k.article_id is not null and k.published_report_at is null
      and (f.status in ('live','halftime') or (f.status='scheduled' and f.kickoff_at<=now()))
      then k.lineups when late.pending then k.lineups end,
    'bodyHash',encode(sha256(convert_to(k.live_body,'UTF8')),'hex'),
    'hadShotBalance',k.live_keys ? 'shots',
    'bodyCursor',k.live_cursor,'bodySource',k.live_source,'bodyFault',k.live_fault,
    'techniques',(select jsonb_agg(x order by x) from jsonb_array_elements_text(k.live_keys) x
      where x like 'bike:%' and f.status in ('live','halftime')),
    'bodyIntroUntil',k.live_intro_until,
    'approvedPhoto',case when f.archive is not null then k.approved_photo end,
    'bodyBlocked',case when f.status in ('live','halftime') and k.article_id is not null then
      not exists(select from public.editorial_articles a where a.id=k.article_id and a.status='published'
        and a.body=coalesce(k.live_body,'')||coalesce(k.live_intro,'')||coalesce(k.lineups,'')||coalesce(k.original_body,'')) end,
    'previews',case when k.article_id is null and f.status<>'finished'
      then (select jsonb_agg(to_jsonb(p)) from public.liga_opening_previews_v1(f.matchday_id) p) end,
    'linked',exists(select from public.match_chronicles r where r.match_id=f.id),
    'summary',video.available,
    'report',case when f.status='finished' and f.kickoff_at>now()-interval '5 hours'
      and k.published_report_at is null then (select jsonb_build_object('id',a.id,'label',a.label,'version',a.updated_at)
        from public.editorial_articles a where a.id=k.article_id and a.matchday_id=f.matchday_id
        and a.status='published' and a.label ~* '^(onzes|direto) *[|]') end))
  from public.liga_desk_fixtures_v2() f left join public.liga_match_coverage k on k.match_id=f.id
  cross join lateral (select case when f.status='finished' then exists(
    select from public.matchday_roundup_items r where r.matchday_id=f.matchday_id and r.match_id=f.id
  ) end as available) video
  cross join lateral (select video.available is false and f.kickoff_at>now()-interval '5 hours'
    and f.home_score+f.away_score>coalesce(jsonb_array_length(k.goal_clips),0)
    and coalesce(jsonb_array_length(k.goal_clips),0)<5 as pending) late
$$;

-- A live worker cannot write after full time. Only a separate, additive
-- update for the same final revision can fill the gap before the summary.
create function public.liga_add_final_goal_clips_v1(
  p_id uuid,p_kickoff timestamptz,p_version bigint,p_home int,p_away int,p_old jsonb,p_new jsonb)
returns void language plpgsql security invoker set search_path=''
as $$
declare
  round_id uuid;
begin
  if jsonb_typeof(p_old) is distinct from 'array' or jsonb_typeof(p_new) is distinct from 'array'
    then return; end if;
  if jsonb_array_length(p_new)<=jsonb_array_length(p_old) or jsonb_array_length(p_new)>least(5,p_home+p_away)
     or not p_new @> p_old or (select count(distinct value->>'id') from jsonb_array_elements(p_new))<>jsonb_array_length(p_new)
    then return; end if;
  select m.matchday_id into round_id from public.matches m join public.competitions c on c.id=m.competition_id
    where m.id=p_id and c.slug='liga-portugal' and m.status='finished'
      and m.kickoff_at>now()-interval '5 hours' and m.kickoff_at<=now() and m.kickoff_at=p_kickoff
      and m.live_revision=p_version and m.home_score=p_home and m.away_score=p_away for update of m;
  if round_id is null or exists(select from public.matchday_roundup_items r
    where r.matchday_id=round_id and r.match_id=p_id) then return; end if;
  insert into public.liga_match_coverage as k(match_id,goal_clips)
    select p_id,p_new where p_old='[]'::jsonb or exists(select from public.liga_match_coverage
      where match_id=p_id and goal_clips=p_old)
    on conflict(match_id) do update set goal_clips=excluded.goal_clips
      where coalesce(k.goal_clips,'[]'::jsonb)=p_old;
end $$;

revoke all on function public.liga_add_final_goal_clips_v1(uuid,timestamptz,bigint,int,int,jsonb,jsonb)
  from public,anon,authenticated;
grant execute on function public.liga_add_final_goal_clips_v1(uuid,timestamptz,bigint,int,int,jsonb,jsonb)
  to service_role;
commit;
