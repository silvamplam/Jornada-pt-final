-- Leave the editorial trigger installed. Only the opted-in, version-checked
-- live RPC can postpone a pure commentary change. Old deployments stay synchronous.
begin;
set local lock_timeout = '200ms';
set local statement_timeout = '4s';

create table jornada_private.live_classification_pending (
  id bigint generated always as identity primary key,
  article_id uuid not null,
  queued_at timestamptz not null default statement_timestamp()
);
alter table jornada_private.live_classification_pending enable row level security;
revoke all on jornada_private.live_classification_pending from public, anon, authenticated, service_role;
revoke all on sequence jornada_private.live_classification_pending_id_seq from public, anon, authenticated, service_role;

create or replace function jornada_private.refresh_automatic_classifications_from_articles_update()
returns trigger language plpgsql volatile security definer set search_path = '' as $function$
declare
  v_source_ids text[];
  v_defer boolean := false;
begin
  -- Only the new live runner sets this header. On absent request metadata,
  -- direct SQL, another RPC or a manual request always classify immediately.
  if current_setting('role',true) = 'service_role'
    and current_setting('request.method',true) = 'POST'
    and current_setting('request.path',true) in ('/rpc/liga_write_body_v1','/rest/v1/rpc/liga_write_body_v1') then
    v_defer := coalesce(nullif(current_setting('request.headers',true),'')::jsonb->>'x-jornada-live-queue' = 'v1',false);
  end if;

  with changed as materialized (
    select coalesce(n.id,o.id) as id, coalesce(v_defer
      and n.id is not null and o.id is not null
      and n.status = 'published' and n.label like 'DIRETO | %'
      and (o.status,o.label,o.title,o.subtitle) is not distinct from (n.status,n.label,n.title,n.subtitle)
      and o.body is distinct from n.body, false) as postpone
    from old_rows o full join new_rows n on n.id = o.id
    where o.id is null or n.id is null
       or (o.label,o.title,o.subtitle,o.body,o.status) is distinct from (n.label,n.title,n.subtitle,n.body,n.status)
  ), enqueued as (
    insert into jornada_private.live_classification_pending(article_id)
    select id from changed where postpone
  )
  select array_agg(id::text order by id) into v_source_ids from changed where not postpone;
  if cardinality(v_source_ids) > 0 then
    perform jornada_private.refresh_matchday_editorial_bank_automatic_classifications(
      p_source_ids => v_source_ids, p_refresh_distribution => true);
  end if;
  return null;
end;
$function$;

-- Drain in its own transaction after the existing live run. An append-only
-- queue keeps the worker from blocking a simultaneous commentary update.
-- New entries survive, and a failed refresh rolls back only this batch.
create schema jornada_live_worker;
revoke all on schema jornada_live_worker from public, anon, authenticated;
grant usage on schema jornada_live_worker to service_role;
create function jornada_live_worker.flush_live_classifications_v1()
returns integer language plpgsql volatile security definer set search_path = '' set lock_timeout = '150ms'
as $function$
declare
  v_sources text[];
begin
  if not pg_try_advisory_xact_lock(1637098421, 20261228) then return 0; end if;
  with batch as (
    select id from jornada_private.live_classification_pending
    order by id limit 120 for update skip locked
  ), taken as (
    delete from jornada_private.live_classification_pending q using batch
    where q.id = batch.id returning q.article_id
  )
  select array_agg(distinct article_id::text) into v_sources from taken;
  if cardinality(v_sources) > 0 then
    -- The existing classifier rereads current published rows and protects
    -- manual and continuity-assisted choices. Never replay a stored body.
    perform jornada_private.refresh_matchday_editorial_bank_automatic_classifications(
      p_source_ids => v_sources, p_refresh_distribution => true);
  end if;
  return coalesce(cardinality(v_sources), 0);
end;
$function$;

create function public.liga_flush_classifications_v1()
returns integer language sql volatile security invoker set search_path = '' set statement_timeout = '4s'
as $function$
  select jornada_live_worker.flush_live_classifications_v1();
$function$;
revoke all on function jornada_live_worker.flush_live_classifications_v1() from public, anon, authenticated;
revoke all on function public.liga_flush_classifications_v1() from public, anon, authenticated;
grant execute on function jornada_live_worker.flush_live_classifications_v1() to service_role;
grant execute on function public.liga_flush_classifications_v1() to service_role;
notify pgrst, 'reload schema';
commit;
