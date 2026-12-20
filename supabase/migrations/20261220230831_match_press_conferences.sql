begin;

-- One editorial choice per article. The same article may cover both benches.
-- The two partial unique indexes also protect concurrent assignments.
create table public.match_press_conferences (
  article_id uuid primary key references public.editorial_articles(id) on delete cascade,
  match_id uuid not null references public.matches(id) on delete cascade,
  home_id uuid not null,
  away_id uuid not null,
  home_coach text,
  away_coach text,
  revision uuid not null default gen_random_uuid(),
  check (home_id <> away_id and (home_coach is not null or away_coach is not null)),
  check (home_coach is null or length(btrim(home_coach)) between 1 and 80),
  check (away_coach is null or length(btrim(away_coach)) between 1 and 80)
);
create index match_press_game on public.match_press_conferences(match_id);
create unique index match_press_home on public.match_press_conferences(match_id) where home_coach is not null;
create unique index match_press_away on public.match_press_conferences(match_id) where away_coach is not null;
alter table public.match_press_conferences enable row level security;
revoke all on public.match_press_conferences from public, anon, authenticated;
grant select,insert,update,delete on public.match_press_conferences to service_role;

-- Server-only computed field. The rail already reads these matches. Do not fetch
-- article bodies, add a per-card request or change a match's live revision.
create function public.match_press_links(public.matches)
returns jsonb language plpgsql stable security invoker set search_path = ''
as $$
declare
  links jsonb;
  phases constant text := '(^|[|])[[:space:]]*(onzes( oficiais)?|(em )?direto|ao vivo)[[:space:]]*([|]|$)';
begin
  if $1.status is distinct from 'scheduled' or $1.matchday_id is null or
     not exists (select from public.match_press_conferences where match_id=$1.id) then
    return null;
  end if;
  -- The desk can reuse either preview for lineups, or publish them separately.
  if exists (
    select from public.editorial_articles a
    where a.matchday_id=$1.matchday_id and a.status='published' and a.label ~* phases
      and (exists (select from public.match_press_conferences p
                   where p.match_id=$1.id and p.article_id=a.id)
        or exists (
          select from public.teams h join public.teams v on v.id=$1.away_team_id
          cross join lateral regexp_split_to_table(a.label, '[|]') part
          cross join lateral regexp_split_to_array(lower(btrim(part)), '[[:space:]]+([-–—x]|[0-9]+[-–—][0-9]+)[[:space:]]+') names
          where h.id=$1.home_team_id and cardinality(names)=2
            and names[1]=any(array[lower(h.name),lower(h.public_name),lower(h.short_name),lower(h.code),lower(h.slug),
                                    case when h.name='FC Porto' then 'porto' end])
            and names[2]=any(array[lower(v.name),lower(v.public_name),lower(v.short_name),lower(v.code),lower(v.slug),
                                    case when v.name='FC Porto' then 'porto' end])
        ))
  ) then return null; end if;
  select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'slug',a.slug,'home',p.home_coach,'away',p.away_coach
    )) order by p.home_coach is null) into links
    from public.match_press_conferences p
    join public.editorial_articles a on a.id=p.article_id
    where p.match_id=$1.id and p.home_id=$1.home_team_id and p.away_id=$1.away_team_id
      and a.matchday_id=$1.matchday_id and a.season_id=$1.season_id and a.competition_id=$1.competition_id
      and a.status='published' and nullif(btrim(a.slug),'') is not null and nullif(btrim(a.image_url),'') is not null
      and not exists (select from public.match_chronicles c where c.article_id=p.article_id);
  return links;
end;
$$;
revoke all on function public.match_press_links(public.matches) from public,anon,authenticated;
grant execute on function public.match_press_links(public.matches) to service_role;

-- The article editor only touches this article's link. A stale form or a second
-- story for an occupied side cannot silently replace an editor's decision.
create function public.set_match_press_conference(
  p_article uuid, p_day uuid, p_match uuid, p_home text, p_away text, p_expected uuid
) returns table (revision uuid)
language plpgsql security invoker set search_path = ''
as $$
declare
  a public.editorial_articles%rowtype;
  m public.matches%rowtype;
  prior uuid;
  next_revision uuid := gen_random_uuid();
  h text := nullif(btrim(p_home),'');
  v text := nullif(btrim(p_away),'');
begin
  select * into a from public.editorial_articles where id=p_article and matchday_id=p_day for update;
  if not found then raise exception 'press-invalid'; end if;
  select p.revision into prior from public.match_press_conferences p where p.article_id=p_article for update;
  if prior is distinct from p_expected then raise exception 'press-changed'; end if;
  if p_match is null then
    if prior is null or h is not null or v is not null then raise exception 'press-invalid'; end if;
    delete from public.match_press_conferences where article_id=p_article;
    return query select null::uuid; return;
  end if;
  select * into m from public.matches
    where id=p_match and matchday_id=p_day and status='scheduled'
      and competition_id=a.competition_id and season_id=a.season_id for share;
  if not found or a.status is distinct from 'published' or nullif(btrim(a.slug),'') is null
    or nullif(btrim(a.image_url),'') is null or (h is null and v is null)
    or length(h)>80 or length(v)>80 or concat(h,v) ~ '[[:cntrl:]]'
    or exists(select from public.match_chronicles c where c.article_id=p_article)
    then raise exception 'press-invalid'; end if;
  insert into public.match_press_conferences(article_id, match_id, home_id, away_id, home_coach, away_coach, revision)
  values (p_article,m.id,m.home_team_id,m.away_team_id,h,v,next_revision)
  on conflict (article_id) do update set match_id=excluded.match_id,home_id=excluded.home_id,away_id=excluded.away_id,
    home_coach=excluded.home_coach,away_coach=excluded.away_coach,revision=excluded.revision;
  if public.match_press_links(m) is null then raise exception 'press-closed'; end if;
  return query select next_revision;
exception when unique_violation then raise exception 'press-occupied';
end;
$$;
revoke all on function public.set_match_press_conference(uuid,uuid,uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function public.set_match_press_conference(uuid,uuid,uuid,text,text,uuid) to service_role;
notify pgrst,'reload schema';
commit;
