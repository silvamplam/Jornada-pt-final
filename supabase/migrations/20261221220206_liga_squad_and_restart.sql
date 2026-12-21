begin;

-- Reuse the two public squads of the active game in the same private
-- request. No extra storage read, unpublished copy or historical line-up.
create or replace function public.liga_desk_fixtures_v3()
returns table (id uuid, matchday_id uuid, season text, round_no integer,
  home text, away text, kickoff_at timestamptz, status text, home_score integer,
  away_score integer, live_revision bigint, minute integer, live_started_at timestamptz,
  live_base_minute integer, is_clock_running boolean, archive jsonb, stories jsonb, coverage jsonb)
language sql stable security invoker set search_path=''
as $$
  select f.*,jsonb_strip_nulls(jsonb_build_object(
    'source',k.fixture_no,'article',k.article_id,'ready',k.lineups is not null,
    'squad',case when k.article_id is not null and k.published_report_at is null
      and (f.status in ('live','halftime') or (f.status='scheduled' and f.kickoff_at<=now()))
      then k.lineups end,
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
    'summary',case when f.status='finished' then exists(select from public.matchday_roundup_items r
      where r.matchday_id=f.matchday_id and r.match_id=f.id) end,
    'report',case when f.status='finished' and f.kickoff_at>now()-interval '5 hours'
      and k.published_report_at is null then (select jsonb_build_object('id',a.id,'label',a.label,'version',a.updated_at)
        from public.editorial_articles a where a.id=k.article_id and a.matchday_id=f.matchday_id
        and a.status='published' and a.label ~* '^(onzes|direto) *[|]') end))
  from public.liga_desk_fixtures_v2() f left join public.liga_match_coverage k on k.match_id=f.id
$$;

-- Keep the existing job, endpoint, timeout, token and idle schedule.
-- During the likely restart window avoid a full minute between polls.
-- A clock change still requires explicit confirmation from two sources.
select cron.schedule('jornada-liga-diretos-resumos-v1','30 seconds',$job$
  with generated as materialized (
    select encode(extensions.gen_random_bytes(32),'hex') as token
    where case when extract(second from statement_timestamp())<30 then
      exists (select 1 from jornada_private.liga_due_matches_v1())
    else exists (select 1 from public.matches m join public.competitions c on c.id=m.competition_id
      where c.slug='liga-portugal' and m.manual_override and m.matchday_id is not null
        and (m.status='scheduled' or (m.status='live' and m.is_clock_running)
          or (m.status='halftime' and m.kickoff_at between now()-interval '90 minutes' and now()-interval '55 minutes'))
        and m.kickoff_at between now()-interval '5 hours' and now()) end
  ), stored as (
    insert into jornada_private.match_video_summary_automation_tokens(token_hash,expires_at)
    select encode(extensions.digest(convert_to(token,'UTF8'),'sha256'),'hex'),
      statement_timestamp()+interval '90 seconds' from generated returning token_hash
  )
  select net.http_post(
    url := 'https://www.jornada.pt/api/cron/jornada/video-summaries',
    headers := jsonb_build_object('Content-Type','application/json'),
    body := jsonb_build_object('token',generated.token),
    timeout_milliseconds := 55000
  ) from generated cross join stored;
$job$);

commit;
