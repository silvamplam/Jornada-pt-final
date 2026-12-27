begin;
set local lock_timeout = '4s';
set local check_function_bodies = on;

-- As conferências acompanham cada jogo até ao estado final confirmado.
-- A alteração do antetítulo, os onzes, o relógio ou a hora prevista não
-- substituem a informação do árbitro. Manter as associações no arquivo.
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
      and a.matchday_id=$1.matchday_id and a.season_id=$1.season_id and a.competition_id=$1.competition_id
      and a.status='published' and nullif(btrim(a.slug),'') is not null and nullif(btrim(a.image_url),'') is not null
      and not exists (select from public.match_chronicles c where c.article_id=p.article_id)
  ) end
$$;
revoke all on function public.match_press_links(public.matches) from public,anon,authenticated;
grant execute on function public.match_press_links(public.matches) to service_role;

-- A redação pode completar um dos lados até ao fim. Conservar a validação
-- do artigo, da jornada, da versão lida e dos lugares ocupados.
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
    where id=p_match and matchday_id=p_day and status in ('scheduled','live','halftime')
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

-- Uma linha por artigo pedido. Evita transferir a lista de Últimas acumulada
-- em cada inserção e encontra também uma notícia para lá das primeiras mil.
create function public.newsroom_latest_positions_v1(p_articles uuid[], p_legacy boolean)
returns table (article uuid, matchday_id uuid, path text, latest_id uuid, next_position integer)
language sql stable security invoker set search_path = '' as $$
  with targets as materialized (
    select a.id, a.matchday_id, '/noticias/'||btrim(a.slug) as path
    from public.editorial_articles a
    where a.id=any(p_articles) and cardinality(p_articles) between 1 and 30
      and a.status='published' and a.matchday_id is not null and nullif(btrim(a.slug),'') is not null
  ), positions as (
    select d.matchday_id,coalesce(max(n.sort_order),0)+1 as next_position
    from (select distinct t.matchday_id from targets t) d
    left join public.matchday_latest_news n on n.matchday_id=d.matchday_id
    group by d.matchday_id
  )
  select t.id,t.matchday_id,t.path,(
    select n.id from public.matchday_latest_news n
    where n.matchday_id=t.matchday_id and
      (btrim(n.link_url)=t.path or (p_legacy and n.article_id=t.id))
    order by n.sort_order,n.id limit 1
  ),p.next_position
  from targets t join positions p on p.matchday_id=t.matchday_id
$$;
revoke all on function public.newsroom_latest_positions_v1(uuid[],boolean) from public,anon,authenticated;
grant execute on function public.newsroom_latest_positions_v1(uuid[],boolean) to service_role;

-- Um único ponto de retoma por jornada. Não guarda textos, imagens ou
-- credenciais. A simples consulta da Mesa nunca avança a leitura da redação.
create table public.newsroom_edition_checkpoints (
  matchday_id uuid primary key references public.matchdays(id) on delete cascade,
  revision uuid not null default gen_random_uuid(),
  covered_until timestamptz not null,
  confirmed_at timestamptz not null default now(),
  layout jsonb not null
);
alter table public.newsroom_edition_checkpoints enable row level security;
revoke all on public.newsroom_edition_checkpoints from public, anon, authenticated;
grant select,insert,update on public.newsroom_edition_checkpoints to service_role;

-- Uma leitura consistente da Agenda e da Mesa. A última deteção de um URL
-- antigo, sem novo conteúdo, não é uma revisão. O relógio é o da base de dados.
create function public.newsroom_edition_sources_v1(p_since timestamptz, p_until timestamptz)
returns table (items jsonb, covered timestamptz, remaining boolean)
language sql stable security invoker set search_path = '' as $$
  with desk as materialized (
    select a.id, a.source_code as source, coalesce(a.normalized_url,a.original_url) as url,
      left(a.title,420) as title, a.first_detected_at as first_seen, a.processing_status,
      case when coalesce(s.precision_key,'') <> 'date' then a.published_at end as published,
      greatest(case when a.modified_at > a.published_at and a.modified_at <= p_until then a.modified_at end,
        case when s.versions > 1 then s.changed end) as revised, s.snapshot
    from public.newsroom_articles a
    left join lateral (
      select count(*) as versions, max(v.created_at) as changed,
        (array_agg(v.id order by v.extracted_at desc,v.created_at desc,v.id desc))[1] as snapshot,
        (array_agg(v.precision_key order by v.extracted_at desc,v.created_at desc,v.id desc))[1] as precision_key
      from (select r.id,r.extracted_at,r.created_at,r.source_metadata->>'publishedAtPrecision' as precision_key
        from public.newsroom_article_snapshots r where r.article_id=a.id
        order by r.extracted_at desc,r.created_at desc,r.id desc limit 2) v
    ) s on true
    where a.last_detected_at >= p_since - interval '15 minutes'
       or a.updated_at >= p_since - interval '15 minutes'
  ), incoming as (
    select d.source,d.url,d.title,d.published,d.first_seen,d.revised,d.id,d.snapshot,
      null::text as previous
    from desk d where d.processing_status in ('detected','normalized','ready_for_review')
    union all
    select m.source,m.url,m.title,m.published,m.first_seen,m.revised,null,null,m.previous
    from newsroom_agenda.mentions m
    where greatest(m.first_seen,m.revised,m.published) >= p_since - interval '15 minutes'
      and not exists (select from desk d where d.source=m.source
        and d.processing_status in ('failed','rejected','duplicate')
        and (d.url=m.url or (m.source='abola' and substring(d.url from '-([0-9]{19})$')=substring(m.url from '-([0-9]{19})$'))))
  ), events as materialized (
    select i.*,greatest(first_seen,revised,published) as at
    from incoming i where (published is null or published<=p_until)
      and greatest(first_seen,revised,published) > p_since - interval '15 minutes'
      and greatest(first_seen,revised,published) <= p_until
  ), edge as (
    -- Processar primeiro os mais antigos. Não separar fontes com a mesma hora.
    select coalesce((select e.at from events e where e.at>p_since order by e.at offset 249 limit 1),p_until) as stamp
  )
  select coalesce((select jsonb_agg(jsonb_strip_nulls(to_jsonb(e)) order by e.at desc,e.source,e.url,e.id)
      from events e where e.at<=edge.stamp),'[]'::jsonb),
    case when exists(select from events e where e.at>edge.stamp) then edge.stamp else p_until end,
    exists(select from events e where e.at>edge.stamp)
  from edge
