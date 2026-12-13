-- Only the article editor uses this write. A draft can reserve an empty card;
-- the public reader already restricts articles to status = 'published'.
create function public.save_editorial_match_chronicle(
  p_article jsonb,
  p_create boolean,
  p_match_id uuid,
  p_game_day_id uuid,
  p_expected_match_id uuid,
  p_replace_article_id uuid
)
returns table (id uuid, slug text)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  a public.editorial_articles%rowtype;
  previous_match uuid;
  occupant uuid;
begin
  a := jsonb_populate_record(null::public.editorial_articles, p_article);
  if p_create is null or a.id is null or a.status is null or a.status not in ('published', 'draft')
     or (p_match_id is null and p_expected_match_id is null) then
    raise exception 'invalid-chronicle';
  end if;

  if not p_create then
    -- Serialise edits of the same article. Never demote or rename a published article.
    perform 1 from public.editorial_articles e
      where e.id = a.id and (e.status <> 'published' or (a.status = 'published' and e.slug = a.slug))
      for update;
    if not found then raise exception 'chronicle-changed'; end if;
  end if;

  if p_match_id is not null then
    -- A postponed match keeps its own round, independently of the publication round.
    perform 1 from public.matches m
      where m.id = p_match_id and m.matchday_id = p_game_day_id
        and m.season_id = a.season_id and m.competition_id = a.competition_id
        and a.matchday_id is not null
      for share;
    if not found then raise exception 'invalid-chronicle'; end if;
  end if;

  perform 1 from public.match_chronicles c
    where c.article_id = a.id or c.match_id = p_match_id
    order by c.match_id for update;
  select c.match_id into previous_match from public.match_chronicles c where c.article_id = a.id;
  if previous_match is distinct from p_expected_match_id then
    raise exception 'chronicle-changed';
  end if;
  select c.article_id into occupant from public.match_chronicles c
    where c.match_id = p_match_id and c.article_id <> a.id;
  if occupant is distinct from p_replace_article_id then raise exception 'chronicle-changed'; end if;
  if occupant is not null and a.status <> 'published' then raise exception 'chronicle-draft-replace'; end if;

  if p_create then
    insert into public.editorial_articles (
      id, title, slug, status, scope, label, author, subtitle, body, image_url, image_caption,
      published_at, competition_id, season_id, matchday_id, created_at, updated_at
    ) values (
      a.id, a.title, a.slug, a.status, a.scope, a.label, a.author, a.subtitle, a.body, a.image_url,
      a.image_caption, a.published_at, a.competition_id, a.season_id, a.matchday_id, a.created_at, a.updated_at
    );
  else
    update public.editorial_articles e set
      title = a.title, slug = a.slug, status = a.status, scope = a.scope, label = a.label,
      author = a.author, subtitle = a.subtitle, body = a.body, image_url = a.image_url,
      image_caption = a.image_caption, published_at = a.published_at, competition_id = a.competition_id,
      season_id = a.season_id, matchday_id = a.matchday_id, updated_at = a.updated_at
    where e.id = a.id;
  end if;
  if not found then raise exception 'chronicle-changed'; end if;

  if previous_match is distinct from p_match_id then
    delete from public.match_chronicles c where c.article_id = a.id and c.match_id = previous_match;
    if occupant is not null then
      update public.match_chronicles c set article_id = a.id
        where c.match_id = p_match_id and c.article_id = occupant;
      if not found then raise exception 'chronicle-changed'; end if;
    elsif p_match_id is not null then
      insert into public.match_chronicles (match_id, article_id)
        values (p_match_id, a.id) on conflict do nothing;
      if not found then raise exception 'chronicle-changed'; end if;
    end if;
  end if;
  return query select a.id, a.slug::text;
end;
$$;

revoke all on function public.save_editorial_match_chronicle(jsonb, boolean, uuid, uuid, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.save_editorial_match_chronicle(jsonb, boolean, uuid, uuid, uuid, uuid)
  to service_role;
notify pgrst, 'reload schema';
