-- Não enfileirar uma mudança de estrutura atrás de uma gravação da redação.
set local lock_timeout = '2s';

-- A ordem pertence à edição viva. Os vídeos são sobrepostos pelo leitor:
-- nem um golo nem uma nova publicação alteram esta seleção.
create table public.matchday_live_opening_picks (
  matchday_id uuid primary key references public.matchday_editorial_desk_control(matchday_id) on delete cascade,
  revision uuid not null default gen_random_uuid(),
  article_ids uuid[] not null,
  updated_at timestamptz not null default now(),
  check (array_ndims(article_ids)=1 and cardinality(article_ids)=5 and array_position(article_ids,null) is null)
);
alter table public.matchday_live_opening_picks enable row level security;
revoke all on public.matchday_live_opening_picks from public,anon,authenticated,service_role;
grant select,insert,update on public.matchday_live_opening_picks to service_role;

-- Coluna calculada na leitura do controlo já existente. Não transportar
-- imagens, corpos, rascunhos nem textos desatualizados da lista cronológica.
create function public.live_opening_picks_v1(public.matchday_editorial_desk_control)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('revision',p.revision,'items',coalesce((
    select jsonb_agg(jsonb_build_object('id',a.id,'pos',i.pos,'title',btrim(a.title),
      'linkUrl','/noticias/'||a.slug,
      'time',concat_ws(' · ',to_char(a.published_at at time zone 'Europe/Lisbon','HH24:MI'),nullif(btrim(a.label),'')))
      order by i.pos)
    from unnest(p.article_ids) with ordinality i(id,pos)
    join public.editorial_articles a on a.id=i.id and a.matchday_id=p.matchday_id
    where a.status='published' and a.published_at<=statement_timestamp()
      and nullif(btrim(a.slug),'') is not null and nullif(btrim(a.title),'') is not null
  ),'[]'::jsonb),
    -- Uma chamada antiga pode ainda existir na lista de reserva. Nunca
    -- repor por essa via uma escolha entretanto retirada ou reagendada.
    'unavailable',array(
      select '/noticias/'||a.slug from public.editorial_articles a
      where a.id=any(p.article_ids) and a.slug is not null and
        (a.matchday_id is distinct from p.matchday_id or a.status is distinct from 'published'
          or a.published_at is null or a.published_at>statement_timestamp() or nullif(btrim(a.title),'') is null)
    ))
  from public.matchday_live_opening_picks p
  where ($1).is_managed and p.matchday_id=($1).matchday_id
$$;

-- Uma atualização condicional por edição. Não gravar em cima de outra
-- redação, de uma troca de jornada, ou de um artigo que entretanto subiu.
create function public.publish_live_opening_picks_v1(p_day uuid,p_expected uuid,p_ids uuid[])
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
      left join public.matchday_live_side_compositions s on p.slot_position=5
        and s.matchday_id=p_day and s.article_id::text=b.source_id
      where p.matchday_id=p_day and p.placement_type='opening' and b.source_type='editorial_article'
        and (b.source_id=any(p_ids::text[]) or s.related_one=any(p_ids) or s.related_two=any(p_ids))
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
revoke all on function public.live_opening_picks_v1(public.matchday_editorial_desk_control),
  public.publish_live_opening_picks_v1(uuid,uuid,uuid[]) from public,anon,authenticated;
grant execute on function public.live_opening_picks_v1(public.matchday_editorial_desk_control),
  public.publish_live_opening_picks_v1(uuid,uuid,uuid[]) to service_role;

-- A comparação da Mesa tem de ler a mesma ordem que a viva, inclusive nas
-- edições seguintes. Mantém o contrato anterior para recibos sem seleção.
create or replace function public.newsroom_edition_layout_v1(p_day uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce((select jsonb_build_object('picks',public.live_opening_picks_v1(c))
    from public.matchday_editorial_desk_control c
    join public.matchday_live_opening_picks p using (matchday_id)
    where c.matchday_id=p_day and c.is_managed),'{}'::jsonb) || jsonb_build_object(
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
notify pgrst, 'reload schema';
