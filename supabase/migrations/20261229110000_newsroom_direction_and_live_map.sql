-- Propostas da redação, orientação da direção e recibo de composição.
-- Não altera artigos, calendários, autorizações existentes ou páginas históricas.
set local lock_timeout = '2s';

create table public.newsroom_edition_briefs (
  id uuid primary key default gen_random_uuid(),
  matchday_id uuid not null references public.matchdays(id) on delete cascade,
  base_revision uuid,
  revision uuid not null default gen_random_uuid(),
  proposals jsonb not null check (jsonb_typeof(proposals)='array' and jsonb_array_length(proposals) between 1 and 60),
  prepared_at timestamptz not null default statement_timestamp(),
  guidance jsonb,
  completed_at timestamptz,
  check ((guidance is null and completed_at is null) or
    (guidance is not null and completed_at is not null and jsonb_typeof(guidance)='array'
     and jsonb_array_length(guidance)=jsonb_array_length(proposals))),
  unique nulls not distinct (matchday_id,base_revision)
);

create table public.newsroom_edition_maps (
  revision uuid primary key,
  matchday_id uuid not null references public.matchdays(id) on delete cascade,
  marked jsonb not null,
  recorded_at timestamptz not null default statement_timestamp()
);
create index newsroom_maps_day on public.newsroom_edition_maps(matchday_id,recorded_at desc);

create table public.newsroom_map_decisions (
  id uuid primary key default gen_random_uuid(),
  matchday_id uuid not null references public.matchdays(id) on delete cascade,
  recorded_at timestamptz not null default statement_timestamp(),
  base_version text not null,
  actor text not null check (actor in ('direcao','redacao')),
  movements jsonb not null,
  unique (matchday_id, base_version)
);
create index newsroom_map_decisions_day on public.newsroom_map_decisions(matchday_id,recorded_at desc);
alter table public.newsroom_edition_briefs enable row level security;
alter table public.newsroom_edition_maps enable row level security;
alter table public.newsroom_map_decisions enable row level security;
revoke all on table public.newsroom_edition_briefs,public.newsroom_edition_maps,public.newsroom_map_decisions
  from public,anon,authenticated,service_role;
grant select,insert,update on public.newsroom_edition_briefs to service_role;
grant select,insert on public.newsroom_edition_maps,public.newsroom_map_decisions to service_role;

-- As respostas pertencem ao conjunto exato apresentado. Um duplo clique
-- ou uma resposta a um separador desatualizado nunca substitui a decisão.
create function public.newsroom_direction_v1(
  p_action text default 'read', p_day uuid default null, p_base uuid default null,
  p_revision uuid default null, p_values jsonb default null)
returns table(result jsonb) language plpgsql security invoker set search_path='' as $$
declare
  target record;
  cp uuid;
  brief public.newsroom_edition_briefs%rowtype;
