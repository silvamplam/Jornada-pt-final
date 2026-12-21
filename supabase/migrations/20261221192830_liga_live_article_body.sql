begin;

-- Keep the machine-owned opening separate from the two teams, the newsroom's
-- initial account and the preview. Only hashes and source IDs go to the job.
alter table public.liga_match_coverage
  add column live_body text,
  add column live_body_at timestamptz,
  add column live_title text,
  add column live_subtitle text,
  add column live_heading_at timestamptz,
  add column live_source text,
  add column live_cursor integer,
  add column live_keys jsonb,
  add column live_fault jsonb,
  add column live_intro text,
  add column live_intro_until integer,
  add column approved_photo jsonb;

-- An intact match photo remains eligible after another confirmed goal.
alter table public.liga_match_photos add column goal_count integer;
create or replace function public.liga_photo_targets_v1(p_match uuid,p_round uuid)
returns jsonb language sql stable security invoker set search_path=''
as $$
  select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'id',a.id,'label',a.label,'version',a.updated_at,'image',a.image_url,'caption',a.image_caption,
    'after',case when p.stage='play' then p.published_at end,
    'stage',p.stage,'page',p.source_page,'seen',(select jsonb_agg(split_part(d.decision_key,':',3))
      from public.editorial_image_decisions d where d.decision_key like 'liga-photo:'||p_match::text||':%'))))
  from public.editorial_articles a
  join public.matches m on m.id=p_match and m.matchday_id=p_round
  left join public.liga_match_coverage k on k.match_id=p_match
  left join public.liga_match_photos p on p.match_id=p_match
  where a.matchday_id=p_round and a.status='published' and nullif(btrim(a.image_url),'') is not null
    and (k.article_id is null or k.article_id=a.id)
    and a.label ~* '(^|[|])[[:space:]]*(direto|em direto|ao vivo|onzes|onzes oficiais)[[:space:]]*([|]|$)'
    and ((p.match_id is null and a.image_caption ~* '\marquivo\M')
      or (p.article_id=a.id and (p.stage in ('arrival','warmup') or (p.stage='play'
          and m.status in ('live','halftime') and p.goal_count<m.home_score+m.away_score))
          and p.image_url=a.image_url and p.caption=a.image_caption))
$$;

create or replace function public.liga_publish_photo_v2(
  p_match uuid, p_round uuid, p_article uuid, p_label text, p_version timestamptz,
  p_previous text, p_old_caption text, p_photo text, p_source text, p_caption text,
  p_digest text, p_kickoff timestamptz, p_stage text, p_page text)
returns table (published boolean)
language plpgsql security invoker set search_path=''
as $$
declare
  decision text := 'replacement:' || p_article::text || ':liga:' || p_digest;
  article public.editorial_articles%rowtype;
  previous public.liga_match_photos%rowtype;
  fixture public.matches%rowtype;
  coverage public.liga_match_coverage%rowtype;
  second_source boolean := p_stage='play'
    and p_source ~ '^https://cdn\.record\.pt/images/[0-9]{4}-[0-9]{2}/img_1280x720uu[0-9]{4}(-[0-9]{2}){5}-[0-9]{4,12}\.jpg$'
    and split_part(p_source,'/',5)=to_char(p_kickoff at time zone 'Europe/Lisbon','YYYY-MM')
    and left(split_part(p_source,'uu',2),10)=to_char(p_kickoff at time zone 'Europe/Lisbon','YYYY-MM-DD')
    and substr(split_part(p_source,'uu',2),12,8) between to_char(p_kickoff at time zone 'Europe/Lisbon','HH24-MI-SS')
      and to_char(now() at time zone 'Europe/Lisbon','HH24-MI-SS')
    and p_page ~ '^https://www\.record\.pt/jogos-em-direto/[0-9]+/[a-z0-9-]+-vs-[a-z0-9-]+$';
