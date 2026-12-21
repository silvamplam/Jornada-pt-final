begin;

-- Keep the existing RPC, grants and editorial locks. Only an untouched live
-- photo is eligible for a later acquisition, irrespective of the score.
create or replace function public.liga_photo_targets_v1(p_match uuid,p_round uuid)
returns jsonb language sql stable security invoker set search_path=''
as $$
  select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'id',a.id,'label',a.label,'version',a.updated_at,'image',a.image_url,'caption',a.image_caption,
    'after',case when p.stage='play' then p.published_at end,
    'stage',p.stage,'page',p.source_page,'seen',(select jsonb_agg(split_part(d.decision_key,':',3))
      from public.editorial_image_decisions d where d.decision_key like 'liga-photo:'||p_match::text||':%'
        -- A legacy attempt lacked support for agency time and copyright.
        -- Its immutable decision is kept. The new parser has one attempt.
        and not (d.state='failed' and coalesce(d.failure_code,'')='photo-needs-review'
          and split_part(d.decision_key,':',4)='' and d.source_url like 'https://sportal365images.com/%')))))
  from public.editorial_articles a
  join public.matches m on m.id=p_match and m.matchday_id=p_round
  left join public.liga_match_coverage k on k.match_id=p_match
  left join public.liga_match_photos p on p.match_id=p_match
  where a.matchday_id=p_round and a.status='published' and nullif(btrim(a.image_url),'') is not null
    and (k.article_id is null or k.article_id=a.id)
    and a.label ~* '(^|[|])[[:space:]]*(direto|em direto|ao vivo|onzes|onzes oficiais)[[:space:]]*([|]|$)'
    and ((p.match_id is null and a.image_caption ~* '\marquivo\M')
      or (p.article_id=a.id and (p.stage in ('arrival','warmup') or (p.stage='play'
          and m.status in ('live','halftime') and p.published_at<now()))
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
      or (previous.source_page<>p_page and not second_source
        and not (previous.stage='play' and previous.source_page like 'https://www.record.pt/jogos-em-direto/%'))
      or p_stage='arrival'
      or (previous.stage='play' and (p_stage<>'play' or fixture.status not in ('live','halftime')
        or (second_source and substr(split_part(p_source,'uu',2),12,8)
          <=to_char(previous.published_at at time zone 'Europe/Lisbon','HH24-MI-SS'))))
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
      where d.decision_key='liga-photo:'||p_match::text||':'||
          split_part(split_part(p_source,'/',case when second_source then 6 else 8 end),'.',1)
          ||case when not second_source and right(d.decision_key,6)=':iptc2' then ':iptc2' else '' end
        and (previous.stage is distinct from 'play' or (d.created_at>previous.published_at
          and (second_source or right(d.decision_key,6)=':iptc2')))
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

commit;