begin
  if p_action not in ('read','prepare','complete') or p_action is null then raise exception 'brief-invalid'; end if;
  select m.id,m.number,s.label as season into strict target
    from public.matchday_editorial_desk_control d join public.matchdays m on m.id=d.matchday_id
    join public.seasons s on s.id=m.season_id where d.is_managed;
  if p_action <> 'read' then
    perform pg_advisory_xact_lock(hashtextextended('mesa:edition:'||target.id::text,0));
  end if;
  select revision into cp from public.newsroom_edition_checkpoints where matchday_id=target.id;
  select * into brief from public.newsroom_edition_briefs where matchday_id=target.id and base_revision is not distinct from cp;
  if p_action <> 'read' then
    if p_day is distinct from target.id or cp is distinct from p_base or brief.revision is distinct from p_revision
       or brief.completed_at is not null then raise exception 'brief-stale'; end if;
    if jsonb_typeof(p_values) is distinct from 'array' or jsonb_array_length(p_values) not between 1 and 60 then
      raise exception 'brief-invalid';
    end if;
    if p_action='prepare' then
      if exists (select from jsonb_array_elements(p_values) as x where jsonb_typeof(x)<>'object'
          or coalesce(length(btrim(x->>'subject')),0) not between 1 and 200
          or coalesce(length(btrim(x->>'fact')),0) not between 1 and 800
          or coalesce(length(btrim(x->>'angle')),0) not between 1 and 800)
         or (select count(distinct lower(btrim(x->>'subject'))) from jsonb_array_elements(p_values) x)<>jsonb_array_length(p_values)
         or (select count(distinct x->>'article')<>count(x->>'article') from jsonb_array_elements(p_values) x)
        then raise exception 'brief-invalid'; end if;
      if exists (select from jsonb_array_elements(p_values) x where x->>'article' is not null
        and not exists(select from public.editorial_articles a where a.id=(x->>'article')::uuid
          and a.matchday_id=target.id and a.status='published' and a.updated_at=(x->>'version')::timestamptz))
        then raise exception 'brief-article-changed'; end if;
      insert into public.newsroom_edition_briefs(matchday_id,base_revision,proposals) values(target.id,cp,p_values)
      on conflict (matchday_id,base_revision) do update set proposals=excluded.proposals,
          revision=gen_random_uuid(),prepared_at=statement_timestamp()
        where newsroom_edition_briefs.revision=p_revision and newsroom_edition_briefs.completed_at is null
      returning * into brief;
    else
      if brief.id is null or jsonb_array_length(p_values)<>jsonb_array_length(brief.proposals)
        or exists (select from jsonb_array_elements(p_values) x where jsonb_typeof(x)<>'string' or length(x#>>'{}')>1500)
        then raise exception 'brief-invalid'; end if;
      update public.newsroom_edition_briefs set guidance=p_values,completed_at=statement_timestamp(),revision=gen_random_uuid()
        where id=brief.id and revision=p_revision and completed_at is null returning * into brief;
    end if;
    if brief.id is null then raise exception 'brief-stale'; end if;
  end if;
  return query select jsonb_build_object('day',to_jsonb(target),'base',cp,'brief',case when brief.id is not null then to_jsonb(brief) end,
    'articles',case when brief.completed_at is null then
      (select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'version',a.updated_at)
       order by a.published_at desc,a.id),'[]'::jsonb) from public.editorial_articles a
       where a.matchday_id=target.id and a.status='published' and nullif(btrim(a.title),'') is not null)
    else '[]'::jsonb end);
end $$;

-- Mesmo checkpoint e mesmo token usados pela Mesa. A decisão e a leitura
-- têm o mesmo bloqueio. Uma nova posição não significa um novo artigo.
create function public.newsroom_finish_edition_v1(p_day uuid,p_at timestamptz,p_token text)
returns table(edition jsonb) language plpgsql security invoker set search_path='' as $$
declare
  prior public.newsroom_edition_checkpoints%rowtype;
  done jsonb;
  since_at timestamptz;
begin
  if p_day is null or p_at is null or p_token is null then raise exception 'edition-invalid'; end if;
  perform pg_advisory_xact_lock(hashtextextended('mesa:edition:'||p_day::text,0));
  select * into prior from public.newsroom_edition_checkpoints where matchday_id=p_day;
  if exists(select from public.newsroom_edition_briefs where matchday_id=p_day
      and base_revision is not distinct from prior.revision and completed_at is null)
    then raise exception 'brief-pending'; end if;
  select x.edition into strict done from public.newsroom_mesa_edition_v1(p_day,p_at,p_token) x;
  since_at:=coalesce(prior.covered_until,p_at-interval '6 hours');
  insert into public.newsroom_edition_maps(revision,matchday_id,marked)
    select (done->>'confirmed')::uuid,p_day,coalesce(jsonb_agg(jsonb_build_object(
      'id',a.id,'title',a.title,'fresh',a.published_at>since_at,
      'revised',a.published_at<=since_at and a.updated_at>since_at,
      'picture',exists(select from jsonb_array_elements(prior.layout->'slots') x
        where x->>'id'=a.id::text and x->>'photo' is distinct from md5(nullif(a.image_url,''))))
      order by a.published_at desc,a.id),'[]'::jsonb)
    from public.editorial_articles a where a.matchday_id=p_day and a.status='published'
     and a.published_at<=p_at and (a.published_at>since_at or a.updated_at>since_at and a.updated_at<=p_at);
  return query select done;
end $$;

