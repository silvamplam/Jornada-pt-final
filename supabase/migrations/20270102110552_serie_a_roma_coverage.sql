-- Add Roma to the permanent Serie A clubs. Keep the three league places,
-- the other competitions and the rest of the deployed ranking logic intact.
set local lock_timeout = '3s';
set local search_path = pg_catalog;

do $migration$
declare
  definition text := pg_get_functiondef('jornada_coverage.refresh_season(uuid)'::regprocedure);
  previous text := $old$('serie-a', array['juventus','inter-de-milao','ac-milan','fiorentina'], 3)$old$;
  revised text := $new$('serie-a', array['juventus','inter-de-milao','ac-milan','fiorentina','as-roma'], 3)$new$;
  roma uuid;
  sid uuid;
begin
  if strpos(definition,previous) > 0 then
    execute replace(definition,previous,revised);
  elsif strpos(definition,revised) = 0 then
    raise exception 'Unexpected Serie A coverage rule';
  end if;

  select id into roma from public.teams where slug='as-roma';
  for sid in
    select s.id from public.seasons s join public.competitions c on c.id=s.competition_id
      where c.slug='serie-a' and c.is_active and (s.is_current or exists (
        select from public.matches m where m.season_id=s.id and m.scheduled_date>=current_date))
    order by s.id
  loop
    if roma is null and exists (select from public.matches where season_id=sid) then
      raise exception 'Missing Roma club in the Serie A calendar';
    end if;
    perform pg_advisory_xact_lock(174009,hashtext(sid::text));

    -- Include the remaining Roma fixture even if another game already locked
    -- this round. Do not recalculate other picks, unlock it or change overrides.
    update jornada_coverage.rounds r set teams=array_append(r.teams,roma)
      where r.season_id=sid and not (roma=any(r.teams))
        and exists (
          select from public.matches m where m.season_id=sid and m.matchday_id=r.matchday_id
            and roma in (m.home_team_id,m.away_team_id)
            and m.status in ('scheduled','live','halftime','postponed')
        );

    if exists (
      select from public.matches m where m.season_id=sid and m.matchday_id is not null
        and roma in (m.home_team_id,m.away_team_id)
        and m.status in ('scheduled','live','halftime','postponed')
        and public.coverage_auto(m) is not true
    ) then
      raise exception 'Incomplete Roma coverage';
    end if;
  end loop;
end $migration$;