$$;

-- Projeção compacta do que está guardado. A ordem pública pode mudar durante
-- o direto. O cliente compara essa ordem com o HTML quando se pede a prova.
create function public.newsroom_edition_layout_v1(p_day uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'slots',coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'kind',p.placement_type,'zone',z.id,'name',z.public_title,'order',b.sort_order,
        'slot',p.slot_position,'id',coalesce(a.id,i.id),
        'title',coalesce(nullif(btrim(sc.details->>'title'),''),a.title,i.title),
        'slug',a.slug,'photo',md5(nullif(a.image_url,'')),'version',a.updated_at,
        'side',sc.revision,'related',case when sc.revision is not null then
          array_remove(array[one.slug,two.slug],null) end
      )) order by p.placement_type,b.sort_order,p.slot_position,p.id)
      from public.matchday_live_layout_placements p
      join public.matchday_editorial_bank_items i on i.id=p.bank_item_id and i.matchday_id=p.matchday_id
      left join public.editorial_articles a on i.source_type='editorial_article' and i.source_id=a.id::text and a.status='published'
      left join public.matchday_live_layout_zones z on z.matchday_id=p_day and z.id=p.zone_id
      left join public.matchday_live_layout_blocks b on b.matchday_id=p_day and b.zone_id=z.id
      left join public.matchday_live_side_compositions sc on sc.matchday_id=p_day and sc.article_id=a.id
        and p.placement_type='opening' and p.slot_position=5
      left join public.editorial_articles one on one.id=sc.related_one and one.status='published'
      left join public.editorial_articles two on two.id=sc.related_two and two.status='published'
      where p.matchday_id=p_day
    ),'[]'::jsonb),
    'latest',coalesce((
      select jsonb_agg(to_jsonb(t) order by t.pos,t.id) from (
        select n.id,n.title,n.link_url as "linkUrl",n.time_label as time,n.sort_order as pos
        from public.matchday_latest_news n where n.matchday_id=p_day and n.status='published'
          and nullif(btrim(n.link_url),'') is not null
        order by n.sort_order,n.id limit 25
      ) t
    ),'[]'::jsonb),
    -- O servidor não tem acesso direto à relação. O leitor da página
    -- já valida a jornada e só o identificador da zona sai nesta resposta.
    'companion',(select l.latest_companion->>'zone_id'
      from public.read_matchday_live_layout_workspace_v22(p_day,'public_physical_reader_v1') l),
    'games',coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',m.id,'home',h.name,'away',v.name,'phase',m.status,'kickoff',m.kickoff_at,
        'score',case when m.home_score is not null and m.away_score is not null then m.home_score||'-'||m.away_score end,
        'lineups',k.published_lineups_at,'press',public.match_press_links(m)
      ) order by m.kickoff_at,m.id)
      from public.matches m join public.teams h on h.id=m.home_team_id join public.teams v on v.id=m.away_team_id
      left join public.liga_match_coverage k on k.match_id=m.id
      where m.matchday_id=p_day
    ),'[]'::jsonb)
  )
$$;

-- null = leitura. A confirmação exige o mesmo conjunto que o operador viu.
-- A janela termina na leitura, não na hora do clique. Uma entrada posterior
-- fica para a edição seguinte. Não mexer no corte editorial da histórica.
create function public.newsroom_mesa_edition_v1(
  p_day uuid default null, p_at timestamptz default null, p_token text default null)
