begin;

-- Metadata only. Separate from the manual article import and its cron credentials.
create schema newsroom_agenda;
revoke all on schema newsroom_agenda from public, anon, authenticated;
grant usage on schema newsroom_agenda to service_role;

create table newsroom_agenda.state (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false,
  ticket bytea, expires timestamptz, lease uuid, lease_until timestamptz,
  progress jsonb not null default '{}'
);
insert into newsroom_agenda.state default values;

create table newsroom_agenda.mentions (
  source text not null check(source in ('rtp','noticias','bolanarede','visao','f365','bancada','as','bbc')),
  url text not null check (url like 'https://%' and octet_length(url) <= 1500),
  title text not null check (length(title) between 1 and 420),
  published timestamptz, first_seen timestamptz not null, revised timestamptz, previous text,
  primary key (source, url)
);
alter table newsroom_agenda.state enable row level security;
alter table newsroom_agenda.mentions enable row level security;
revoke all on all tables in schema newsroom_agenda from public, anon, authenticated, service_role;
grant select, update on newsroom_agenda.state to service_role;
grant select, insert, update, delete on newsroom_agenda.mentions to service_role;

-- Called only by the owner from pg_cron. A ticket is purpose-specific and single-use.
create function newsroom_agenda.dispatch() returns void
language plpgsql security invoker set search_path = '' as $$
declare
  secret text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  update newsroom_agenda.state
    set ticket = sha256(convert_to(secret,'UTF8')), expires = now() + interval '90 seconds'
    where enabled and (lease_until is null or lease_until < now());
  if found then
    perform net.http_post(
      url := 'https://jornada.pt/api/cron/redacao-automatica/agenda',
      headers := '{"Content-Type":"application/json"}'::jsonb,
      body := jsonb_build_object('token',secret), timeout_milliseconds := 55000
    );
  end if;
end $$;

