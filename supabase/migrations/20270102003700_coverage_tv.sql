begin;
set local lock_timeout = '4s';
set local check_function_bodies = on;

-- Use the existing text fallback when an exact service has no dedicated asset.
-- Never use another channel's logo. No changes to existing catalogue entries.
insert into public.broadcast_channels(name,platform,country)
select v.name,v.platform,'Portugal'
from (values ('DAZN 4','DAZN'),('DAZN 5','DAZN'),('DAZN 6','DAZN'),
  ('Porto Canal','Porto Canal'),('Sporting TV','Sporting TV'),('RTP2','RTP')) as v(name,platform)
where not exists(select from public.broadcast_channels b
  where lower(replace(b.name,' ',''))=lower(replace(v.name,' ','')));

-- Same scope as the desk. A league calendar is not a request for coverage.
create function public.coverage_tv_due_v1(p_hours integer, p_match uuid default null)
returns table(id uuid, league text, kickoff_at timestamptz, coverage_override boolean,
  home_slug text, away_slug text, home_names text[], away_names text[], channel_id uuid, current_channel text)
language sql stable security invoker set search_path='' as $$
  select m.id, c.slug::text, m.kickoff_at, m.coverage_override, h.slug::text, a.slug::text,
    array_remove(array[h.name,h.public_name,h.short_name]::text[],null),
    array_remove(array[a.name,a.public_name,a.short_name]::text[],null),
    m.broadcast_channel_id,b.name::text
  from public.matches m
  join public.competitions c on c.id=m.competition_id and c.is_active
  join public.teams h on h.id=m.home_team_id join public.teams a on a.id=m.away_team_id
  left join public.broadcast_channels b on b.id=m.broadcast_channel_id
  where (p_match is null or m.id=p_match) and m.matchday_id is not null
    and m.status='scheduled' and m.kickoff_at>statement_timestamp()
    and m.kickoff_at<=statement_timestamp()+make_interval(hours=>least(72,greatest(0,p_hours)))
    and m.scheduled_date=(m.kickoff_at at time zone 'Europe/Lisbon')::date
    and (m.broadcast_channel_id is null or lower(replace(b.name,' ','')) in ('sporttv','dazn'))
    and c.slug in ('liga-portugal','liga-portugal-2','premier-league','la-liga','serie-a','bundesliga','ligue-1')
    and coalesce(m.coverage_override, c.slug='liga-portugal' or (c.slug='premier-league' and (
      h.slug in ('arsenal','chelsea','manchester-city','manchester-united') or
      a.slug in ('arsenal','chelsea','manchester-city','manchester-united'))))
$$;

create function public.coverage_tv_batch_v1(p_hours integer, p_match uuid default null)
returns table(fixtures jsonb, channels jsonb)
language sql stable security invoker set search_path='' as $$
  select jsonb_agg(to_jsonb(d) order by d.kickoff_at,d.id),
    (select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',b.name)),'[]'::jsonb)
     from public.broadcast_channels b where b.country='Portugal' or (b.country is null and b.name='Sport TV 7'))
  from public.coverage_tv_due_v1(p_hours,p_match) d having count(*)>0
$$;

-- Compare the original fixture and channel again after the external requests.
-- Refine an operator only to a numbered channel in that family. No other fields change.
create function public.apply_coverage_tv_v1(p_items jsonb)
returns table(id uuid) language sql security invoker set search_path='' as $$
  with input as materialized (
    select x.*,count(*) over(partition by x.id) copies from jsonb_to_recordset(p_items)
      as x(id uuid, league text, kickoff_at timestamptz, coverage_override boolean,
        home_slug text, away_slug text, prior uuid, channel_id uuid, channel_name text)
    where jsonb_array_length(p_items) between 1 and 150
  )
  update public.matches m set broadcast_channel_id=b.id
  from input i join public.coverage_tv_due_v1(72) d on d.id=i.id
    join public.broadcast_channels b on b.id=i.channel_id and b.name=i.channel_name
    join public.teams h on h.slug=i.home_slug join public.teams a on a.slug=i.away_slug
    join public.competitions c on c.slug=i.league
  where m.id=i.id and i.copies=1 and m.status='scheduled' and m.kickoff_at=i.kickoff_at
    and m.kickoff_at>clock_timestamp() and m.competition_id=c.id
    and m.home_team_id=h.id and m.away_team_id=a.id and m.matchday_id is not null
    and m.coverage_override is not distinct from i.coverage_override
    and m.broadcast_channel_id is not distinct from i.prior
    and (b.country='Portugal' or (b.country is null and b.name='Sport TV 7'))
    and lower(replace(b.name,' ','')) not in ('sporttv','dazn')
    and (i.prior is null or lower(replace(b.name,' ','')) ~
      ('^'||lower(replace(d.current_channel,' ',''))||'([1-9]|[+])$'))
  returning m.id
$$;

revoke all on function public.coverage_tv_due_v1(integer,uuid),public.coverage_tv_batch_v1(integer,uuid),
  public.apply_coverage_tv_v1(jsonb) from public,anon,authenticated;
grant execute on function public.coverage_tv_due_v1(integer,uuid),public.coverage_tv_batch_v1(integer,uuid),
  public.apply_coverage_tv_v1(jsonb) to service_role;

-- Reuse the authenticated delivery. No new job or request on public page views.
-- Check 72 h every six hours, 24 h hourly, and imminent games every 15 min.
do $patch$
declare j record; cmd text;
begin
  select jobid,command into strict j from cron.job where jobname='jornada-liga-diretos-resumos-v1';
  if md5(j.command)<>'21075bef8eb80ee30e8a3f9f93011371' then raise exception 'cron command changed'; end if;
  cmd:=replace(j.command,$old$with generated as materialized (
    select encode(extensions.gen_random_bytes(32),'hex') as token
    where $old$,$new$with signals as materialized (
    select case when extract(second from statement_timestamp())<30 and
        mod(extract(minute from statement_timestamp())::integer,15)=7 then
      case when extract(minute from statement_timestamp())<>7 then 3
        when mod(extract(hour from statement_timestamp())::integer,6)=0 then 72 else 24 end
      else 0 end as hours,
      $new$);
  cmd:=replace(cmd,$old$end
  ), stored as ($old$,$new$end as games
  ), pending as materialized (
    select games, case when hours>0 then
      case when exists(select 1 from public.coverage_tv_due_v1(hours)) then hours else 0 end
    else 0 end as television from signals
  ), generated as materialized (
    select encode(extensions.gen_random_bytes(32),'hex') as token,games,television
    from pending where games or television>0
  ), stored as ($new$);
  cmd:=replace(cmd,$old$jsonb_build_object('token',generated.token)$old$,
    $new$jsonb_build_object('token',generated.token,'games',generated.games,'television',generated.television)$new$);
  if md5(cmd)<>'7e9f7a6a6aa6ecf7826ff0a7f618f52a' then raise exception 'cron predicate changed'; end if;
  perform cron.alter_job(j.jobid,command:=cmd);
end $patch$;
notify pgrst,'reload schema';
commit;
