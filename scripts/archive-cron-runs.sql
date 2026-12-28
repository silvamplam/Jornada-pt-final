-- Manual maintenance only. Never run from a deployment or an editorial request.
-- Default is a read-only estimate of the next batch. After approval, set
-- jornada.approved_cron_archive to '14d-30d' on this maintenance session.
-- Keep successful runs for 14 days and failed runs for 30. No commands,
-- URLs, tokens, response bodies or return messages are copied.
begin;
set local lock_timeout = '150ms';
set local statement_timeout = '2s';
do $block$
declare n integer;
begin
  if not pg_try_advisory_xact_lock(1637098421, 20261229) then
    raise exception 'Another maintenance batch is running';
  end if;
  if exists (
    select 1 from public.matches
    where status in ('live', 'halftime')
       or (status='scheduled' and kickoff_at between now() - interval '4 hours' and now() + interval '2 hours')
       or (status='finished' and kickoff_at > now() - interval '4 hours')
  ) then raise exception 'Maintenance deferred during match coverage'; end if;
  if current_setting('jornada.approved_cron_archive',true) is distinct from '14d-30d' then
    select count(*) into n from (
      select 1 from cron.job_run_details
      where (status='succeeded' and end_time < now()-interval '14 days')
         or (status='failed' and end_time < now()-interval '30 days')
      limit 200
    ) q;
    raise notice 'Preview only. Eligible in this batch: %', n;
    return;
  end if;

  create table if not exists jornada_private.cron_run_archive (
    runid bigint primary key, jobid bigint not null, status text not null,
    start_time timestamptz, end_time timestamptz not null
  );
  alter table jornada_private.cron_run_archive enable row level security;
  revoke all on jornada_private.cron_run_archive from public, anon, authenticated, service_role;
  with batch as materialized (
    select runid, jobid, status, start_time, end_time from cron.job_run_details
    where (status='succeeded' and end_time < now()-interval '14 days')
       or (status='failed' and end_time < now()-interval '30 days')
    order by runid limit 200 for update skip locked
  ), archived as (
    insert into jornada_private.cron_run_archive(runid,jobid,status,start_time,end_time)
    select runid,jobid,status,start_time,end_time from batch
    on conflict do nothing returning runid
  )
  delete from cron.job_run_details d using archived a where d.runid=a.runid;
  get diagnostics n = row_count;
  raise notice 'Archived run identifiers, timestamps and status for % completed rows', n;
end;
$block$;
commit;