begin
  if (p_stage in ('arrival','warmup','play')
    and (second_source or (p_source ~ '^https://sportal365images\.com/process/smp-images-production/abola\.pt/[0-9]{8}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpe?g|webp)$'
    and split_part(p_source,'/',7)=to_char(p_kickoff at time zone 'Europe/Lisbon','DDMMYYYY')
    and p_page ~ '^https://www\.abola\.pt/futebol/jogo/[a-z0-9-]+-[0-9]+/liveblog$'))
    and p_digest ~ '^[0-9a-f]{64}$' and length(p_caption) between 20 and 350
    and p_label ~* '(^|[|])[[:space:]]*(direto|em direto|ao vivo|onzes|onzes oficiais)[[:space:]]*([|]|$)') is not true
    then return query select false; return; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_round::text,0));
  select m.* into fixture from public.matches m join public.competitions c on m.competition_id=c.id
    where c.slug='liga-portugal' and m.id=p_match and m.matchday_id=p_round and m.manual_override
      and m.kickoff_at=p_kickoff and m.kickoff_at between now()-interval '5 hours' and now()+interval '90 minutes'
      and (m.status<>'live' or m.is_clock_running) for share of m;
  if not found then return query select false; return; end if;
  select * into coverage from public.liga_match_coverage where match_id=p_match for share;
  select * into previous from public.liga_match_photos where match_id=p_match for update;
  if (coverage.article_id is not null and coverage.article_id<>p_article)
    or coverage.published_report_at is not null
    or exists(select from public.match_chronicles r where r.match_id=p_match or r.article_id=p_article)
    or (p_stage='play' and (fixture.status not in ('live','halftime','finished') or p_kickoff>now()))
    or (p_stage<>'play' and (fixture.status<>'scheduled' or coverage.article_id is distinct from p_article
      or coverage.published_lineups_at is null or coverage.lineups is null or p_label not like 'ONZES | %'))
    or (previous.match_id is null and coalesce(p_old_caption,'') !~* '\marquivo\M')
    or (previous.match_id is not null and (
      previous.article_id<>p_article or previous.image_url<>p_previous or previous.caption<>p_old_caption
      or (previous.source_page<>p_page and not second_source) or p_stage='arrival'
      or (previous.stage='play' and not (second_source and previous.goal_count<fixture.home_score+fixture.away_score
        and substr(split_part(p_source,'uu',2),12,8)>to_char(previous.published_at at time zone 'Europe/Lisbon','HH24-MI-SS')))
      or (previous.stage='warmup' and p_stage<>'play')))
    then return query select false; return; end if;
  select * into article from public.editorial_articles a
    where a.id=p_article and a.status='published' and a.matchday_id=p_round
      and a.competition_id=fixture.competition_id and a.season_id=fixture.season_id
      and a.image_caption=p_old_caption and a.label=p_label and a.updated_at=p_version
      and a.image_url=p_previous and a.image_url<>p_photo for update;
  if not found or exists (select 1 from public.editorial_articles a
    where a.matchday_id=p_round and a.status='published' and a.image_url=p_photo)
    or exists (select from public.editorial_image_replacement_promotions r
      where r.article_id=p_article and r.sha256=p_digest)
    or not exists (select 1 from public.editorial_image_decisions d
      where d.decision_key='liga-photo:'||p_match::text||':'||split_part(split_part(p_source,'/',case when second_source then 6 else 8 end),'.',1)
        and d.state='ready' and d.source_url=p_source and d.image->>'publicUrl'=p_photo
        and d.image->>'sha256'=p_digest)
    then return query select false; return; end if;
  perform public.editorial_register_image_replacement_v1(p_article,p_previous,decision,p_source,p_photo);
  perform public.editorial_promote_image_v2(p_article,p_previous,decision,'Jornada.pt | Liga Portugal | '||p_stage);
  update public.editorial_articles set image_caption=p_caption,updated_at=now()
    where id=p_article and image_url=p_photo;
  if not found then raise exception 'liga-photo-reference-conflict'; end if;
  insert into public.liga_match_photos(match_id,article_id,stage,image_url,caption,source_page,goal_count)
    values(p_match,p_article,p_stage,p_photo,p_caption,p_page,coalesce(fixture.home_score+fixture.away_score,0))
    on conflict(match_id) do update set stage=p_stage,image_url=p_photo,caption=p_caption,source_page=p_page,
      goal_count=excluded.goal_count,published_at=now();
  perform public.sync_editorial_article_live_snapshots_v15(p_article,article.slug);
  return query select true;