-- Only the job owner can manage its job. No schedule is installed by the migration.
create function newsroom_agenda.configure(active boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare job bigint;
begin
  if active is null then raise exception 'missing mode'; end if;
  perform 1 from newsroom_agenda.state for update;
  select jobid into job from cron.job where jobname = 'jornada-media-agenda-v1' and username = current_user;
  if active and job is null then
    perform cron.schedule('jornada-media-agenda-v1', '*/5 * * * *', 'select newsroom_agenda.dispatch()');
  elsif not active and job is not null then
    perform cron.unschedule(job);
  end if;
  update newsroom_agenda.state set enabled = active, ticket = null, expires = null;
  return active;
end $$;
revoke all on all functions in schema newsroom_agenda from public, anon, authenticated, service_role;
grant execute on function newsroom_agenda.configure(boolean) to service_role;

create function public.newsroom_agenda_configure_v1(p_enabled boolean)
returns table(enabled boolean) language sql security invoker set search_path = '' as $$
  select newsroom_agenda.configure(p_enabled);
$$;

-- A manual request (null) is restricted to the service role. Automatic callers
-- always send a non-empty validated token, including when a job was just paused.
create function public.newsroom_agenda_claim_v1(p_token text)
returns table(lease uuid, progress jsonb) language plpgsql security invoker set search_path = '' as $$
declare state_row newsroom_agenda.state;
begin
  select * into state_row from newsroom_agenda.state for update;
  if p_token is not null then
    if not state_row.enabled or state_row.expires is null or state_row.expires <= now()
      or state_row.ticket is distinct from sha256(convert_to(p_token,'UTF8')) then return; end if;
    update newsroom_agenda.state set ticket = null, expires = null;
  end if;
  if state_row.lease_until > now() then
    return query select null::uuid, '{}'::jsonb;
    return;
  end if;
  return query update newsroom_agenda.state s
    set lease = gen_random_uuid(), lease_until = now() + interval '75 seconds'
    returning s.lease,s.progress;
end $$;

create function public.newsroom_agenda_finish_v1(p_lease uuid, p_progress jsonb, p_rows jsonb)
returns table(changed integer) language plpgsql security invoker set search_path = '' as $$
declare affected integer;
begin
  update newsroom_agenda.state set progress = p_progress, lease = null, lease_until = null
    where lease = p_lease and lease_until > now();
  if not found then return; end if;

  insert into newsroom_agenda.mentions as m (source,url,title,published,first_seen,revised)
  select r.source,r.url,r.title,r.published,now(),r.updated
    from jsonb_to_recordset(p_rows) r(source text,url text,title text,published timestamptz,updated timestamptz)
    where (r.published is null or r.published <= now()) and (r.updated is null or r.updated <= now())
  on conflict (source,url) do update set
    -- Moving an old URL to the top of a channel must never refresh its original date.
    published = least(m.published, excluded.published),
    previous = case when m.title <> excluded.title then m.title else m.previous end,
    revised = case when m.title <> excluded.title then now() else greatest(m.revised,excluded.revised) end,
    title = excluded.title
  where m.title <> excluded.title
    or least(m.published,excluded.published) is distinct from m.published
    or greatest(m.revised,excluded.revised) is distinct from m.revised;
  get diagnostics affected = row_count;
  delete from newsroom_agenda.mentions
    where greatest(published,first_seen,revised) < now() - interval '72 hours';
  return query select affected;
end $$;

-- The cut is applied in SQL. Context is not transferred by the default request.
create function public.newsroom_agenda_read_v1(p_view text, p_minutes integer)
returns table(snapshot jsonb) language plpgsql stable security invoker set search_path = '' as $$
declare
  cutoff timestamptz := now() - make_interval(mins => p_minutes);
  horizon timestamptz := now() - interval '48 hours';
begin
  if p_view is null or p_view not in ('current','context','edits')
    or p_minutes is null or p_minutes not in (15,60,180,360) then raise exception 'invalid window'; end if;
  return query
    with candidates as (
      select m.source,m.url,m.title,m.published,m.first_seen,m.revised,m.previous
        from newsroom_agenda.mentions m
      union all
      select a.source_code,a.normalized_url,left(a.title,420),
        case when meta.precision_key <> 'date' then a.published_at end,
        a.first_detected_at,
        greatest(case when a.modified_at > a.published_at and a.modified_at <= now() then a.modified_at end,
                 case when meta.versions > 1 then meta.last_version end),
        null::text
      from public.newsroom_articles a
      cross join lateral (
        select coalesce((array_agg(v.precision_key order by v.extracted_at desc))[1],'') as precision_key,
          count(*) as versions, max(v.extracted_at) as last_version
        from (select s.source_metadata->>'publishedAtPrecision' as precision_key,s.extracted_at
              from public.newsroom_article_snapshots s where s.article_id = a.id
              order by s.extracted_at desc limit 2) v
      ) meta
      where a.source_code in ('abola','record') and a.last_detected_at >= horizon
        and a.normalized_url like 'https://%' and a.processing_status = 'ready_for_review'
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
      'at', now(), 'view', p_view, 'minutes', p_minutes, 'enabled', s.enabled,
      'status', (select coalesce(jsonb_object_agg(k, v - array['digest','etag','modified','failures','count']), '{}')
                   from jsonb_each(s.progress) e(k,v)),
      'truncated', (select count(*) > 600 from limited),
      'articles', (select coalesce(jsonb_agg(item),'[]') from compact)
    ) from newsroom_agenda.state s;
end $$;
revoke all on function public.newsroom_agenda_claim_v1(text), public.newsroom_agenda_finish_v1(uuid,jsonb,jsonb),
  public.newsroom_agenda_read_v1(text,integer), public.newsroom_agenda_configure_v1(boolean) from public,anon,authenticated;
grant execute on function public.newsroom_agenda_claim_v1(text), public.newsroom_agenda_finish_v1(uuid,jsonb,jsonb),
  public.newsroom_agenda_read_v1(text,integer), public.newsroom_agenda_configure_v1(boolean) to service_role;
commit;
