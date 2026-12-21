begin;

-- Keep the editorial caption human-readable. Only our own last promotion,
-- still intact on the same article, can advance past the archive stage.
create table public.liga_match_photos (
  match_id uuid primary key references public.matches(id) on delete cascade,
  article_id uuid unique not null references public.editorial_articles(id) on delete cascade,
  stage text not null check (stage in ('arrival','warmup','play')),
  image_url text not null references public.editorial_image_assets(public_url),
  caption text not null,
  source_page text not null,
  published_at timestamptz not null default now()
);
create index liga_match_photos_image_idx on public.liga_match_photos(image_url);
alter table public.liga_match_photos enable row level security;
revoke all on public.liga_match_photos from public,anon,authenticated;
grant select,insert,update on public.liga_match_photos to service_role;

-- The existing one-minute job can now wake just for a missing arrival/warm-up.
-- The runner still checks changes to confirmed line-ups at the old cadence.
create or replace function jornada_private.liga_due_matches_v1()
returns table (match_id uuid)
language sql stable set search_path = ''
as $$
  select m.id from public.matches m
  join public.competitions c on c.id=m.competition_id and c.slug='liga-portugal'
  left join public.liga_match_coverage k on k.match_id=m.id
  where m.matchday_id is not null
    and m.kickoff_at between now() - interval '14 days' and now()+interval '90 minutes'
    and m.status in ('scheduled','live','halftime','finished')
    and (
      (m.status='scheduled' and m.manual_override and m.kickoff_at>now()
        and (k.lineups is null or extract(minute from now())::int % 5=0
             or m.kickoff_at<=now()+interval '3 minutes'
             or (k.published_lineups_at is not null and exists (
               select from public.editorial_articles e
               left join public.liga_match_photos p on p.match_id=m.id
               where e.id=k.article_id and e.status='published' and e.label like 'ONZES | %'
                 and ((p.match_id is null and e.image_caption ~* '\marquivo\M')
                   or (p.stage='arrival' and p.article_id=e.id and p.image_url=e.image_url
                     and p.caption=e.image_caption))))))
      or
      (m.status in ('scheduled','live','halftime') and m.manual_override
        and m.kickoff_at<=now() and m.kickoff_at > now() - interval '5 hours'
        and (m.status <> 'live' or m.is_clock_running is true))
      or
      (m.status='finished' and m.kickoff_at<=now() and m.home_score is not null and m.away_score is not null
        and (
          (m.manual_override and m.kickoff_at>now()-interval '5 hours'
            and k.article_id is not null and k.published_report_at is null
            and not exists (select from public.match_chronicles r where r.match_id=m.id)
            and exists (select from public.editorial_articles a where a.id=k.article_id
              and a.status='published' and a.label ~* '^(onzes|direto) *[|]'))
          or (not exists (select 1 from public.matchday_roundup_items r
                          where r.matchday_id=m.matchday_id and r.match_id=m.id)
            and (m.kickoff_at > now() - interval '5 hours'
              or (m.kickoff_at > now() - interval '1 day' and extract(minute from now())::int % 5=0)
              or extract(minute from now())::int=0))
        ))
    )
$$;

-- Include reviewed media IDs in the existing batch, so unchanged sources
-- need neither another download nor another claim on the next minute.
create function public.liga_photo_targets_v1(p_match uuid,p_round uuid)
returns jsonb language sql stable security invoker set search_path=''
as $$
  select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'id',a.id,'label',a.label,'version',a.updated_at,'image',a.image_url,'caption',a.image_caption,
    'stage',p.stage,'page',p.source_page,'seen',(select jsonb_agg(split_part(d.decision_key,':',3))
      from public.editorial_image_decisions d where d.decision_key like 'liga-photo:'||p_match::text||':%'))))
  from public.editorial_articles a
  left join public.liga_match_coverage k on k.match_id=p_match
  left join public.liga_match_photos p on p.match_id=p_match
  where a.matchday_id=p_round and a.status='published' and nullif(btrim(a.image_url),'') is not null
    and (k.article_id is null or k.article_id=a.id)
    and a.label ~* '(^|[|])[[:space:]]*(direto|em direto|ao vivo|onzes|onzes oficiais)[[:space:]]*([|]|$)'
    and ((p.match_id is null and a.image_caption ~* '\marquivo\M')
      or (p.article_id=a.id and p.stage in ('arrival','warmup') and p.image_url=a.image_url and p.caption=a.image_caption))
$$;
revoke all on function public.liga_photo_targets_v1(uuid,uuid) from public,anon,authenticated;
grant execute on function public.liga_photo_targets_v1(uuid,uuid) to service_role;