end;
$$;


create or replace function public.liga_desk_fixtures_v3()
returns table (id uuid, matchday_id uuid, season text, round_no integer,
  home text, away text, kickoff_at timestamptz, status text, home_score integer,
  away_score integer, live_revision bigint, minute integer, live_started_at timestamptz,
  live_base_minute integer, is_clock_running boolean, archive jsonb, stories jsonb, coverage jsonb)
language sql stable security invoker set search_path=''
as $$
  select f.*,jsonb_strip_nulls(jsonb_build_object(
    'source',k.fixture_no,'article',k.article_id,'ready',k.lineups is not null,
    'bodyHash',encode(sha256(convert_to(k.live_body,'UTF8')),'hex'),
    'hadShotBalance',k.live_keys ? 'shots',
    'bodyCursor',k.live_cursor,'bodySource',k.live_source,'bodyFault',k.live_fault,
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

-- Keep a live account ahead of a late official team sheet.
create or replace function public.liga_lineups_v1(p_match uuid,p_round uuid,p_kickoff timestamptz,
  p_version bigint,p_number integer,p_article uuid,p_old_label text,p_edited timestamptz,
  p_copy jsonb,p_players jsonb)
returns table(published boolean)
language plpgsql security invoker set search_path=''
as $$
declare
  m public.matches%rowtype;
  a public.editorial_articles%rowtype;
  k public.liga_match_coverage%rowtype;
  base text;
  first_time boolean;
begin
  select t.* into m from public.matches t join public.competitions c on c.id=t.competition_id
    where t.id=p_match and t.matchday_id=p_round and t.manual_override and t.kickoff_at=p_kickoff
      and t.live_revision=p_version and c.slug='liga-portugal'
      and t.kickoff_at between now()-interval '20 minutes' and now()+interval '90 minutes'
      and (t.status='scheduled' or (t.status='live' and t.is_clock_running)) for update of t;
  if not found or p_number is null or p_number not between 1 and 9 then return; end if;
  select * into k from public.liga_match_coverage where match_id=p_match for update;
  if k.fixture_no is distinct from p_number and k.fixture_no is not null then return; end if;
  if p_copy is null then
    insert into public.liga_match_coverage(match_id,fixture_no) values(p_match,p_number)
      on conflict (match_id) do update set fixture_no=p_number where liga_match_coverage.fixture_no is null;
    return query select false; return;
  end if;
  if (p_copy->>'label' like 'ONZES | %' and length(p_copy->>'title') between 4 and 145
      and length(p_copy->>'subtitle') between 4 and 320 and length(p_copy->>'lineups') between 80 and 2100
      and jsonb_array_length(p_players->'home')=11 and jsonb_array_length(p_players->'away')=11
      and (select count(distinct value) from jsonb_array_elements_text((p_players->'home')||(p_players->'away'))
        where value ~ '^[1-9][0-9]*$')=22) is not true then return; end if;
  if k.lineups=p_copy->>'lineups' or (k.article_id is not null and k.article_id<>p_article)
    or exists (select from public.match_chronicles r where r.match_id=p_match or r.article_id=p_article)
    then return; end if;
  select e.* into a from public.editorial_articles e
    where e.id=p_article and e.matchday_id=p_round and e.season_id=m.season_id
      and e.competition_id=m.competition_id and e.status='published'
      and e.label=p_old_label and e.updated_at=p_edited and nullif(btrim(e.image_url),'') is not null for update;
  if not found then return; end if;
  first_time := k.article_id is null;
  if first_time then
    if m.status<>'scheduled' or not exists(select from public.liga_opening_previews_v1(p_round) v
        where v.id=a.id and (v.press is null or v.press=p_match)) then return; end if;
    base := case when nullif(btrim(a.body),'') is null then '' else
      E'\n\nAntes do jogo\n\n'||a.title||E'\n\n'||a.body end;
  else
    base := coalesce(k.original_body,'');
    if a.body is distinct from coalesce(k.live_body,'')||coalesce(k.live_intro,'')||coalesce(k.lineups,'')||base
      or (m.status='scheduled' and (a.label<>p_copy->>'label'
         or (a.title,a.subtitle) is distinct from (k.lineup_title,k.lineup_subtitle)))
      or (m.status='live' and (k.lineups is not null or a.label not like 'DIRETO | %')) then return; end if;
  end if;
  update public.editorial_articles set
    label=case when m.status='scheduled' then p_copy->>'label' else a.label end,
    title=case when m.status='scheduled' then p_copy->>'title' else a.title end,
    subtitle=case when m.status='scheduled' then p_copy->>'subtitle' else a.subtitle end,
    image_caption=case when first_time and coalesce(a.image_caption,'') !~* '\marquivo\M'
      then 'Fotografia de arquivo. '||coalesce(a.image_caption,'') else a.image_caption end,
    body=coalesce(k.live_body,'')||coalesce(k.live_intro,'')||(p_copy->>'lineups')||base,updated_at=now() where id=a.id;
  insert into public.liga_match_coverage(match_id,fixture_no,article_id,lineups,original_body,nominated_at,
    lineup_title,lineup_subtitle,published_lineups_at)
    values(p_match,p_number,a.id,p_copy->>'lineups',base,now(),p_copy->>'title',p_copy->>'subtitle',now())
  on conflict (match_id) do update set fixture_no=p_number,article_id=a.id,lineups=excluded.lineups,
    original_body=base,nominated_at=coalesce(liga_match_coverage.nominated_at,now()),
    lineup_title=excluded.lineup_title,lineup_subtitle=excluded.lineup_subtitle,
    published_lineups_at=now();
  perform public.sync_editorial_article_live_snapshots_v15(a.id,a.slug);
  return query select true;
end;
$$;

create or replace function public.liga_score_copy_v1(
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
  retract boolean;
  prefix text;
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
    -- A confirmed decrease must immediately remove any automatic report of
    -- the disallowed goal, even if the commentary feed is unavailable.
    retract := desired.home_score<previous.home_score or desired.away_score<previous.away_score;
    if retract then
      select k.live_body into prefix from public.liga_match_coverage k
        where k.match_id=p_match and k.article_id=p_article for update;
    end if;
    update public.editorial_articles a set label=p_label,title=p_title,subtitle=p_subtitle,updated_at=now(),
        body=case when prefix is not null and starts_with(a.body,prefix)
          then substr(a.body,length(prefix)+1) else a.body end
      where a.id=p_article and a.status='published' and a.matchday_id=p_round
        and a.label=p_old_label and a.updated_at=p_edited
      returning a.updated_at into written;
    if written is not null and desired.status<>'finished' then
      update public.liga_match_coverage set live_title=p_title,live_subtitle=p_subtitle,live_heading_at=now(),
        live_body=case when retract then null else live_body end,
        live_cursor=case when retract then null else live_cursor end,
        live_keys=case when retract then null else live_keys end,
        live_fault=case when retract then null else live_fault end,
        live_body_at=case when retract then now() else live_body_at end
        where match_id=p_match and article_id=p_article;
    end if;
  end if;
  return query select new_revision,written;
end;
$$;

create or replace function public.liga_event_v1(
  p_match uuid, p_round uuid, p_kickoff timestamptz, p_version bigint, p_status text,
  p_change jsonb, p_article uuid, p_old_label text, p_edited timestamptz,
  p_label text, p_title text, p_subtitle text, p_preview boolean, p_report text)
returns table(live_revision integer,edited timestamptz,linked boolean)
language plpgsql security invoker set search_path=''
as $$
declare
  m public.matches%rowtype;
  a public.editorial_articles%rowtype;
  next_revision integer;
  written timestamptz;
  linked_now boolean := false;
  base text;
  prefix text;
  finishing boolean := (p_change->>'status')='finished';
begin
  select t.* into m from public.matches t join public.competitions c on c.id=t.competition_id
    where t.id=p_match and t.matchday_id=p_round and t.manual_override and t.kickoff_at=p_kickoff
      and t.status=p_status and t.live_revision=p_version and c.slug='liga-portugal'
      and t.kickoff_at between now()-interval '5 hours' and now() for update of t;
  if not found then return; end if;
  if p_status='finished' and (not finishing or p_preview or m.home_score is distinct from (p_change->>'home_score')::int
      or m.away_score is distinct from (p_change->>'away_score')::int or not exists(
        select from public.liga_match_coverage k where k.match_id=p_match and k.article_id=p_article
        and k.published_report_at is null)) then return; end if;
  if not finishing and not p_preview then return; end if;
  if finishing and (length(p_report) between 40 and 6000 and length(p_title) between 4 and 145
    and length(p_subtitle) between 4 and 320 and length(p_label) between 5 and 140
    and strpos(p_label,' '||(p_change->>'home_score')||'-'||(p_change->>'away_score')||' ')>0) is not true
    then return; end if;
  select e.* into a from public.editorial_articles e
    where e.id=p_article and e.matchday_id=p_round and e.season_id=m.season_id
      and e.competition_id=m.competition_id and e.status='published' and e.updated_at=p_edited
      and e.label=p_old_label and nullif(btrim(e.image_url),'') is not null
      and not exists(select from public.match_chronicles r where r.match_id=p_match or r.article_id=e.id)
      and not exists(select from public.liga_match_coverage k where k.match_id=p_match
        and (k.published_report_at is not null or (k.article_id is not null and k.article_id<>e.id)))
    for update;
  if not found then return; end if;
  if p_preview then
    if not exists (select from public.liga_opening_previews_v1(p_round) v
      where v.id=a.id and (v.press is null or v.press=p_match))
      or (not finishing and (p_label like 'DIRETO | %' and length(p_title) between 4 and 145
        and length(p_subtitle) between 4 and 320) is not true) then return; end if;
    base := case when nullif(btrim(a.body),'') is null then '' else
      E'\n\nAntes do jogo\n\n'||a.title||E'\n\n'||a.body end;
  else
    if a.label !~* '(^|[|]) *(onzes( oficiais)?|(em )?direto|ao vivo) *([|]|$)' then return; end if;
    base := coalesce(a.body,'');
  end if;
  if p_status='finished' then
    next_revision := m.live_revision;
  else
    select s.live_revision,s.edited into next_revision,written
      from public.liga_score_copy_v1(p_match,p_round,p_kickoff,p_version,p_status,
        p_change,p_article,p_old_label,p_edited,p_label,p_title,p_subtitle) s;
    if not found then return; end if;
  end if;
  if finishing then
    -- The provisional report replaces the automated timeline only. Keep
    -- any manually edited passages, the line-ups and the original preview.
    select k.live_body into prefix from public.liga_match_coverage k
      where k.match_id=p_match and k.article_id=p_article;
    if prefix is not null and starts_with(base,prefix) then
      base := substr(base,length(prefix)+1);
    end if;
    insert into public.match_chronicles(match_id,article_id) values(p_match,a.id);
    linked_now := true;
    base := p_report||case when nullif(btrim(base),'') is not null then E'\n\n'||ltrim(base,E'\n ') else '' end;
  end if;
  update public.editorial_articles e set label=p_label,title=p_title,subtitle=p_subtitle,body=base,
    image_caption=case when p_preview and coalesce(a.image_caption,'') !~* '\marquivo\M'
      then 'Fotografia de arquivo. '||coalesce(a.image_caption,'') else a.image_caption end,
    updated_at=now() where e.id=a.id returning e.updated_at into written;
  insert into public.liga_match_coverage(match_id,article_id,original_body,nominated_at,published_report_at)
    values(p_match,a.id,case when p_preview and not finishing then base end,now(),case when finishing then now() end)
    on conflict(match_id) do update set article_id=a.id,
      original_body=coalesce(liga_match_coverage.original_body,excluded.original_body),
      nominated_at=coalesce(liga_match_coverage.nominated_at,now()),
      published_report_at=excluded.published_report_at;
  if not finishing then
    update public.liga_match_coverage set live_title=p_title, live_subtitle=p_subtitle where match_id=p_match;
  end if;
  perform public.sync_editorial_article_live_snapshots_v15(a.id,a.slug);
  return query select next_revision,written,linked_now;
end;
$$;

create function public.liga_write_body_v1(
  p_match uuid, p_round uuid, p_kickoff timestamptz, p_version bigint, p_status text,
  p_home integer, p_away integer, p_article uuid, p_label text, p_edited timestamptz,
  p_source text, p_cursor integer, p_keys jsonb, p_text text,
  p_title text, p_subtitle text, p_fault jsonb)
returns table(edited timestamptz,heading boolean)
language plpgsql security invoker set search_path=''
as $$
declare
  m public.matches%rowtype;
  k public.liga_match_coverage%rowtype;
  a public.editorial_articles%rowtype;
  base text;
  prefix text;
  stamp timestamptz;
  promote boolean;
begin
  if (p_status in ('live','halftime') and p_source ~ '^[0-9]{4,14}$'
      and p_label like 'DIRETO | %' and p_cursor between 10100 and 29000
      and jsonb_typeof(p_keys)='array' and jsonb_array_length(p_keys) between 1 and 16
      and not exists(select from jsonb_array_elements_text(p_keys) x
        where x is null or x !~ '^([0-9]{1,15}|shots)$')
      and length(p_text) between 12 and 4800 and p_text !~ '[<>]'
      and ((p_title is null and p_subtitle is null) or
        (length(p_title) between 5 and 145 and length(p_subtitle) between 4 and 320
          and (p_title||p_subtitle) !~ '[<>]'))
      and (p_fault is null or (jsonb_typeof(p_fault)='object' and length(p_fault::text)<400
        and p_keys ? (p_fault->>'id') and length(p_fault->>'name') between 2 and 65))
    ) is not true then return; end if;
  select t.* into m from public.matches t join public.competitions c on c.id=t.competition_id
    where t.id=p_match and t.matchday_id=p_round and t.manual_override and c.slug='liga-portugal'
      and t.kickoff_at=p_kickoff and t.kickoff_at between now()-interval '5 hours' and now()
      and t.status=p_status and t.live_revision=p_version and t.home_score=p_home and t.away_score=p_away
      and (t.status<>'live' or t.is_clock_running) for update of t;
  if not found then return; end if;
  select * into k from public.liga_match_coverage where match_id=m.id and article_id=p_article
    and published_report_at is null for update;
  if not found or p_cursor<coalesce(k.live_cursor,0) or (k.live_source is not null and k.live_source<>p_source)
    or exists(select from public.match_chronicles x where x.match_id=m.id or x.article_id=p_article)
    then return; end if;
  base := coalesce(k.live_intro,'')||coalesce(k.lineups,'')||coalesce(k.original_body,'');
  prefix := p_text||E'\n\n';
  if prefix=k.live_body then return; end if;
  select * into a from public.editorial_articles where id=p_article and status='published'
    and matchday_id=p_round and competition_id=m.competition_id and season_id=m.season_id
    and label=p_label and updated_at=p_edited and body=coalesce(k.live_body,'')||base for update;
  if not found then return; end if;
  promote := coalesce(p_title is not null and p_subtitle is not null
    and a.title=k.live_title and a.subtitle=k.live_subtitle
    and (a.title,a.subtitle) is distinct from (p_title,p_subtitle),false);
  update public.editorial_articles set body=prefix||base,updated_at=now(),
    title=case when promote then p_title else title end,
    subtitle=case when promote then p_subtitle else subtitle end
    where id=p_article returning updated_at into stamp;
  update public.liga_match_coverage set live_body=prefix,live_body_at=stamp,live_source=p_source,
    live_cursor=p_cursor,live_keys=p_keys,live_fault=p_fault,
    live_title=case when promote then p_title else live_title end,
    live_subtitle=case when promote then p_subtitle else live_subtitle end,
    live_heading_at=case when promote then stamp else live_heading_at end
    where match_id=m.id;
  if promote then perform public.sync_editorial_article_live_snapshots_v15(p_article,a.slug); end if;
  return query select stamp,promote;
end;
$$;
revoke all on function public.liga_write_body_v1(uuid,uuid,timestamptz,bigint,text,integer,integer,uuid,text,timestamptz,text,integer,jsonb,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.liga_write_body_v1(uuid,uuid,timestamptz,bigint,text,integer,integer,uuid,text,timestamptz,text,integer,jsonb,text,text,text,jsonb) to service_role;

-- Share the published heading with readers already on the opening page.
-- The body, private evidence and drafts never travel over this feed.
create function public.liga_reader_links_v3(p_ids uuid[])
returns table(match_id uuid,title text,video_url text,type text,status text,is_embeddable boolean,
  chronicle text,lineups_at timestamptz,report_at timestamptz,photo_at timestamptz,photo_stage text,
  body_at timestamptz,heading_at timestamptz,live_copy jsonb)
language sql stable security invoker set search_path=''
as $$
  select r.*,case when a.id is not null then k.live_body_at end,
    case when a.id is not null then k.live_heading_at end,
    case when a.id is not null and m.status in ('live','halftime') and k.live_heading_at is not null
      then jsonb_build_object('label',a.label,'title',a.title,'subtitle',a.subtitle,'status',m.status,
        'home_score',m.home_score,'away_score',m.away_score,'live_revision',m.live_revision) end
  from public.liga_reader_links_v2(p_ids) r
  join public.matches m on m.id=r.match_id
  left join public.liga_match_coverage k on k.match_id=r.match_id and k.published_report_at is null
  left join public.editorial_articles a on a.id=k.article_id and a.matchday_id=m.matchday_id
    and a.status='published' and a.label like 'DIRETO | %'
$$;
revoke all on function public.liga_reader_links_v3(uuid[]) from public,anon,authenticated;
grant execute on function public.liga_reader_links_v3(uuid[]) to service_role;
-- Only wake the second pass for kick-off or an active clock. Preserve the
-- existing minute for line-ups, half-time and video-only work.
select cron.schedule('jornada-liga-diretos-resumos-v1','30 seconds',$job$
  with generated as materialized (
    select encode(extensions.gen_random_bytes(32),'hex') as token
    where case when extract(second from statement_timestamp())<30 then
      exists (select 1 from jornada_private.liga_due_matches_v1())
    else exists (select 1 from public.matches m join public.competitions c on c.id=m.competition_id
      where c.slug='liga-portugal' and m.status in ('live','scheduled') and m.manual_override
        and (m.status='scheduled' or m.is_clock_running) and m.matchday_id is not null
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
notify pgrst,'reload schema';
commit;
