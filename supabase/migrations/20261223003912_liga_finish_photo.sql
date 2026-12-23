begin;

-- Reuse the pending batch. After full time, retry only on a few existing
-- passes while the summary is still missing, and only while nobody has
-- edited the provisional report or replaced the last automated image.
create or replace function public.liga_desk_fixtures_v1()
returns table (id uuid, matchday_id uuid, season text, round_no integer,
  home text, away text, kickoff_at timestamptz, status text, home_score integer,
  away_score integer, live_revision bigint, minute integer, live_started_at timestamptz,
  live_base_minute integer, is_clock_running boolean, archive jsonb)
language sql stable security invoker set search_path = ''
as $$
  select f.*,case
    when f.status='finished' and f.home_score+f.away_score>0 and f.kickoff_at>now()-interval '5 hours'
      then (select jsonb_build_array(jsonb_build_object(
        'id',a.id,'label',a.label,'version',a.updated_at,'image',a.image_url,
        'caption',a.image_caption,'closeTitle',a.title,
        'seen',(select jsonb_agg(split_part(d.decision_key,':',3))
          from public.editorial_image_decisions d where d.decision_key like 'liga-finish:'||f.id::text||':%')))
        from public.liga_match_coverage k
        join public.match_chronicles r on r.match_id=k.match_id and r.article_id=k.article_id
        join public.editorial_articles a on a.id=k.article_id and a.matchday_id=f.matchday_id
        left join public.liga_match_photos p on p.match_id=k.match_id
        where k.match_id=f.id and k.published_report_at=a.updated_at and a.status='published'
          and floor(extract(epoch from (now()-k.published_report_at))/60) in (1,3,6,10,15,20,30,45,55)
          and strpos(a.body,'Crónica provisória em atualização.')>0
          and ((p.match_id is null and a.image_caption ~* '\marquivo\M')
            or (p.article_id=a.id and p.image_url=a.image_url and p.caption=a.image_caption))
          and not exists(select from public.matchday_reference_compositions c
            where c.matchday_id=f.matchday_id and c.is_current and c.status='published'))
    when f.status<>'finished' and f.kickoff_at>now()-interval '5 hours'
      and (f.status<>'scheduled' or exists (select from public.liga_match_coverage k
        where k.match_id=f.id and k.published_lineups_at is not null))
      then public.liga_photo_targets_v1(f.id,f.matchday_id) end
  from public.liga_pending_fixtures_v1() f
$$;

create function public.liga_finish_photo_v1(
  p_match uuid, p_round uuid, p_article uuid, p_kickoff timestamptz, p_version timestamptz,
  p_label text, p_title text, p_previous text, p_old_caption text,
  p_photo text, p_source text, p_caption text, p_digest text, p_page text)
returns table (published boolean)
language plpgsql security invoker set search_path=''
as $$
declare
  decision text := 'replacement:' || p_article::text || ':liga:' || p_digest;
  article public.editorial_articles%rowtype;
  fixture public.matches%rowtype;
  previous public.liga_match_photos%rowtype;
begin
  if (p_source ~ '^https://sportal365images\.com/process/smp-images-production/abola\.pt/[0-9]{8}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpe?g|webp)$'
    and split_part(p_source,'/',7)=to_char(p_kickoff at time zone 'Europe/Lisbon','DDMMYYYY')
    and p_page ~ '^https://www\.abola\.pt/galeria/[a-z0-9-]+-[0-9]{19}$'
    and left(right(p_page,19),8)=to_char(p_kickoff at time zone 'Europe/Lisbon','YYYYMMDD')
    and p_digest ~ '^[0-9a-f]{64}$' and length(p_caption) between 20 and 350
    and p_caption not like '%<%' and p_photo<>p_previous
    and p_version between now()-interval '1 hour' and now()) is not true
    then return query select false; return; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_round::text,0));
  select m.* into fixture from public.matches m join public.competitions c on m.competition_id=c.id
    where c.slug='liga-portugal' and m.id=p_match and m.matchday_id=p_round and m.manual_override
      and m.kickoff_at=p_kickoff and m.kickoff_at between now()-interval '5 hours' and now()
      and m.status='finished' and m.home_score+m.away_score>0
      and strpos(p_label,' '||m.home_score||'-'||m.away_score||' ')>0 for share of m;
  if not found or exists(select from public.matchday_reference_compositions c
      where c.matchday_id=p_round and c.is_current and c.status='published')
    then return query select false; return; end if;
  perform 1 from public.liga_match_coverage k join public.match_chronicles r
    on r.match_id=k.match_id and r.article_id=k.article_id
    where k.match_id=p_match and k.article_id=p_article and k.published_report_at=p_version for share of k,r;
  if not found then return query select false; return; end if;
  select * into previous from public.liga_match_photos where match_id=p_match for update;
  if ((previous.match_id is null and p_old_caption ~* '\marquivo\M')
    or (previous.article_id=p_article and previous.image_url=p_previous and previous.caption=p_old_caption)) is not true
    then return query select false; return; end if;
  select * into article from public.editorial_articles a
    where a.id=p_article and a.status='published' and a.matchday_id=p_round
      and a.competition_id=fixture.competition_id and a.season_id=fixture.season_id
      and a.updated_at=p_version and a.title=p_title and a.label=p_label
      and a.image_url=p_previous and a.image_caption=p_old_caption
      and strpos(a.body,'Crónica provisória em atualização.')>0 for update;
  if not found or exists (select from public.editorial_articles a
      where a.matchday_id=p_round and a.status='published' and a.image_url=p_photo)
    or exists (select from public.editorial_image_replacement_promotions r
      where r.article_id=p_article and r.sha256=p_digest)
    or not exists (select from public.editorial_image_decisions d
      where d.decision_key='liga-finish:'||p_match::text||':'||split_part(split_part(p_source,'/',8),'.',1)
        and d.created_at>=p_version and d.state='ready' and d.source_url=p_source
        and d.image->>'publicUrl'=p_photo and d.image->>'sha256'=p_digest)
    then return query select false; return; end if;
  perform public.editorial_register_image_replacement_v1(p_article,p_previous,decision,p_source,p_photo);
  perform public.editorial_promote_image_v2(p_article,p_previous,decision,'Jornada.pt | Liga Portugal | Fim do jogo');
  update public.editorial_articles set image_caption=p_caption,updated_at=now()
    where id=p_article and image_url=p_photo;
  if not found then raise exception 'liga-finish-photo-reference-conflict'; end if;
  insert into public.liga_match_photos(match_id,article_id,stage,image_url,caption,source_page,goal_count)
    values(p_match,p_article,'play',p_photo,p_caption,p_page,fixture.home_score+fixture.away_score)
    on conflict(match_id) do update set stage='play',image_url=p_photo,caption=p_caption,
      source_page=p_page,goal_count=excluded.goal_count,published_at=now();
  perform public.sync_editorial_article_live_snapshots_v15(p_article,article.slug);
  return query select true;
end;
$$;
revoke all on function public.liga_finish_photo_v1(uuid,uuid,uuid,timestamptz,timestamptz,text,text,text,text,text,text,text,text,text)
  from public,anon,authenticated;
grant execute on function public.liga_finish_photo_v1(uuid,uuid,uuid,timestamptz,timestamptz,text,text,text,text,text,text,text,text,text)
  to service_role;

commit;