-- Uma leitura, com o mesmo formato de versão condicional da Mesa. O mapa
-- só usa os textos e os caminhos das imagens, nunca os ficheiros originais.
create function public.newsroom_viva_map_v1(p_format integer default 1,p_known text default null)
returns table(revision text,payload jsonb) language plpgsql stable security invoker set search_path='' as $$
declare
  target record;
  data jsonb;
  stamp text;
begin
  if p_format is distinct from 1 then raise exception 'map-version'; end if;
  select m.id,m.number,s.label as season,c.slug as competition,p.profile_key as profile
    into strict target
    from public.matchday_editorial_desk_control d join public.matchdays m on m.id=d.matchday_id
    join public.seasons s on s.id=m.season_id join public.competitions c on c.id=s.competition_id
    left join public.matchday_editorial_profile_assignments p on p.matchday_id=m.id
    where d.is_managed;
  select jsonb_build_object('day',to_jsonb(target),
    'workspace',(select (w.payload-'bank_items'-'legacy_zone_projection')||jsonb_build_object(
        'legacy_zone_projection','[]'::jsonb,
        'bank_items',coalesce((
          select jsonb_agg(jsonb_build_object(
            'id',i->'id','matchday_id',i->'matchday_id','status',i->'status',
            'source_id',i->'source_id','source_type',i->'source_type',
            'title',i->'title','label',i->'label','subtitle',null,
            'image_url',null,'link_url',i->'link_url','automatic_eligible',i->'automatic_eligible',
            'classified_at',i->'classified_at','classification_key',i->'classification_key',
            'classification_source',i->'classification_source','editorially_worked_at',i->'editorially_worked_at',
            'is_explicit_bank',i->'is_explicit_bank','continuity_source_matchday_id',i->'continuity_source_matchday_id',
            'continuity_source_composition_id',i->'continuity_source_composition_id'
          ) order by i->>'id')
          from jsonb_array_elements(w.payload->'bank_items') i
          where i->>'id' in (
            select x->>'bank_item_id' from jsonb_array_elements(w.payload->'placements') x
            union all select x->>'bank_item_id' from jsonb_array_elements(w.payload->'state_memory') x
          ) or i->>'editorially_worked_at' is not null or i->>'is_explicit_bank'='true'
        ),'[]'::jsonb)) from public.read_desk_workspace_v1(target.id,target.profile,null) w),
    'receipt',cp.revision,'through',cp.covered_until,'marked',coalesce(am.marked,'[]'::jsonb),
    'picks',public.live_opening_picks_v1(d),
    'right',(select jsonb_build_object('article',r.article_id,'revision',r.revision,'title',r.details->>'title','related',array_remove(array[r.related_one,r.related_two],null))
             from public.matchday_live_side_compositions r where r.matchday_id=target.id),
    'latest',coalesce((select jsonb_agg(to_jsonb(t) order by t.pos,t.original_id) from (
        select a.id,n.id as original_id,n.title,n.link_url as "linkUrl",n.time_label as time,n.sort_order as pos
          from public.matchday_latest_news n
          left join public.editorial_articles a on n.link_url='/noticias/'||a.slug and a.status='published' and a.matchday_id=target.id
          where n.matchday_id=target.id and n.status='published'
          and nullif(btrim(n.link_url),'') is not null order by n.sort_order,n.id limit 25) t),'[]'::jsonb),
    'articles',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'slug',a.slug,'status',a.status,
        'label',a.label,'title',a.title,'subtitle',a.subtitle,'image_url',a.image_url,'author',a.author,
        'published_at',a.published_at,'version',a.updated_at,'liga_opening_time',public.liga_opening_time(a))
        order by a.id)
       from public.matchday_live_layout_placements l
       join public.matchday_editorial_bank_items b on b.id=l.bank_item_id and b.matchday_id=l.matchday_id
       join public.editorial_articles a on b.source_id=a.id::text and b.source_type='editorial_article'
       where l.matchday_id=target.id),'[]'::jsonb),
    'fixtures',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'status',g.status,
        'home_score',g.home_score,'away_score',g.away_score,'kickoff',g.kickoff_at,
        'homeTeam',jsonb_build_object('id',h.id,'name',h.name,'short_name',h.short_name,'code',h.code,'slug',h.slug,'public_name',h.public_name),
        'awayTeam',jsonb_build_object('id',v.id,'name',v.name,'short_name',v.short_name,'code',v.code,'slug',v.slug,'public_name',v.public_name))
        order by g.kickoff_at,g.id) from public.matches g join public.teams h on h.id=g.home_team_id
        join public.teams v on v.id=g.away_team_id where g.matchday_id=target.id),'[]'::jsonb),
    'lastDecision',(select jsonb_build_object('at',a.recorded_at,'actor',a.actor,'moves',a.movements)
          from public.newsroom_map_decisions a where a.matchday_id=target.id and a.actor='direcao'
          order by a.recorded_at desc limit 1))
    into data from public.matchday_editorial_desk_control d
       left join public.newsroom_edition_checkpoints cp on cp.matchday_id=d.matchday_id
       left join public.newsroom_edition_maps am on am.revision=cp.revision and am.matchday_id=cp.matchday_id
       where d.is_managed and d.matchday_id=target.id;
  stamp:=md5(data::text);
  return query select stamp,case when stamp is distinct from p_known then data end;
