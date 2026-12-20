begin;

-- Keep the cheap calendar check in Postgres. Do not wake the application when
-- there is no game in progress or missing video. One job covers simultaneous games.
create index if not exists matches_liga_automation_kickoff_idx
  on public.matches (kickoff_at) where status in ('scheduled','live','halftime','finished');

create or replace function jornada_private.liga_due_matches_v1()
returns table (match_id uuid)
language sql stable set search_path = ''
as $$
  select m.id from public.matches m
  join public.competitions c on c.id=m.competition_id and c.slug='liga-portugal'
  where m.matchday_id is not null
    and m.kickoff_at between now() - interval '14 days' and now()
    and m.status in ('scheduled','live','halftime','finished')
    and (
      (m.status in ('scheduled','live','halftime') and m.manual_override is true
        and m.kickoff_at > now() - interval '5 hours'
        and (m.status <> 'live' or m.is_clock_running is true))
      or
      (m.status='finished' and m.home_score is not null and m.away_score is not null
        and not exists (select 1 from public.matchday_roundup_items r
                        where r.matchday_id=m.matchday_id and r.match_id=m.id)
        and (m.kickoff_at > now() - interval '5 hours'
          or (m.kickoff_at > now() - interval '1 day' and extract(minute from now())::int % 5=0)
          or extract(minute from now())::int=0))
    )
$$;
revoke all on function jornada_private.liga_due_matches_v1() from public, anon, authenticated, service_role;

-- Only the minimum context for the fixtures that actually need attention.
create or replace function public.liga_pending_fixtures_v1()
returns table (id uuid, matchday_id uuid, season text, round_no integer,
  home text, away text, kickoff_at timestamptz, status text, home_score integer,
  away_score integer, live_revision bigint, minute integer, live_started_at timestamptz,
  live_base_minute integer, is_clock_running boolean)
language sql stable security definer set search_path = ''
as $$
  select m.id,m.matchday_id,s.label::text,d.number::int,h.name::text,a.name::text,
    m.kickoff_at::timestamptz,m.status::text,m.home_score::int,m.away_score::int,
    m.live_revision::bigint,m.minute::int,m.live_started_at::timestamptz,
    m.live_base_minute::int,m.is_clock_running
  from jornada_private.liga_due_matches_v1() due
  join public.matches m on m.id=due.match_id
  join public.matchdays d on m.matchday_id=d.id and m.season_id=d.season_id
  join public.seasons s on d.season_id=s.id and m.competition_id=s.competition_id
  join public.teams h on h.id=m.home_team_id join public.teams a on a.id=m.away_team_id
  order by m.kickoff_at desc, m.id
$$;
revoke all on function public.liga_pending_fixtures_v1() from public, anon, authenticated;
grant execute on function public.liga_pending_fixtures_v1() to service_role;

-- Compare the exact final result again under lock. A replay, a rejection,
-- a manual replacement or a simultaneous edit must never claim a second slot.
create or replace function public.liga_publish_vsports_v1(
  p_match uuid, p_round uuid, p_revision bigint, p_home integer, p_away integer,
  p_video text, p_source text, p_player text, p_image text, p_title text,
  p_caption text, p_published timestamptz
) returns table (published boolean)
language plpgsql security invoker set search_path = ''
as $$
declare
  fixture public.matches%rowtype;
  slot integer;
  candidate uuid;
begin
  if p_video is null or p_video !~ '^[0-9]+$'
    or p_source is null or p_source !~ '^https://(ligaportugal\.)?vsports\.pt/(liga|vsports)/vod/'
    or p_player is null or p_player !~ '^https://vsports\.pt/(liga|vsports)/embd/'
    or p_player !~ ('-' || p_video || '([?]|$)') or p_source !~ ('-' || p_video || '([?]|$)')
    or p_published is null or p_published > now() + interval '2 hours'
    or p_title is null or p_title !~* 'resumo[[:space:]]' or p_title ~* 'flash' then
    return query select false; return;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_round::text,0));
  select m.* into fixture from public.matches m
    join public.competitions c on c.id=m.competition_id and c.slug='liga-portugal'
    where m.id=p_match and m.matchday_id=p_round and m.status='finished'
      and m.live_revision=p_revision and m.home_score=p_home and m.away_score=p_away
      and p_published between m.kickoff_at - interval '2 hours' and m.kickoff_at + interval '14 days'
    for update of m;
  if not found or exists (select 1 from public.matchday_roundup_items r
    where r.matchday_id=p_round and (r.match_id=p_match or r.video_url=p_player
      or (r.match_id is null and r.type in ('video','resumo') and r.title=p_caption))) then
    return query select false; return;
  end if;
  select n into slot from generate_series(1,10) n
    where not exists (select 1 from public.matchday_roundup_items r
                      where r.matchday_id=p_round and r.sort_order=n)
    order by (n = (select count(*) from public.matches m where m.matchday_id=p_round
      and (m.kickoff_at,m.id) <= (fixture.kickoff_at,fixture.id))) desc, n limit 1;
  if slot is null then return query select false; return; end if;
  insert into public.match_video_summary_candidates as existing
    (matchday_id,match_id,provider,provider_video_id,canonical_url,source_url,playable_media_url,
     title,channel_title,video_published_at,thumbnail_url,is_embeddable,source_key,
     match_confidence,summary_kind,status,last_synced_at)
    values (p_round,p_match,'vsports',p_video,p_source,p_source,p_player,p_title,
      'VSPORTS',p_published,p_image,true,'vsports:'||fixture.competition_id,100,'full','used',now())
    on conflict (provider,provider_video_id) do update set
      status='used',last_synced_at=now(),summary_kind='full',match_confidence=100,
      title=p_title,playable_media_url=p_player,source_url=p_source,canonical_url=p_source,
      thumbnail_url=p_image,is_embeddable=true,video_published_at=p_published
    where existing.status='candidate' and existing.matchday_id=p_round and existing.match_id=p_match
    returning id into candidate;
  if candidate is null then return query select false; return; end if;
  insert into public.match_video_summary_discoveries
    (matchday_id,match_id,source_provider,source_item_id,source_url,playable_media_url,
     title,summary_kind,diagnostic_reason,match_confidence,last_synced_at)
    values (p_round,p_match,'vsports',p_video,p_source,p_player,p_title,'full','full',100,now())
    on conflict (matchday_id,source_provider,source_item_id) do update set
      match_id=p_match,source_url=p_source,playable_media_url=p_player,title=p_title,
      summary_kind='full',diagnostic_reason='full',match_confidence=100,last_synced_at=now();
  insert into public.matchday_roundup_items
    (matchday_id,match_id,label,title,subtitle,video_url,image_url,is_embeddable,
     source_candidate_id,type,sort_order,status,updated_at)
    values (p_round,p_match,'Vídeo',p_caption,'Golos e resumo do jogo',p_player,
      p_image,true,candidate,'video',slot,'published',now());
  return query select true;
end;
$$;
revoke all on function public.liga_publish_vsports_v1(uuid,uuid,bigint,integer,integer,text,text,text,text,text,text,timestamptz)
  from public,anon,authenticated;
grant execute on function public.liga_publish_vsports_v1(uuid,uuid,bigint,integer,integer,text,text,text,text,text,text,timestamptz)
  to service_role;

-- The existing one-use token is consumed by the server, never by a reader.
select cron.schedule('jornada-liga-diretos-resumos-v1','* * * * *',$job$
  with generated as materialized (
    select encode(extensions.gen_random_bytes(32),'hex') as token
    where exists (select 1 from jornada_private.liga_due_matches_v1())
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
