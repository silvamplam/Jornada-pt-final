begin;
set local lock_timeout = '4s';

-- Only these catalogued channels can be stored. Manual articles stay in the Mesa.
alter table newsroom_agenda.mentions drop constraint mentions_source_check,
  add constraint mentions_source_check check (source in (
    'abola', 'zerozero', 'maisfutebol', 'bolanarede', 'visao', 'f365', 'bancada', 'goalpoint',
    'fairplay', 'tm', 'rtp', 'noticias', 'publico', 'observador', 'expresso',
    'sic', 'cnn', 'dn', 'ominho', 'maisguimaraes', 'radiogeice', 'coimbra',
    'diarioaveiro', 'diarioviseu', 'diarioleiria', 'asbeiras', 'noticiascoimbra', 'mirante', 'distrito',
    'postal', 'sulinformacao', 'jmmadeira', 'funchal', 'as', 'bbc', 'marca',
    'mundo', 'equipe', 'sky', 'guardian', 'independent', 'gazzetta', 'corriere',
    'tuttosport', 'calcio', 'footmercato', 'rmc', 'ge', 'gazeta', 'fifa',
    'uefa', 'nacional', 'vitoria', 'famalicao', 'gilvicente', 'moreirense'
  ));

-- Only one row per publisher id. A changed slug must not reset first_seen.
create unique index mentions_abola_story on newsroom_agenda.mentions
  ((substring(url from '-([0-9]{19})$'))) where source='abola';

create table newsroom_agenda.placements (
  source text not null check(source in ('abola','zerozero','record')),
  story text not null check(length(story) between 1 and 1024),
  url text not null check(length(url) <= 1024 and url like 'https://www.' || source || '.pt/%'),
  title text not null check(length(title) between 1 and 420),
  rank smallint not null check(rank between 1 and 5),
  former smallint check(former between 1 and 5 and former <> rank),
  since timestamptz not null,
  started timestamptz not null check(started >= since),
  ended timestamptz check(ended >= started),
  primary key (source,story,started)
);
create unique index cover_current_story on newsroom_agenda.placements(source,story) where ended is null;
create unique index cover_current_slot on newsroom_agenda.placements(source,rank) where ended is null;
alter table newsroom_agenda.placements enable row level security;
revoke all on newsroom_agenda.placements from public,anon,authenticated,service_role;
grant select,insert,update,delete on newsroom_agenda.placements to service_role;

-- The lease, headlines and changed covers commit atomically. No extra round trip.
create function public.newsroom_agenda_finish_v2(p_lease uuid, p_progress jsonb, p_rows jsonb, p_covers jsonb)
returns table(changed integer) language plpgsql security invoker set search_path = '' as $$
declare
  edition record;
  stamp timestamptz;
  affected integer;
begin
  perform 1 from newsroom_agenda.state where singleton=true and lease=p_lease and lease_until>now() for update;
  if not found then return; end if;
  update newsroom_agenda.mentions m set url=r.url
  from jsonb_to_recordset(p_rows) r(source text,url text)
  where r.source='abola' and m.source='abola' and m.url<>r.url
    and substring(m.url from '-([0-9]{19})$')=substring(r.url from '-([0-9]{19})$');
  select f.changed into affected from public.newsroom_agenda_finish_v1(p_lease,p_progress,p_rows) f;
  if not found then raise exception 'lost lease'; end if;

  for edition in select * from jsonb_to_recordset(p_covers) e(source text,slots jsonb)
  loop
    if coalesce(jsonb_array_length(edition.slots),0) not between 1 and 5 then
      raise exception 'invalid cover';
    end if;
    stamp := clock_timestamp();
    -- Close all departing positions before inserting the new ones, including swaps.
    update newsroom_agenda.placements p set ended=stamp
      where p.source=edition.source and p.ended is null and not exists (
        select 1 from jsonb_to_recordset(edition.slots) i(id text,rank integer)
        where i.id=p.story and i.rank=p.rank
      );
    insert into newsroom_agenda.placements as current_slot(source,story,url,title,rank,former,since,started)
    select edition.source,i.id,i.url,i.title,i.rank,prior.rank,coalesce(prior.since,stamp),stamp
    from jsonb_to_recordset(edition.slots) i(id text,url text,title text,rank integer)
    left join newsroom_agenda.placements prior
      on prior.source=edition.source and prior.story=i.id and prior.ended=stamp
    on conflict (source,story) where ended is null do update set title=excluded.title,url=excluded.url
      where current_slot.title<>excluded.title or current_slot.url<>excluded.url;
  end loop;
  delete from newsroom_agenda.placements where ended < now() - interval '72 hours';
  return query select affected;
