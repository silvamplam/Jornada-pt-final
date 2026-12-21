begin;
-- Keep the existing batch and the existing public fields. A definitive
-- chronicle replaces the provisional text in the same article, with the
-- same URL. Reading the time of the first publication alone misses it.
create function public.liga_reader_links_v4(p_ids uuid[])
returns table(match_id uuid,title text,video_url text,type text,status text,is_embeddable boolean,
  chronicle text,lineups_at timestamptz,report_at timestamptz,photo_at timestamptz,photo_stage text,
  body_at timestamptz,heading_at timestamptz,live_copy jsonb,report_pending boolean)
language sql stable security invoker set search_path=''
as $$
  select r.match_id,r.title,r.video_url,r.type,r.status,r.is_embeddable,r.chronicle,r.lineups_at,
    greatest(r.report_at,a.updated_at),r.photo_at,r.photo_stage,r.body_at,r.heading_at,r.live_copy,
    case when r.chronicle is not null then
      coalesce(strpos(a.body,'Crónica provisória em atualização.')>0,false) end
  from public.liga_reader_links_v3(p_ids) r
  left join public.liga_match_coverage k on k.match_id=r.match_id
    and r.report_at is not null and k.published_report_at is not null
  left join public.editorial_articles a on a.id=k.article_id and a.slug=r.chronicle and a.status='published'
$$;
revoke all on function public.liga_reader_links_v4(uuid[]) from public,anon,authenticated;
grant execute on function public.liga_reader_links_v4(uuid[]) to service_role;
notify pgrst,'reload schema';
commit;
