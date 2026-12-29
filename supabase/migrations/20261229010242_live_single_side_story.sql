-- Only active opening slots reserve a story. Retain the old composition
-- and all edition receipts, without clearing or republishing any articles.
set local lock_timeout = '2s';

-- Do not overwrite a concurrent change to the publication checks. The first
-- fingerprint is the function body in 20261229002229_live_opening_picks.
do $$
begin
  if not exists (
    select 1 from pg_proc
    where oid = 'public.publish_live_opening_picks_v1(uuid,uuid,uuid[])'::regprocedure
      and md5(replace(prosrc, chr(13), '')) in ('19840d7db7159c4abc153dbf9c144b28','fb30aa77a762111315eb4d5657407e9d')
      and not prosecdef
  ) then raise exception 'Unexpected opening publication function'; end if;
end $$;

create or replace function public.publish_live_opening_picks_v1(p_day uuid,p_expected uuid,p_ids uuid[])
returns table(saved uuid) language plpgsql security invoker set search_path = '' as $$
begin
  if cardinality(p_ids) is distinct from 5 or array_ndims(p_ids)<>1 or
    (select count(distinct id) from unnest(p_ids) i(id))<>5 then
    raise exception 'picks-invalid';
  end if;
  perform 1 from public.matchday_editorial_desk_control
    where is_managed and matchday_id=p_day;
  if not found or exists(select from public.matchday_editorial_desk_control
                          where is_managed and matchday_id<>p_day) then
    raise exception 'picks-day';
  end if;
  if (select count(distinct lower(regexp_replace(btrim(a.title),'[[:space:]]+',' ','g')))
      from public.editorial_articles a where a.id=any(p_ids) and a.matchday_id=p_day
        and a.status='published' and a.published_at<=statement_timestamp()
        and nullif(btrim(a.slug),'') is not null and nullif(btrim(a.title),'') is not null)<>5
    or exists (
      select from public.matchday_live_layout_placements p
      join public.matchday_editorial_bank_items b on b.id=p.bank_item_id and b.matchday_id=p_day
      where p.matchday_id=p_day and p.placement_type='opening' and b.source_type='editorial_article'
        and b.source_id=any(p_ids::text[])
    ) then raise exception 'picks-conflict';
  end if;
  if p_expected is null then
    return query insert into public.matchday_live_opening_picks(matchday_id,article_ids)
      values(p_day,p_ids) on conflict(matchday_id) do nothing returning revision;
  else
    return query update public.matchday_live_opening_picks
      set article_ids=p_ids,revision=gen_random_uuid(),updated_at=statement_timestamp()
      where matchday_id=p_day and revision=p_expected returning revision;
  end if;
  if not found then raise exception 'picks-stale'; end if;
end $$;

do $$
declare
  f regprocedure := 'public.publish_live_opening_picks_v1(uuid,uuid,uuid[])'::regprocedure;
begin
  if has_function_privilege('anon',f,'execute') or has_function_privilege('authenticated',f,'execute')
     or not has_function_privilege('service_role',f,'execute')
     or (select prosrc like '%related_%' or prosecdef from pg_proc where oid=f)
  then raise exception 'Unexpected opening selection rules or grants'; end if;
end $$;
