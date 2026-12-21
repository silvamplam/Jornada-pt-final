begin;

-- Keep the publication timestamp for the reader. Include the capture time
-- only from the immutable decision for this exact match and current file.
create or replace function public.liga_photo_targets_v1(p_match uuid,p_round uuid)
returns jsonb language sql stable security invoker set search_path=''
as $$
  select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'id',a.id,'label',a.label,'version',a.updated_at,'image',a.image_url,'caption',a.image_caption,
    'after',case when p.stage='play' then p.published_at end,
    'capturedAt',case when p.stage='play' then (
      select max(d.image->>'capturedAt') from public.editorial_image_decisions d
        where d.decision_key like 'liga-photo:'||p_match::text||':%' and d.state='ready'
          and d.image->>'publicUrl'=p.image_url
          and d.image->>'capturedAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.]000Z$'
    ) end,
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

commit;