end $$;
revoke all on function public.newsroom_agenda_finish_v2(uuid,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.newsroom_agenda_finish_v2(uuid,jsonb,jsonb,jsonb) to service_role;

-- Advertise compatibility without an additional request to the database.
create or replace function public.newsroom_agenda_claim_v1(p_token text)
returns table(lease uuid, progress jsonb) language plpgsql security invoker set search_path = '' as $$
declare state_row newsroom_agenda.state;
begin
  select * into state_row from newsroom_agenda.state for update;
  if p_token is not null then
    if not state_row.enabled or state_row.expires is null or state_row.expires <= now()
      or state_row.ticket is distinct from sha256(convert_to(p_token,'UTF8')) then return; end if;
    update newsroom_agenda.state set ticket = null, expires = null where singleton = true;
  end if;
  if state_row.lease_until > now() then
    return query select null::uuid, '{}'::jsonb;
    return;
  end if;
  return query update newsroom_agenda.state s
    set lease = gen_random_uuid(), lease_until = now() + interval '75 seconds'
    where s.singleton = true
    returning s.lease,s.progress || '{"coversVersion":1}'::jsonb;
end $$;

create or replace function public.newsroom_agenda_read_v2(p_view text, p_minutes integer, p_sources text[])
returns table(snapshot jsonb) language plpgsql stable security invoker set search_path = '' as $$
declare
  official constant text[] := array[
    'fifa', 'uefa', 'nacional', 'vitoria', 'famalicao', 'gilvicente', 'moreirense'
  ];
  cutoff timestamptz := now() - make_interval(mins => p_minutes);
  horizon timestamptz := now() - interval '48 hours';
begin
  if p_view is null or p_view not in ('current','context','edits','covers')
    or p_minutes is null or p_minutes not in (15,60,180,360) then raise exception 'invalid window'; end if;
  if p_sources && official and not p_sources <@ official then
    raise exception 'cannot mix official sources and media';
  end if;
  if p_view = 'covers' then
    -- Fetch a bounded history only when the editor opens Capas.
    return query
    with selected as (
      select * from newsroom_agenda.placements p
        where (p_sources is null or p.source = any(p_sources))
          and (p.ended is null or p.ended >= now() - interval '24 hours')
      order by p.ended desc nulls first, p.source, p.rank
      limit 51
    ), items as (
      select jsonb_build_object('source',p.source,'url',p.url,'title',p.title,'id',p.story,
         'rank',p.rank,'from',p.former,'since',p.since,'started',p.started,'ended',p.ended,
         'published',coalesce(m.published,rec.published)) as item
      from selected p
      -- A live score URL can later become a chronicle with a different slug.
      left join lateral (
        select min(m0.published) as published from newsroom_agenda.mentions m0
        where m0.source=p.source and case p.source
          when 'abola' then substring(m0.url from '-([0-9]{19})$')=p.story
          when 'zerozero' then substring(m0.url from '/([0-9]+)/?([?#].*)?$')=p.story
          else false end
      ) m on true
      left join lateral (
        select a.published_at as published
        from public.newsroom_articles a
        where p.source='record' and a.source_code='record' and a.normalized_url=p.url
          and a.processing_status in ('detected','normalized','ready_for_review')
          and a.published_at<=now() and coalesce((select s.source_metadata->>'publishedAtPrecision'
            from public.newsroom_article_snapshots s where s.article_id=a.id order by s.extracted_at desc limit 1),'')<>'date'
      ) rec on true
      order by p.ended desc nulls first, p.source, p.rank
    )
    select jsonb_build_object(
      'at', now(), 'view',p_view,'minutes',p_minutes,'enabled',s.enabled,'coversEnabled',true,
      'status',(select coalesce(jsonb_object_agg(k,v - array['digest','etag','modified','failures','count']), '{}')
                from jsonb_each(s.progress) e(k,v)),
      'truncated',false,'articles','[]'::jsonb,
      'placements',(select coalesce(jsonb_agg(item),'[]') from items)
    ) from newsroom_agenda.state s;
    return;
  end if;
  return query
    with desk as (
      -- Match A BOLA by its stable article id, even when a title changes the slug.
      select distinct on (a.source_code, k.story) a.id,a.source_code,a.normalized_url,a.title,
        a.published_at,a.modified_at,a.first_detected_at,a.processing_status,k.story
      from public.newsroom_articles a
      cross join lateral (select case when a.source_code='abola' then
        coalesce(substring(a.normalized_url from '-([0-9]{19})/?([?#].*)?$'),a.normalized_url)
        else a.normalized_url end as story) k
      where a.source_code in ('abola','record') and a.last_detected_at >= horizon
        and (p_sources is null or a.source_code = any(p_sources))
        and a.normalized_url like 'https://%'
      order by a.source_code,k.story,a.last_detected_at desc,a.id desc
    ), candidates as (
      select m.source,m.url,m.title,m.published,m.first_seen,m.revised,m.previous
        from newsroom_agenda.mentions m
        where (case when p_sources is null then not (m.source = any(official))
                   else m.source = any(p_sources) end)
          and (m.source <> 'abola' or not exists (
            select 1 from desk d where d.source_code='abola'
            and d.story=substring(m.url from '-([0-9]{19})$')
          ))
      union all
      select a.source_code,a.normalized_url,left(a.title,420),
        least(case when meta.precision_key <> 'date' then a.published_at end, feed.published),
        least(a.first_detected_at,feed.first_seen),
        greatest(case when a.modified_at > a.published_at and a.modified_at <= now() then a.modified_at end,
                 case when meta.versions > 1 then meta.last_version end,feed.revised),
        feed.previous
      from desk a
      left join newsroom_agenda.mentions feed on a.source_code='abola' and feed.source='abola'
         and substring(feed.url from '-([0-9]{19})$')=a.story
      cross join lateral (
        select coalesce((array_agg(v.precision_key order by v.extracted_at desc))[1],'') as precision_key,
          count(*) as versions, max(v.extracted_at) as last_version
        from (select s.source_metadata->>'publishedAtPrecision' as precision_key,s.extracted_at
              from public.newsroom_article_snapshots s where s.article_id = a.id
              order by s.extracted_at desc limit 2) v
      ) meta
      -- A rejected or failed manual article must not reappear via XML.
      where a.processing_status in ('detected','normalized','ready_for_review')
        and (p_view <> 'current' or a.published_at between cutoff and now()
             or feed.published between cutoff and now())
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
      'at', now(), 'view', p_view, 'minutes', p_minutes, 'enabled', s.enabled, 'coversEnabled',true,
      'status', (select coalesce(jsonb_object_agg(k, v - array['digest','etag','modified','failures','count']), '{}')
                   from jsonb_each(s.progress) e(k,v)),
      'truncated', (select count(*) > 600 from limited),
      'articles', (select coalesce(jsonb_agg(item),'[]') from compact)
    ) from newsroom_agenda.state s;
end $$;

revoke all on function public.newsroom_agenda_read_v2(text,integer,text[]) from public,anon,authenticated;
grant execute on function public.newsroom_agenda_read_v2(text,integer,text[]) to service_role;

commit;