returns table (edition jsonb)
language plpgsql security invoker set search_path = '' as $$
declare
  target record;
  prior public.newsroom_edition_checkpoints%rowtype;
  stamp timestamptz := coalesce(p_at,statement_timestamp());
  cutoff timestamptz;
  batch record;
  layout_now jsonb;
  inventory jsonb;
  signature text;
  saved uuid;
begin
  if (p_at is null) <> (p_token is null) or (p_token is not null and
      (p_day is null or p_at>statement_timestamp() or p_at<statement_timestamp()-interval '24 hours')) then
    raise exception 'edition-invalid';
  end if;
  if p_token is not null then
    perform pg_advisory_xact_lock(hashtextextended('mesa:edition:'||p_day::text,0));
  end if;
  begin
    select m.id, m.number, s.label as season, c.slug as competition
      into strict target
    from public.matchday_editorial_desk_control d
    join public.matchdays m on m.id=d.matchday_id
    join public.seasons s on s.id=m.season_id
    join public.competitions c on c.id=s.competition_id
    where d.is_managed;
  exception when no_data_found or too_many_rows then
    raise exception 'edition-ambiguous';
  end;
  if p_day is not null and p_day<>target.id then raise exception 'edition-changed'; end if;

  select * into prior from public.newsroom_edition_checkpoints where matchday_id=target.id;
  cutoff:=coalesce(prior.covered_until,stamp-interval '6 hours');
  if stamp<=cutoff then raise exception 'edition-changed'; end if;
  select * into batch from public.newsroom_edition_sources_v1(cutoff,stamp);
  layout_now:=public.newsroom_edition_layout_v1(target.id);

  -- Sem corpo, URL da fotografia ou texto de fontes. A versão guardada
  -- distingue correções de novas peças mesmo quando se preserva a data.
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'id',a.id,'slug',a.slug,'title',coalesce(a.title,''),'status',a.status,
    'created',a.created_at,'published',a.published_at,'version',a.updated_at,
    'photo',md5(nullif(a.image_url,'')),
    'caption',nullif(btrim(a.image_caption),'') is not null,
    'complete',nullif(btrim(a.label),'') is not null and nullif(btrim(a.title),'') is not null
      and nullif(btrim(a.subtitle),'') is not null and nullif(btrim(a.author),'') is not null
      and nullif(btrim(a.image_url),'') is not null and nullif(btrim(a.body),'') is not null
      and a.published_at is not null and a.published_at<=statement_timestamp(),
    'sources',(select jsonb_agg(u.newsroom_article_id order by u.newsroom_article_id)
      from public.newsroom_editorial_article_sources u where u.editorial_article_id=a.id)
  )) order by a.updated_at desc,a.id),'[]'::jsonb) into inventory
  from public.editorial_articles a where a.matchday_id=target.id;

  signature:=md5(jsonb_build_array(target.id,prior.revision,stamp,batch.covered,batch.items,inventory,layout_now)::text);
  if p_token is not null then
    if signature<>p_token then raise exception 'edition-changed'; end if;
    insert into public.newsroom_edition_checkpoints as cp(matchday_id,covered_until,layout)
      values(target.id,batch.covered,layout_now)
      on conflict (matchday_id) do update set
        covered_until=excluded.covered_until, layout=excluded.layout,
        confirmed_at=statement_timestamp(), revision=gen_random_uuid()
      where cp.revision=prior.revision and cp.covered_until<excluded.covered_until
      returning revision into saved;
    if saved is null then raise exception 'edition-changed'; end if;
    return query select jsonb_build_object('confirmed',saved,'through',batch.covered,'remaining',batch.remaining);
    return;
  end if;

  return query select jsonb_build_object(
    'day',to_jsonb(target),'at',stamp,'since',cutoff,'through',batch.covered,'remaining',batch.remaining,
    'agenda',(select jsonb_build_object('enabled',s.enabled,
      'lastOk',(select max(v->>'okAt') from jsonb_each(s.progress) e(k,v)
                   where jsonb_typeof(v)='object' and k not like 'cover_%'),
      'errors',(select coalesce(jsonb_agg(k order by k),'[]'::jsonb) from jsonb_each(s.progress) e(k,v)
                   where jsonb_typeof(v)='object' and k not like 'cover_%' and v->>'error' is not null))
      from newsroom_agenda.state s),
    'last',prior.confirmed_at,'token',signature,'sources',batch.items,
    'articles',inventory,'page',layout_now,'before',prior.layout
  );
end;
$$;

revoke all on function public.newsroom_edition_sources_v1(timestamptz,timestamptz),
  public.newsroom_edition_layout_v1(uuid), public.newsroom_mesa_edition_v1(uuid,timestamptz,text)
  from public, anon, authenticated;
grant execute on function public.newsroom_edition_sources_v1(timestamptz,timestamptz),
  public.newsroom_edition_layout_v1(uuid), public.newsroom_mesa_edition_v1(uuid,timestamptz,text)
  to service_role;
notify pgrst,'reload schema';
commit;
