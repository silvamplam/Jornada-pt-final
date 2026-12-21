-- Run only against the isolated migration replay database. No Storage or network.
begin;
do $guard$
begin
  if current_database() <> 'jornada_migration_replay' or current_setting('jornada.replay',true) is distinct from 'on' then
    raise exception 'isolated replay fixture only';
  end if;
end $guard$;
set local session_replication_role = replica;
create function pg_temp.fixture_id(n int) returns uuid language sql immutable as $$
  select ('eeeeeeee-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid
$$;
insert into public.competitions(id,name,slug) values(pg_temp.fixture_id(1),'Fixture','egress-fixture');
insert into public.seasons(id,competition_id,label) values(pg_temp.fixture_id(2),pg_temp.fixture_id(1),'Fixture');
insert into public.matchdays(id,season_id,number,label)
  select pg_temp.fixture_id(100+i), pg_temp.fixture_id(2), i, 'Teste '||i from generate_series(1,15) i;
insert into public.teams(id,name,short_name,slug)
  select pg_temp.fixture_id(200+i),'Equipa '||i,'E'||i,'egress-'||i from generate_series(1,18) i;
insert into public.matches(competition_id, season_id, matchday_id, home_team_id, away_team_id, status,
  scheduled_date, kickoff_at, home_score, away_score)
  select pg_temp.fixture_id(1),pg_temp.fixture_id(2),pg_temp.fixture_id(100+i),pg_temp.fixture_id(200+j),
    pg_temp.fixture_id(210+((i+j)%9)), 'finished',date '2026-08-01'+7*i,
    timestamptz '2026-08-01 19:00:00+00'+ interval '7 days'*i, i%4, j%3
  from generate_series(1,15) i cross join generate_series(1,9) j;
insert into public.matchday_editorial_profile_assignments(matchday_id,profile_key)
  values(pg_temp.fixture_id(115),'liga_portugal_v1');
insert into jornada_private.matchday_live_layout_physical_cutovers(matchday_id,profile_key)
  values(pg_temp.fixture_id(115),'liga_portugal_v1');
insert into public.matchday_live_layout_workspace_settings(matchday_id,faixa_slot_count,latest_zone_placement,
  latest_zone_title,video_module_active,latest_zone_mode)
  values(pg_temp.fixture_id(115),4,'top','Últimas',false,'latest_news');
insert into public.matchday_live_layout_zones(id,matchday_id,public_title,visual_family)
  select pg_temp.fixture_id(300+i),pg_temp.fixture_id(115),'Zona '||i,'six_news' from generate_series(1,4) i;
insert into public.matchday_live_layout_blocks(matchday_id,block_type,zone_id,sort_order)
  select pg_temp.fixture_id(115),'zone',pg_temp.fixture_id(300+i),i from generate_series(1,4) i;
insert into public.matchday_live_layout_blocks(matchday_id,block_type,sort_order) values(pg_temp.fixture_id(115),'latest',5);
insert into public.editorial_articles(id,slug,title,subtitle,image_url,label,status,scope,matchday_id,published_at)
  select pg_temp.fixture_id(10000+i),'egress-fixture-'||i,'Teste de leitura '||i,repeat('Jornada ',12),
    '/foto-'||i||'.jpg','Teste','published','matchday',pg_temp.fixture_id(115),now()
  from generate_series(1,1288) i;
insert into public.matchday_editorial_bank_items(id,matchday_id,source_type,source_id,title,subtitle,image_url,label,link_url,classification_key,classification_source,classified_at)
  select pg_temp.fixture_id(20000+i),a.matchday_id,'editorial_article',a.id::text,a.title,a.subtitle,a.image_url,a.label,'/noticias/'||a.slug,'fc_porto','manual',now()
  from generate_series(1,1288) i join public.editorial_articles a on a.id = pg_temp.fixture_id(10000+i);
insert into public.matchday_live_layout_placements(matchday_id,bank_item_id,placement_type,zone_id,slot_position)
  select pg_temp.fixture_id(115),pg_temp.fixture_id(20000+i),'zone',pg_temp.fixture_id(301+(i-1)/6),(i-1)%6+1
  from generate_series(1,24) i;
set local session_replication_role = origin;
do $acl$
declare
  reader regprocedure;
begin
  foreach reader in array array[
    'public.read_public_layout_v1(uuid,text)'::regprocedure,
    'public.read_classification_matches_v1(uuid,uuid[],text)'::regprocedure,
    'public.read_desk_workspace_v1(uuid,text,text)'::regprocedure,
    'public.read_desk_tracking_v1(uuid,text,text)'::regprocedure,
    'jornada_private.public_layout_projection_v1(uuid)'::regprocedure,
    'jornada_private.egress_response_v1(jsonb,text)'::regprocedure
  ] loop
    assert not has_function_privilege('anon', reader, 'EXECUTE');
    assert not has_function_privilege('authenticated', reader, 'EXECUTE');
    assert has_function_privilege('service_role', reader, 'EXECUTE');
  end loop;
end $acl$;
set local role service_role;

do $test$
declare
  day_id uuid := pg_temp.fixture_id(115);
  season_id uuid := pg_temp.fixture_id(2);
  day_list uuid[] := array(select pg_temp.fixture_id(100+i) from generate_series(1,15) i);
  profile text := 'liga_portugal_v1';
  layout record;
  games record;
  tracking record;
  workspace record;
  previous jsonb;
begin
  select * into strict layout from public.read_public_layout_v1(day_id);
  select * into strict games from public.read_classification_matches_v1(season_id,day_list);
  select * into strict tracking from public.read_desk_tracking_v1(day_id,profile);
  select * into strict workspace from public.read_desk_workspace_v1(day_id,profile);
  select to_jsonb(w) into strict previous from public.read_matchday_live_layout_workspace_v22(day_id,profile) w;
  assert workspace.payload = previous, 'editor workspace changed';
  assert jsonb_array_length(workspace.payload->'bank_items') = 1288;
  assert jsonb_array_length(tracking.payload) = 1288;
  assert jsonb_array_length(tracking.payload->0) = 35;
  assert jsonb_array_length(layout.payload->'bank_items') = 24;
  assert jsonb_array_length(layout.payload->'articles') = 24;
  assert (layout.payload - array['assignments','articles','bank_items']) = (previous - array['state_token','bank_items']);
  assert (select payload->'physical_cutover' from public.read_public_layout_v1(day_list[1])) = 'null'::jsonb;
  assert jsonb_array_length(games.payload->'games') = 135;
  assert jsonb_array_length(games.payload->'teams') = 18;
  assert (select jsonb_array_length(payload->'games') from public.read_classification_matches_v1(season_id,day_list[1:4])) = 36;
  assert (select payload is null from public.read_public_layout_v1(day_id,layout.revision));
  assert (select payload is null from public.read_classification_matches_v1(season_id,day_list,games.revision));
  assert (select payload is null from public.read_desk_tracking_v1(day_id,profile,tracking.revision));
  assert (select payload is null from public.read_desk_workspace_v1(day_id,profile,workspace.revision));
end $test$;
reset role;

do $mutations$
declare
  day_id uuid := pg_temp.fixture_id(115);
  sid uuid := pg_temp.fixture_id(2);
  version_before text;
  score_before text;
begin
  select revision into strict version_before from public.read_public_layout_v1(day_id);
  select revision into strict score_before from public.read_classification_matches_v1(sid,array[day_id]);
  update public.editorial_articles set title = 'Revisão sem colocação' where id = pg_temp.fixture_id(11288);
  assert (select payload is null from public.read_public_layout_v1(day_id,version_before));
  update public.editorial_articles set title = 'Revisão visível' where id = pg_temp.fixture_id(10001);
  assert (select payload->'articles'->0->>'title' = 'Revisão visível' from public.read_public_layout_v1(day_id,version_before));
  update public.matches set home_score = 8 where matchday_id = day_id;
  assert (select payload->'games'->0->>6 = '8' from public.read_classification_matches_v1(sid,array[day_id],score_before));
end $mutations$;
rollback;