end $$;

-- Os dois comandos existentes da Mesa correm na mesma transação. Se uma
-- escolha falhar, nem a outra escolha nem o recibo ficam pela metade.
create function public.newsroom_apply_viva_map_v1(p_day uuid,p_version text,p_physical jsonb,
   p_five uuid[],p_expected uuid,p_actor text,p_movements jsonb)
returns table(saved uuid) language plpgsql security invoker set search_path='' as $$
declare
  decision uuid;
  fresh text;
  resulting_token text;
  picked uuid;
begin
  if p_day is null or p_version is null or (p_physical is null and p_five is null) or
     jsonb_typeof(p_movements) is distinct from 'array' or jsonb_array_length(p_movements)<1
     then raise exception 'map-invalid'; end if;
  perform pg_advisory_xact_lock(hashtextextended('mesa:edition:'||p_day::text,0));
  perform 1 from public.matchday_editorial_desk_control where is_managed and matchday_id=p_day;
  if not found then raise exception 'map-stale'; end if;
  select m.revision into strict fresh from public.newsroom_viva_map_v1(1,p_version) m;
  if fresh is distinct from p_version then raise exception 'map-stale'; end if;
  if p_physical is not null then
    if p_physical->>'p_matchday_id' is distinct from p_day::text then raise exception 'map-invalid'; end if;
    select r.state_token into strict resulting_token from public.apply_matchday_live_layout_physical_v31(
      p_day, p_physical->>'p_profile_key',p_physical->>'p_expected_physical_state_token',
      (p_physical->>'p_latest_companion_zone_id')::uuid,p_physical->'p_zones',p_physical->'p_blocks',
      p_physical->'p_placements',(p_physical->>'p_faixa_slot_count')::integer,
      p_physical->'p_explicit_bank_item_ids',p_physical->'p_displaced_bank_item_ids',
      p_physical->'p_worked_bank_item_ids',p_physical->'p_faixa_arrival_bank_item_ids',
      p_physical->'p_displaced_arrival_bank_item_ids',p_physical->'p_presentation',
      coalesce(p_physical->'p_column_groups','[]'::jsonb)) r;
    if resulting_token is null then raise exception 'map-invalid'; end if;
  end if;
  if p_five is not null then
    select f.saved into strict picked from public.publish_live_opening_picks_v1(p_day,p_expected,p_five) f;
    if picked is null then raise exception 'map-invalid'; end if;
  end if;
  insert into public.newsroom_map_decisions(matchday_id,base_version,actor,movements)
    values(p_day,p_version,p_actor,p_movements) returning id into decision;
  return query select decision;
end $$;

revoke all on function public.newsroom_direction_v1(text,uuid,uuid,uuid,jsonb),
  public.newsroom_finish_edition_v1(uuid,timestamptz,text),public.newsroom_viva_map_v1(integer,text),
  public.newsroom_apply_viva_map_v1(uuid,text,jsonb,uuid[],uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.newsroom_direction_v1(text,uuid,uuid,uuid,jsonb),
  public.newsroom_finish_edition_v1(uuid,timestamptz,text),public.newsroom_viva_map_v1(integer,text),
  public.newsroom_apply_viva_map_v1(uuid,text,jsonb,uuid[],uuid,text,jsonb) to service_role;
notify pgrst,'reload schema';
