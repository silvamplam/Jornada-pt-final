begin;

-- Keep the singleton predicate explicit in each write. PostgREST sessions with
-- safeupdate reject unqualified updates, even on a table limited to one row.
create or replace function newsroom_agenda.configure(active boolean) returns boolean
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
  update newsroom_agenda.state set enabled = active, ticket = null, expires = null where singleton = true;
  return active;
end $$;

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
    returning s.lease,s.progress;
end $$;

commit;
