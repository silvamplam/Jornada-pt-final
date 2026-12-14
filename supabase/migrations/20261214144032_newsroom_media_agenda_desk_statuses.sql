begin;

create or replace function public.newsroom_agenda_read_v1(p_view text, p_minutes integer)
returns table(snapshot jsonb) language plpgsql stable security invoker set search_path = '' as $$
declare
  cutoff timestamptz := now() - make_interval(mins => p_minutes);
  horizon timestamptz := now() - interval '48 hours';
begin
  if p_view is null or p_view not in ('current','context','edits')
    or p_minutes is null or p_minutes not in (15,60,180,360) then raise exception 'invalid window'; end if;
  return query
    with candidates as (
      select m.source,m.url,m.title,m.published,m.first_seen,m.revised,m.previous
        from newsroom_agenda.mentions m
      union all
      select a.source_code,a.normalized_url,left(a.title,420),
        case when meta.precision_key <> 'date' then a.published_at end,
        a.first_detected_at,
        greatest(case when a.modified_at > a.published_at and a.modified_at <= now() then a.modified_at end,
                 case when meta.versions > 1 then meta.last_version end),
        null::text
      from public.newsroom_articles a
      cross join lateral (
        select coalesce((array_agg(v.precision_key order by v.extracted_at desc))[1],'') as precision_key,
          count(*) as versions, max(v.extracted_at) as last_version
        from (select s.source_metadata->>'publishedAtPrecision' as precision_key,s.extracted_at
              from public.newsroom_article_snapshots s where s.article_id = a.id
              order by s.extracted_at desc limit 2) v
      ) meta
      where a.source_code in ('abola','record') and a.last_detected_at >= horizon
        and a.normalized_url like 'https://%'
        -- Use the Mesa's source states. Editorial review is independent of monitoring.
        and a.processing_status in ('detected','normalized','ready_for_review')
    ), limited as (
      select *, case when p_view = 'edits' then revised else published end as event_at
        from candidates
        where case p_view
          when 'current' then published between cutoff and now()
          when 'edits' then (published is null or published < cutoff) and revised between cutoff and now()
          when 'context' then published >= horizon and published < cutoff
        end
        order by event_at desc,source,url limit 601
    ), compact as (
      select jsonb_build_object('source',source,'url',url,'title',title,'published',published,
        'first',first_seen,'revised',revised,'previous',case when p_view='edits' then previous end) as item
      from limited order by event_at desc,source,url limit 600
    )
    select jsonb_build_object(
      'at', now(), 'view', p_view, 'minutes', p_minutes, 'enabled', s.enabled,
      'status', (select coalesce(jsonb_object_agg(k, v - array['digest','etag','modified','failures','count']), '{}')
                   from jsonb_each(s.progress) e(k,v)),
      'truncated', (select count(*) > 600 from limited),
      'articles', (select coalesce(jsonb_agg(item),'[]') from compact)
    ) from newsroom_agenda.state s;
end $$;

commit;
