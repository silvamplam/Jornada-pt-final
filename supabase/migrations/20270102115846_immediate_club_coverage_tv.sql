-- A club can enter many round snapshots at once. Wake the existing TV worker
-- with just the affected fixtures, without adding a timer or touching scores.
set local lock_timeout = '3s';
set local check_function_bodies = on;

-- Recheck the selection after commit. Reuse the normal channel catalogue and
-- opt-out rules; the usual single-game case also narrows the underlying query.
create function public.coverage_tv_selection_v1(p_ids uuid[])
returns table(fixtures jsonb, channels jsonb)
language sql stable security invoker set search_path = '' as $$
  select picked.fixtures, b.channels
  from public.coverage_tv_batch_v1(72,case when cardinality(p_ids)=1 then p_ids[1] end) b
  cross join lateral (
    select jsonb_agg(item order by pos) as fixtures
    from jsonb_array_elements(b.fixtures) with ordinality as x(item,pos)
    where (item->>'id')::uuid=any(p_ids)
  ) picked
  where cardinality(p_ids) between 1 and 150 and picked.fixtures is not null
$$;
revoke all on function public.coverage_tv_selection_v1(uuid[]) from public,anon,authenticated;
grant execute on function public.coverage_tv_selection_v1(uuid[]) to service_role;

-- Only the private round writer and migrations can change these rows.
-- INSERT ... ON CONFLICT can fire both statement triggers with empty sets.
create function jornada_coverage.request_club_tv()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  candidates uuid[];
  matches_due uuid[];
  token text;
  first_id integer;
begin
  if not exists (select from tv_new_rounds) then return null; end if;
  if tg_op='UPDATE' then
    select array_agg(m.id) into candidates
    from tv_new_rounds n join tv_old_rounds o using(matchday_id)
    join public.matches m on m.matchday_id=n.matchday_id and m.season_id=n.season_id
    where not (o.teams @> n.teams)
      and m.status='scheduled' and m.kickoff_at>statement_timestamp()
      and m.kickoff_at<=statement_timestamp()+interval '72 hours'
      and ((m.home_team_id=any(n.teams) and not (m.home_team_id=any(o.teams)))
        or (m.away_team_id=any(n.teams) and not (m.away_team_id=any(o.teams))));
  else
    select array_agg(m.id) into candidates
    from tv_new_rounds n join public.matches m on m.matchday_id=n.matchday_id and m.season_id=n.season_id
    where m.status='scheduled' and m.kickoff_at>statement_timestamp()
      and m.kickoff_at<=statement_timestamp()+interval '72 hours'
      and (m.home_team_id=any(n.teams) or m.away_team_id=any(n.teams));
  end if;
  if candidates is null then return null; end if;
  if not exists (select from cron.job where jobname='jornada-liga-diretos-resumos-v1' and active)
    then return null; end if;

  -- Skip manual exclusions, specific channels and unconfirmed schedules.
  select array_agg(distinct d.id order by d.id) into matches_due
  from public.coverage_tv_due_v1(72,case when cardinality(candidates)=1 then candidates[1] end) d
  where d.id=any(candidates);
  if matches_due is null then return null; end if;

  -- pg_net only sends committed requests. Use the same single-use token as
  -- the periodic worker, and its normal 150-game write limit per batch.
  for first_id in 1..cardinality(matches_due) by 150 loop
    token := encode(extensions.gen_random_bytes(32),'hex');
    insert into jornada_private.match_video_summary_automation_tokens(token_hash,expires_at)
    values (encode(extensions.digest(convert_to(token,'UTF8'),'sha256'),'hex'),
      clock_timestamp()+interval '5 minutes');
    perform net.http_post(
      url := 'https://www.jornada.pt/api/cron/jornada/video-summaries',
      headers := jsonb_build_object('Content-Type','application/json'),
      body := jsonb_build_object('token',token,'games',false,'television',72,
        'televisionMatches',matches_due[first_id:first_id+149]),
      timeout_milliseconds := 30000
    );
  end loop;
  return null;
exception when others then
  -- Roll back the token and request, never the newsroom's change. Pending
  -- games remain eligible for the existing periodic checks.
  raise warning 'Club TV lookup deferred to regular checks (SQLSTATE %)',sqlstate;
  return null;
end
$$;
revoke all on function jornada_coverage.request_club_tv() from public,anon,authenticated,service_role;

create trigger coverage_tv_on_round_insert after insert on jornada_coverage.rounds
  referencing new table as tv_new_rounds
  for each statement execute function jornada_coverage.request_club_tv();
create trigger coverage_tv_on_round_update after update on jornada_coverage.rounds
  referencing old table as tv_old_rounds new table as tv_new_rounds
  for each statement execute function jornada_coverage.request_club_tv();

notify pgrst,'reload schema';
