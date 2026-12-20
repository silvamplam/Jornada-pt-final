begin;

-- Keep the old RPC callable throughout a rolling deployment. Return only the
-- active desk labels that still carry an explicitly marked archive image.
create or replace function public.liga_desk_fixtures_v1()
returns table (id uuid, matchday_id uuid, season text, round_no integer,
  home text, away text, kickoff_at timestamptz, status text, home_score integer,
  away_score integer, live_revision bigint, minute integer, live_started_at timestamptz,
  live_base_minute integer, is_clock_running boolean, archive jsonb)
language sql stable security invoker set search_path = ''
as $$
  select f.*, case when f.kickoff_at > now() - interval '5 hours' then (
    select jsonb_agg(jsonb_build_object('id',a.id,'label',a.label,'image',a.image_url,
      'caption',a.image_caption,'version',a.updated_at))
      from public.editorial_articles a
      where a.matchday_id=f.matchday_id and a.status='published' and a.image_url is not null
        and a.image_caption ~* '\marquivo\M'
        and a.label ~* '(^|\|)[[:space:]]*(direto|em direto|ao vivo|onzes|onzes oficiais)[[:space:]]*(\||$)'
  ) end from public.liga_pending_fixtures_v1() f
$$;
revoke all on function public.liga_desk_fixtures_v1() from public,anon,authenticated;
grant execute on function public.liga_desk_fixtures_v1() to service_role;

-- The existing replacement routines require the original plus all four public
-- previews. Keep their audit and the new caption in the very same transaction.
create or replace function public.liga_publish_photo_v1(
  p_match uuid, p_round uuid, p_article uuid, p_label text, p_version timestamptz,
  p_previous text, p_old_caption text, p_photo text, p_source text, p_caption text,
  p_digest text, p_kickoff timestamptz)
returns table (published boolean)
language plpgsql security invoker set search_path = ''
as $$
declare
  decision text := 'replacement:' || p_article::text || ':liga:' || p_digest;
  article public.editorial_articles%rowtype;
begin
  if p_source is null or p_source !~ '^https://sportal365images\.com/process/smp-images-production/abola\.pt/[0-9]{8}/[a-f0-9-]{36}\.jpe?g$'
    or p_digest is null or p_digest !~ '^[0-9a-f]{64}$'
    or p_caption is null or length(p_caption) not between 20 and 350
    or p_old_caption is null or p_old_caption !~* '\marquivo\M'
    or p_label is null or p_label !~* '(^|\|)[[:space:]]*(direto|em direto|ao vivo|onzes|onzes oficiais)[[:space:]]*(\||$)' then
    return query select false; return;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_round::text,0));
  perform 1 from public.matches m join public.competitions c on m.competition_id=c.id
    where c.slug='liga-portugal' and m.id=p_match and m.matchday_id=p_round and m.manual_override
      and m.kickoff_at=p_kickoff and m.kickoff_at between now()-interval '5 hours' and now()
      and m.status in ('live','halftime','finished') for share of m;
  if not found then return query select false; return; end if;
  select * into article from public.editorial_articles a
    where a.id=p_article and a.status='published' and a.matchday_id=p_round
      and a.image_caption=p_old_caption and a.label=p_label and a.updated_at=p_version
      and a.image_url=p_previous and a.image_url<>p_photo for update;
  if not found or exists (select 1 from public.editorial_articles a
    where a.matchday_id=p_round and a.status='published' and a.image_url=p_photo)
    or not exists (select 1 from public.editorial_image_decisions d
      where d.decision_key='liga-photo:'||p_match::text||':'||split_part(split_part(p_source,'/',8),'.',1)
        and d.state='ready' and d.source_url=p_source and d.image->>'publicUrl'=p_photo
        and d.image->>'sha256'=p_digest)
    then return query select false; return; end if;
  perform public.editorial_register_image_replacement_v1(p_article,p_previous,decision,p_source,p_photo);
  perform public.editorial_promote_image_v2(p_article,p_previous,decision,'Jornada.pt | Liga Portugal | direto confirmado');
  update public.editorial_articles set image_caption=p_caption,updated_at=now()
    where id=p_article and image_url=p_photo;
  if not found then raise exception 'liga-photo-reference-conflict'; end if;
  return query select true;
end;
$$;
revoke all on function public.liga_publish_photo_v1(uuid,uuid,uuid,text,timestamptz,text,text,text,text,text,text,timestamptz)
  from public,anon,authenticated;
grant execute on function public.liga_publish_photo_v1(uuid,uuid,uuid,text,timestamptz,text,text,text,text,text,text,timestamptz)
  to service_role;
commit;
