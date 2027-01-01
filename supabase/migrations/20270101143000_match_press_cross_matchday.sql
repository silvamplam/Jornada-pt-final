begin;
set local lock_timeout = '4s';
set local check_function_bodies = on;

-- Só substituir as funções existentes, preservando as suas permissões.
do $precondition$
begin
  if to_regprocedure('public.match_press_links(public.matches)') is null
     or to_regprocedure('public.set_match_press_conference(uuid,uuid,uuid,text,text,uuid)') is null then
    raise exception 'press-functions-missing';
  end if;
end
$precondition$;

-- O artigo permanece na edição onde foi publicado. O cartão pertence ao jogo.
-- Ambos têm jornada e partilham a competição e a época.
create or replace function public.match_press_links(public.matches)
returns jsonb language sql stable security invoker set search_path = ''
as $$
  select case when $1.status in ('scheduled','live','halftime') and $1.matchday_id is not null then (
    select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'slug',a.slug,'home',p.home_coach,'away',p.away_coach
    )) order by p.home_coach is null)
    from public.match_press_conferences p
    join public.editorial_articles a on a.id=p.article_id
    where p.match_id=$1.id and p.home_id=$1.home_team_id and p.away_id=$1.away_team_id
      and a.matchday_id is not null and a.season_id=$1.season_id and a.competition_id=$1.competition_id
      and a.status='published' and nullif(btrim(a.slug),'') is not null and nullif(btrim(a.image_url),'') is not null
      and not exists (select from public.match_chronicles c where c.article_id=p.article_id)
  ) end
$$;

-- p_day continua a validar a jornada do artigo. p_match identifica o encontro,
-- incluindo o de outra jornada. O bloqueio do artigo e a revisão mantêm-se.
create or replace function public.set_match_press_conference(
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
    where id=p_match and matchday_id is not null and status in ('scheduled','live','halftime')
      and competition_id=a.competition_id and season_id=a.season_id for share;
  if not found or a.status is distinct from 'published' or nullif(btrim(a.slug),'') is null
    or nullif(btrim(a.image_url),'') is null or (h is null and v is null)
    or length(h)>80 or length(v)>80 or concat(h,v) ~ '[[:cntrl:]]'
    or exists(select from public.match_chronicles c where c.article_id=p_article)
    then raise exception 'press-invalid'; end if;
  -- Entre jornadas, não iniciar uma ligação depois dos onzes. Os acessos
  -- existentes continuam a ser lidos pelo cartão até ao apito final.
  if m.matchday_id <> p_day and (m.status <> 'scheduled' or exists (
    select from public.liga_match_coverage l where l.match_id=m.id and l.published_lineups_at is not null
  )) then raise exception 'press-closed'; end if;
  insert into public.match_press_conferences(article_id, match_id, home_id, away_id, home_coach, away_coach, revision)
  values (p_article,m.id,m.home_team_id,m.away_team_id,h,v,next_revision)
  on conflict (article_id) do update set match_id=excluded.match_id,home_id=excluded.home_id,away_id=excluded.away_id,
    home_coach=excluded.home_coach,away_coach=excluded.away_coach,revision=excluded.revision;
  if public.match_press_links(m) is null then raise exception 'press-closed'; end if;
  return query select next_revision;
exception when unique_violation then raise exception 'press-occupied';
end;
$$;

commit;
