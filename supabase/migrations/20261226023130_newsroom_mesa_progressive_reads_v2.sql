begin;
set local check_function_bodies = on;

-- Keep the existing inbox API and its limits for other screens. Only the Mesa uses
-- this archive. Review state, current version and usage must agree in one snapshot.
create function public.newsroom_mesa_archive_rows_v2(p_ids uuid[], p_source_code text)
returns table (
  id uuid, source_code text, source_url text, title text, subtitle text, summary text,
  image_url text, published_at timestamptz, detected_at timestamptz, first_detected_at timestamptz,
  last_detected_at timestamptz, snapshot_id uuid, classification_key text,
  decision text, reviewed_at timestamptz
)
language sql stable security invoker set search_path = '' as $$
  with used as materialized (
    select u.newsroom_article_id
    from public.newsroom_editorial_used_state_summaries() u
    where u.is_current_snapshot
  )
  select a.id, a.source_code, coalesce(nullif(a.normalized_url, ''), a.original_url),
    a.title, a.subtitle, a.summary, a.image_url, a.published_at, a.detected_at,
    a.first_detected_at, a.last_detected_at, s.id, c.classification_key, r.decision, r.reviewed_at
  from public.newsroom_editorial_review_states r
  join public.newsroom_articles a on a.id = r.newsroom_article_id
  left join public.newsroom_editorial_article_classifications c on c.newsroom_article_id = a.id
  left join lateral (
    select v.id from public.newsroom_article_snapshots v where v.article_id = a.id
    order by v.extracted_at desc, v.created_at desc, v.id desc limit 1
  ) s on true
  where r.decision in ('seen','dismissed')
    and (p_ids is null or a.id = any(p_ids))
    and (p_source_code is null or a.source_code = p_source_code)
    and (s.id is null or s.id = r.reviewed_snapshot_id)
    and not exists (select from used where used.newsroom_article_id = a.id);
$$;

-- One result row even above PostgREST's row cap. Group counts before applying
-- the active filter. Deferred cards need just the ordered identifiers and category.
create function public.newsroom_mesa_index_v2(
  p_cycle_started_at timestamptz, p_view text, p_source_code text, p_classification text
)
returns table (totals jsonb, entries jsonb)
language sql stable security invoker set search_path = '' as $$
  with candidates as materialized (
    select x.newsroom_article_id as id, x.lifecycle as view_name, x.classification_key,
      case when x.lifecycle = 'published' then coalesce(a.published_at, x.last_detected_at)
        else x.last_detected_at end as sort_at, null::timestamptz as tie_at
    from public.newsroom_mesa_source_candidates_v1(p_cycle_started_at, p_source_code) x
    join public.newsroom_articles a on a.id = x.newsroom_article_id
    where p_view in ('new','published') and (x.eligible_new or x.eligible_published)
    union all
    select r.id, 'archive', r.classification_key, r.reviewed_at, coalesce(r.published_at, r.detected_at)
    from public.newsroom_mesa_archive_rows_v2(null, p_source_code) r
    where p_view = 'archive'
  ), grouped as (
    select view_name, classification_key, count(*) as n
    from candidates group by view_name, classification_key
  )
  select coalesce((select jsonb_agg(jsonb_build_array(view_name,classification_key,n)) from grouped),'[]'::jsonb),
    coalesce((select jsonb_agg(jsonb_build_array(c.id,c.classification_key)
      order by c.sort_at desc, c.tie_at desc, c.id desc) from candidates c
      where c.view_name = p_view and (p_classification = 'all'
        or coalesce(c.classification_key,'unclassified') = p_classification)
      ),'[]'::jsonb);
$$;

-- Reject obsolete versions BEFORE inspecting text. Keep the TS relevance rules
-- authoritative. The normalized first significant term is only a coarse filter.
create function public.newsroom_mesa_search_v2(p_ids uuid[], p_query text, p_term text)
returns table (matches jsonb)
language sql stable security invoker set search_path = '' as $$
  with scoped as materialized (
    select a.id, a.source_code, a.normalized_url, a.original_url,
      a.title, a.subtitle, a.summary, a.published_at,
      strpos(lower(coalesce(a.title,'')),lower(p_query)) > 0
      or strpos(lower(coalesce(a.subtitle,'')),lower(p_query)) > 0
      or strpos(lower(coalesce(a.summary,'')),lower(p_query)) > 0 as direct
    from public.newsroom_articles a
    where a.id = any(p_ids) and a.processing_status in ('detected','normalized','ready_for_review')
      and a.published_at <= now() and length(p_term) > 0
  ), candidates as (
    select a.*, body.plain_text
    from scoped a
    cross join lateral (
      select s.body from public.newsroom_article_snapshots s
      where s.article_id = a.id
      order by s.extracted_at desc, s.created_at desc, s.id desc limit 1
    ) latest
    cross join lateral (
      select string_agg(b.item ->> 'text', ' ' order by b.pos) as plain_text
      from jsonb_array_elements(case when jsonb_typeof(latest.body) = 'array'
        then latest.body else '[]'::jsonb end) with ordinality b(item,pos)
      where b.item ->> 'type' in ('heading','paragraph')
        and jsonb_typeof(b.item -> 'text') = 'string'
    ) body
    where (a.direct or not exists (select from scoped where direct))
      and body.plain_text ~ '[^[:space:]]'
  )
  select coalesce(jsonb_agg(to_jsonb(c) - 'direct'), '[]'::jsonb)
  from candidates c
  where c.direct or strpos(lower(regexp_replace(pg_catalog.normalize(
    concat_ws(' ',c.title,c.subtitle,c.summary,c.plain_text),'NFD'), U&'[\0300-\036f]', '', 'g')),p_term) > 0;
$$;

revoke all on function public.newsroom_mesa_archive_rows_v2(uuid[],text) from public, anon, authenticated;
revoke all on function public.newsroom_mesa_index_v2(timestamptz,text,text,text) from public, anon, authenticated;
revoke all on function public.newsroom_mesa_search_v2(uuid[],text,text) from public, anon, authenticated;
grant execute on function public.newsroom_mesa_archive_rows_v2(uuid[],text) to service_role;
grant execute on function public.newsroom_mesa_index_v2(timestamptz,text,text,text) to service_role;
grant execute on function public.newsroom_mesa_search_v2(uuid[],text,text) to service_role;
notify pgrst, 'reload schema';
commit;
