-- A decision belongs to the article. Its editorial context, fixture, URL and
-- publication date are independent. Existing articles need no backfill.
set local lock_timeout = '4s';
alter table public.editorial_articles add column club_ids uuid[];
comment on column public.editorial_articles.club_ids is
  'Clubes da peça. NULL automático, {} nenhum clube, restantes IDs de public.teams confirmados pela redação.';

create function jornada_private.validate_article_clubs()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  previous text;
begin
  if tg_op = 'UPDATE' then
    previous := nullif(current_setting('request.headers',true),'')::jsonb ->> 'x-jornada-previous-clubs';
    if previous is not null and previous::jsonb is distinct from coalesce(to_jsonb(old.club_ids),'null'::jsonb) then
      raise exception 'article-clubs-changed';
    end if;
    if new.club_ids is not distinct from old.club_ids then return new; end if;
  end if;
  if new.club_ids is null or cardinality(new.club_ids) = 0 then return new; end if;
  -- Counting teams also rejects duplicate or null elements.
  if array_ndims(new.club_ids) <> 1 or
     (select count(*) from public.teams t where t.id = any(new.club_ids)) <> cardinality(new.club_ids) then
    raise exception 'invalid-article-clubs';
  end if;
  return new;
end;
$$;
revoke all on function jornada_private.validate_article_clubs() from public, anon, authenticated;
create trigger validate_article_clubs before insert or update of club_ids on public.editorial_articles
  for each row execute function jornada_private.validate_article_clubs();

-- Preserve the installed cutover, headline settings and live writer fixes.
-- Change only the named projections. A divergent body aborts the transaction.
do $patch$
declare
  code text;
  previous text;
begin
  previous := pg_get_functiondef('jornada_private.public_layout_projection_v1(uuid)'::regprocedure);
  code := replace(previous, 'a.published_at, public.liga_opening_time(a) as liga_opening_time',
                            'a.published_at, a.club_ids, public.liga_opening_time(a) as liga_opening_time');
  if code = previous then raise exception 'unexpected-public-article-fields'; end if;
  previous := code;
  code := replace(previous, $find$'articles', array(select a from articles a order by id)$find$,
    $fields$'articles', array(select a from articles a order by id),
    'club_calls', array(
      with calls as (
        select n.article_id, substring(n.link_url from '/noticias/([^/?#]+)') as slug
          from public.matchday_latest_news n
         where n.matchday_id = p_matchday_id and n.status = 'published'
           and exists (select from authority)
         order by n.sort_order, n.id limit 25
      )
      select jsonb_build_object('id',a.id,'slug',a.slug,'label',a.label,'club_ids',a.club_ids)
        from public.editorial_articles a
       where a.status = 'published' and a.club_ids is not null
         and a.id in (
           select article_id from calls where article_id is not null
           union
           select linked.id from calls c join public.editorial_articles linked on linked.slug = c.slug
         )
       order by a.id
    )$fields$);
  if code = previous then raise exception 'unexpected-public-layout-fields'; end if;
  execute code;

  previous := pg_get_functiondef('public.save_editorial_match_chronicle(jsonb,boolean,uuid,uuid,uuid,uuid)'::regprocedure);
  code := replace(previous, 'matchday_id, created_at, updated_at', 'matchday_id, created_at, updated_at, club_ids');
  if code = previous then raise exception 'unexpected-chronicle-columns'; end if;
  previous := code;
  code := replace(previous, 'a.matchday_id, a.created_at, a.updated_at', 'a.matchday_id, a.created_at, a.updated_at, a.club_ids');
  if code = previous then raise exception 'unexpected-chronicle-values'; end if;
  previous := code;
  code := replace(previous, 'matchday_id = a.matchday_id, updated_at = a.updated_at',
    $fields$matchday_id = a.matchday_id, updated_at = a.updated_at,
      club_ids = case when p_article ? 'club_ids' then a.club_ids else e.club_ids end$fields$);
  if code = previous then raise exception 'unexpected-chronicle-update'; end if;
  execute code;

  -- Include the change in the existing receipt. Use the same actor, channel
  -- and transaction, without inferring authorship from the public byline.
  previous := pg_get_functiondef('editorial_responsibility.log_write()'::regprocedure);
  code := replace(previous, 'if old.title is distinct from new.title then',
    $fields$if old.club_ids is distinct from new.club_ids then
      delta := delta || jsonb_build_object('club_ids',editorial_responsibility.difference(
        case when old.club_ids is null then 'Automático' when cardinality(old.club_ids)=0 then 'Nenhum clube'
          else (select string_agg(coalesce(t.public_name,t.short_name,t.name,t.id::text),', ' order by t.id)
                  from public.teams t where t.id = any(old.club_ids)) end,
        case when new.club_ids is null then 'Automático' when cardinality(new.club_ids)=0 then 'Nenhum clube'
          else (select string_agg(coalesce(t.public_name,t.short_name,t.name,t.id::text),', ' order by t.id)
                  from public.teams t where t.id = any(new.club_ids)) end
      ));
    end if;
    if old.title is distinct from new.title then$fields$);
  if code = previous then raise exception 'unexpected-responsibility-fields'; end if;
  execute code;
end;
$patch$;
notify pgrst, 'reload schema';