create or replace function public.liga_desk_fixtures_v1()
returns table (id uuid, matchday_id uuid, season text, round_no integer,
  home text, away text, kickoff_at timestamptz, status text, home_score integer,
  away_score integer, live_revision bigint, minute integer, live_started_at timestamptz,
  live_base_minute integer, is_clock_running boolean, archive jsonb)
language sql stable security invoker set search_path = ''
as $$
  select f.*,case when f.kickoff_at>now()-interval '5 hours'
    and (f.status<>'scheduled' or exists (select from public.liga_match_coverage k
      where k.match_id=f.id and k.published_lineups_at is not null))
    then public.liga_photo_targets_v1(f.id,f.matchday_id) end
  from public.liga_pending_fixtures_v1() f
$$;

-- Return the committed article version in the same round trip as the XIs.
-- Leave v1 available for the previous release throughout deployment.
create function public.liga_lineups_v2(p_match uuid,p_round uuid,p_kickoff timestamptz,
  p_version bigint,p_number integer,p_article uuid,p_old_label text,p_edited timestamptz,
  p_copy jsonb,p_players jsonb)
returns table(published boolean,archive jsonb)
language plpgsql security invoker set search_path=''
as $$
declare saved boolean;
begin
  select r.published into saved from public.liga_lineups_v1(p_match,p_round,p_kickoff,
    p_version,p_number,p_article,p_old_label,p_edited,p_copy,p_players) r;
  return query select coalesce(saved,false),case when saved then public.liga_photo_targets_v1(p_match,p_round) end;
end;
$$;
revoke all on function public.liga_lineups_v2(uuid,uuid,timestamptz,bigint,integer,uuid,text,timestamptz,jsonb,jsonb)
  from public,anon,authenticated;
grant execute on function public.liga_lineups_v2(uuid,uuid,timestamptz,bigint,integer,uuid,text,timestamptz,jsonb,jsonb)
  to service_role;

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
begin
  if (p_stage in ('arrival','warmup','play')
    and p_source ~ '^https://sportal365images\.com/process/smp-images-production/abola\.pt/[0-9]{8}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpe?g|webp)$'
    and split_part(p_source,'/',7)=to_char(p_kickoff at time zone 'Europe/Lisbon','DDMMYYYY')
    and p_page ~ '^https://www\.abola\.pt/futebol/jogo/[a-z0-9-]+-[0-9]+/liveblog$'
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
      or previous.source_page<>p_page or previous.stage='play' or p_stage='arrival'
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
      where d.decision_key='liga-photo:'||p_match::text||':'||split_part(split_part(p_source,'/',8),'.',1)
        and d.state='ready' and d.source_url=p_source and d.image->>'publicUrl'=p_photo
        and d.image->>'sha256'=p_digest)
    then return query select false; return; end if;
  perform public.editorial_register_image_replacement_v1(p_article,p_previous,decision,p_source,p_photo);
  perform public.editorial_promote_image_v2(p_article,p_previous,decision,'Jornada.pt | Liga Portugal | '||p_stage);
  update public.editorial_articles set image_caption=p_caption,updated_at=now()
    where id=p_article and image_url=p_photo;
  if not found then raise exception 'liga-photo-reference-conflict'; end if;
  insert into public.liga_match_photos(match_id,article_id,stage,image_url,caption,source_page)
    values(p_match,p_article,p_stage,p_photo,p_caption,p_page)
    on conflict(match_id) do update set stage=p_stage,image_url=p_photo,caption=p_caption,published_at=now();
  perform public.sync_editorial_article_live_snapshots_v15(p_article,article.slug);
  return query select true;
end;
$$;
revoke all on function public.liga_publish_photo_v2(uuid,uuid,uuid,text,timestamptz,text,text,text,text,text,text,timestamptz,text,text)
  from public,anon,authenticated;
grant execute on function public.liga_publish_photo_v2(uuid,uuid,uuid,text,timestamptz,text,text,text,text,text,text,timestamptz,text,text)
  to service_role;

-- Share the existing, cached publication feed. Never send image URLs or
-- captions with the three-second scoreboard.
create function public.liga_reader_links_v2(p_ids uuid[])
returns table(match_id uuid,title text,video_url text,type text,status text,is_embeddable boolean,
  chronicle text,lineups_at timestamptz,report_at timestamptz,photo_at timestamptz,photo_stage text)
language sql stable security invoker set search_path=''
as $$
  select r.*,p.published_at,p.stage from public.liga_reader_links_v1(p_ids) r
  left join public.liga_match_photos p on p.match_id=r.match_id
    and exists(select from public.editorial_articles a where a.id=p.article_id
      and a.status='published' and a.image_url=p.image_url and a.image_caption=p.caption)
$$;
revoke all on function public.liga_reader_links_v2(uuid[]) from public,anon,authenticated;
grant execute on function public.liga_reader_links_v2(uuid[]) to service_role;
notify pgrst,'reload schema';
commit;
