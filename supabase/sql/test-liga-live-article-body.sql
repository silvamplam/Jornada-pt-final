-- Only for the empty, isolated PostgreSQL replay. No HTTP, production or Storage.
begin;
do $$ begin
  if current_database()<>'jornada_migration_replay' or current_setting('jornada.replay',true) is distinct from 'on'
    then raise exception 'isolated replay required'; end if;
end $$;
create schema storage;
create table storage.objects(bucket_id text,name text,metadata jsonb);
grant usage on schema storage to service_role;
grant select,update on storage.objects to service_role;

do $$
declare
  competition uuid := gen_random_uuid();
  season uuid := gen_random_uuid();
  round_id uuid := gen_random_uuid();
  home uuid := gen_random_uuid();
  away uuid := gen_random_uuid();
  fixture uuid := gen_random_uuid();
  story uuid := gen_random_uuid();
  bank uuid;
  reaction uuid := gen_random_uuid();
  second_bank uuid;
  start_at timestamptz := now()+interval '30 minutes';
  origin text := 'https://local.invalid/storage/v1/object/public/editorial-images/';
  page text := 'https://www.abola.pt/futebol/jogo/rio-ave-benfica-11216383/liveblog';
  src text;
  asset text;
  digest text;
  snapshot jsonb;
  accepted boolean;
  article public.editorial_articles%rowtype;
  prev_version timestamptz;
  version_no int;
  base text;
  record_url text;
  direct text:='DIRETO | Rio Ave-Benfica';
  para text:='Aos 15 minutos, o avançado rematou ao poste.';
  marker text:='Lance do jogo. Fotografia via Record.';
begin
  if has_table_privilege('anon','public.liga_match_photos','SELECT')
    or has_function_privilege('authenticated','public.liga_reader_links_v3(uuid[])','execute')
    or has_function_privilege('authenticated','public.liga_reader_links_v4(uuid[])','execute')
    or has_function_privilege('authenticated','public.liga_reader_links_v5(uuid[])','execute')
    or has_function_privilege('anon','public.liga_goal_clips_v1(uuid,timestamptz,int,int,jsonb,jsonb)','execute')
    or has_function_privilege('anon','public.liga_reader_links_v4(uuid[])','execute')
    or not has_function_privilege('service_role','public.liga_reader_links_v4(uuid[])','execute')
    or has_function_privilege('anon','public.liga_write_body_v1(uuid,uuid,timestamptz,bigint,text,integer,integer,uuid,text,timestamptz,text,integer,jsonb,text,text,text,jsonb)','execute')
    or has_function_privilege('anon','public.liga_photo_targets_v1(uuid,uuid)','execute')
    then raise exception 'unexpected public grant'; end if;
  insert into public.competitions(id,name,slug) values(competition,'Liga Portugal','liga-portugal');
  insert into public.seasons(id,label,competition_id) values(season,'2026/27',competition);
  insert into public.matchdays(id,season_id,label,number) values(round_id,season,'J15',15);
  insert into public.teams(id,name,short_name,slug)
    values(home,'Rio Ave','RIO','rio-ave'),(away,'Benfica','BEN','benfica');
  insert into public.matches(id,season_id,competition_id,matchday_id,home_team_id,away_team_id,
    manual_override,status,kickoff_at) values(fixture,season,competition,round_id,home,away,true,'scheduled',start_at);
  for n in 0..3 loop
    digest := repeat(n::text,64);
    asset := 'editorial/sha256/'||digest||'.jpg';
    insert into public.editorial_image_assets(public_url,storage_path,sha256,byte_size,content_type)
      values(origin||asset,asset,digest,1000,'image/jpeg');
    insert into storage.objects values('editorial-images',asset,'{"size":1000,"mimetype":"image/jpeg"}');
    insert into storage.objects select 'editorial-images','previews/v1/'||asset||'/w'||w||'.webp',
      '{"size":300,"mimetype":"image/webp"}' from unnest(array[320,640,960,1280]) w;
  end loop;
  insert into public.editorial_articles(id,slug,title,body,label,image_url,image_caption,status,scope,competition_id,
    season_id,matchday_id,published_at)
    values(story,'teste-fotos','Antevisão do jogo','Texto da redação','1ª LIGA | Rio Ave-Benfica',
    origin||'editorial/sha256/'||repeat('0',64)||'.jpg','Treinador','published','matchday',competition,season,round_id,now()-interval '1 day');
  select id into bank from public.matchday_editorial_bank_items where matchday_id=round_id and source_id=story::text;
  if bank is null then
    insert into public.matchday_editorial_bank_items(matchday_id,source_type,source_id,title)
      values(round_id,'editorial_article',story::text,'Antevisão do jogo') returning id into bank;
  end if;
  insert into public.matchday_live_layout_placements(matchday_id,placement_type,bank_item_id,slot_position)
    values(round_id,'opening',bank,1);
  insert into public.editorial_articles(id,slug,title,body,label,image_url,image_caption,status,scope,competition_id,
    season_id,matchday_id,published_at)
    values(reaction,'teste-reacao','Reação de um treinador','Texto da redação','REAÇÕES | Outro jogo',
    origin||'editorial/sha256/'||repeat('0',64)||'.jpg','Treinador','published','matchday',competition,season,round_id,now());
  select id into second_bank from public.matchday_editorial_bank_items where matchday_id=round_id and source_id=reaction::text;
  if second_bank is null then
    insert into public.matchday_editorial_bank_items(matchday_id,source_type,source_id,title)
      values(round_id,'editorial_article',reaction::text,'Reação de um treinador') returning id into second_bank;
  end if;
  set local role service_role;
  select * into strict article from public.editorial_articles where id=story;
  if exists(select from public.liga_desk_fixtures_v3() f where f.id=fixture and f.archive is not null)
    then raise exception 'early search'; end if;
  select r.published,r.archive into strict accepted,snapshot
    from public.liga_lineups_v2(fixture,round_id,start_at,0,7,story,article.label,article.updated_at,
      jsonb_build_object('label','ONZES | Rio Ave-Benfica','title','Os onzes de Rio Ave e Benfica',
        'subtitle','As duas equipas da Liga','lineups',repeat('Equipa titular ',10)),
      jsonb_build_object('home',array(select generate_series(1,11)),'away',array(select generate_series(12,22)))) r;
  if not accepted or snapshot->0->>'label' is distinct from 'ONZES | Rio Ave-Benfica'
    or snapshot->0->>'caption' not like 'Fotografia de arquivo.%' then raise exception 'missing receipt %',snapshot; end if;
  -- Real service role and publications, including the first 0-0 with no
  -- clock change, a goal, conflicting edits, a withdrawal and the whistle.
  start_at:=now()-interval '110 minutes';
  update public.matches set kickoff_at=start_at where id=fixture returning live_revision into version_no;
  select * into strict article from public.editorial_articles where id=story;
  base:=article.body;
  select r.live_revision,r.edited into strict version_no,prev_version
    from public.liga_score_copy_v1(fixture,round_id,start_at,version_no,'scheduled',
      '{"status":"live","home_score":0,"away_score":0,"is_clock_running":true}',story,
      article.label,article.updated_at,direct,'Jogo em curso','Início do jogo') r;
  -- Simulated player payload tests the publication and stale-write guards only.
  perform public.liga_goal_clips_v1(fixture,start_at,0,0,'[]','[{"id":"test"}]');
  perform public.liga_goal_clips_v1(fixture,start_at,0,0,'[]','[{"id":"stale"}]');
  perform public.liga_goal_clips_v1(fixture,start_at,0,1,'[{"id":"test"}]','[]');
  if not exists(select from public.liga_reader_links_v5(array[fixture]) r where r.goal_clips->0->>'id'='test')
    or not exists(select from public.liga_desk_fixtures_v3() f where f.id=fixture and f.coverage->'clips'->0->>'id'='test')
    then raise exception 'missing or stale clips'; end if;
  -- Replacing a secondary slot must not cancel the projection. A deliberate
  -- change to the headline, or moving the live article, still overrides it.
  reset role;
  update public.matchday_live_layout_placements set slot_position=3 where bank_item_id=bank;
  update public.liga_match_coverage set nominated_at=clock_timestamp() where match_id=fixture;
  insert into public.matchday_live_layout_placements(matchday_id,placement_type,bank_item_id,slot_position,updated_at)
    values(round_id,'opening',second_bank,2,clock_timestamp()+interval '1 second');
  select * into strict article from public.editorial_articles where id=story;
  if public.liga_opening_time(article) is distinct from start_at then raise exception 'other slot evicted live lead'; end if;
  update public.matches set status='halftime' where id=fixture;
  if public.liga_opening_time(article) is distinct from start_at then raise exception 'interval evicted live lead'; end if;
  update public.matchday_live_layout_placements set slot_position=1,updated_at=clock_timestamp()+interval '2 seconds' where bank_item_id=second_bank;
  if public.liga_opening_time(article) is not null then raise exception 'overrode a new lead'; end if;
  delete from public.matchday_live_layout_placements where bank_item_id=second_bank;
  update public.matchday_live_layout_placements set slot_position=2,updated_at=clock_timestamp()+interval '3 seconds' where bank_item_id=bank;
  if public.liga_opening_time(article) is not null then raise exception 'overrode deliberate move'; end if;
  update public.matches set status='live' where id=fixture returning live_revision into version_no;
  set local role service_role;
  select r.edited,r.heading into strict prev_version,accepted
    from public.liga_write_body_v1(fixture,round_id,start_at,version_no,'live',0,0,story,direct,
      prev_version,'123456',11500,'["155"]',para,'Bola no poste','O remate saiu ao poste.',null) r;
  if not accepted or not exists(select from public.editorial_articles where id=story and
    body=para||E'\n\n'||base and title='Bola no poste' and published_at=article.published_at)
    or not exists(select from public.liga_reader_links_v3(array[fixture]) r where r.body_at is not null
      and r.live_copy->>'title'='Bola no poste' and r.live_copy->>'home_score'='0')
    or not exists(select from public.liga_desk_fixtures_v3() f where f.id=fixture
      and f.coverage->>'bodyHash'=encode(sha256(convert_to(para||E'\n\n','UTF8')),'hex')
      and f.coverage->>'squad'=repeat('Equipa titular ',10)
      and f.coverage->>'bodyBlocked'='false') then raise exception 'missing body or heading'; end if;
  if exists(select from public.liga_write_body_v1(fixture,round_id,start_at,version_no,'live',0,0,story,direct,
      prev_version,'123456',12000,'["155"]',para,null,null,null))
    or exists(select from public.liga_write_body_v1(fixture,round_id,start_at,version_no,'live',0,0,story,direct,
      prev_version,'123456',11400,'["155"]',para||' velho',null,null,null))
    or exists(select from public.liga_write_body_v1(fixture,round_id,start_at,version_no,'live',0,1,story,direct,
      prev_version,'123456',12000,'["155"]',para||' falso',null,null,null))
    or exists(select from public.liga_write_body_v1(fixture,round_id,start_at,version_no,'live',0,0,story,direct,
      prev_version-interval '1 second','123456',12000,'["155"]',para||' conflito',null,null,null))
    then raise exception 'duplicate or stale version'; end if;
  update public.editorial_articles set body='Redação'||body where id=story returning updated_at into prev_version;
  if exists(select from public.liga_write_body_v1(fixture,round_id,start_at,version_no,'live',0,0,story,direct,
      prev_version,'123456',12100,'["210"]',para||' novo',null,null,null)) then raise exception 'manual body'; end if;
  update public.editorial_articles set body=para||E'\n\n'||base,title='Edição manual'
    where id=story returning updated_at into prev_version;
  select r.edited,r.heading into strict prev_version,accepted from public.liga_write_body_v1(
    fixture,round_id,start_at,version_no,'live',0,0,story,direct,prev_version,'123456',12100,
    '["210"]',para||' novo','Novo título','Outro lance',null) r;
  if accepted or not exists(select from public.editorial_articles where id=story and title='Edição manual')
    then raise exception 'manual title'; end if;
  select r.live_revision,r.edited into strict version_no,prev_version
    from public.liga_score_copy_v1(fixture,round_id,start_at,version_no,'live',
      '{"home_score":1}',story,direct,prev_version,direct,'Rio Ave marca','O Rio Ave marcou.') r;
  select r.edited,r.heading into strict prev_version,accepted from public.liga_write_body_v1(
    fixture,round_id,start_at,version_no,'live',1,0,story,direct,prev_version,'123456',12400,
    '["240"]','O avançado fez o 1-0 aos 24 minutos.','Remate certeiro','A bola entrou.',
    '{"id":"240","name":"Defesa"}') r;
  if not accepted then raise exception 'goal'; end if;
  if exists(select from public.liga_write_body_v1(fixture,round_id,start_at,version_no,'live',1,0,story,direct,
      prev_version,'123456',12400,'["240","bike:invalid"]','Uma tentativa sem prova.',null,null,null))
    then raise exception 'bad technique'; end if;
  perform public.liga_write_body_v1(fixture,round_id,start_at,version_no,'live',1,0,story,direct,
    prev_version,'123456',12400,'["240","bike:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"]','O avançado fez o 1-0 aos 24 minutos.',null,null,null);
  if not exists(select from public.liga_desk_fixtures_v3() f where f.id=fixture
    and f.coverage->'techniques' ? 'bike:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa') then raise exception 'technique not retained'; end if;
  select r.live_revision,r.edited into strict version_no,prev_version
    from public.liga_score_copy_v1(fixture,round_id,start_at,version_no,'live',
      '{"home_score":0}',story,direct,prev_version,direct,'Sem golos','Voltou o empate.') r;
  if not exists(select from public.editorial_articles where id=story and body=base)
    or exists(select from public.liga_match_coverage where match_id=fixture and (live_body is not null or live_fault is not null or live_keys is not null))
    then raise exception 'goal not withdrawn'; end if;
  select r.edited into strict prev_version from public.liga_write_body_v1(fixture,round_id,start_at,
    version_no,'live',0,0,story,direct,prev_version,'123456',12500,'["155"]',para,null,null,null) r;

  -- Verify the second source, without making requests or storing any photo.
  -- If this test straddles midnight keep the image and fixture on one day.
  if start_at at time zone 'Europe/Lisbon' >= date_trunc('day',now() at time zone 'Europe/Lisbon') then
    digest := repeat('1',64);
    asset := origin||'editorial/sha256/'||digest||'.jpg';
    record_url:='https://www.record.pt/jogos-em-direto/123456/rio-ave-vs-benfica';
    src:='https://cdn.record.pt/images/'||to_char(start_at at time zone 'Europe/Lisbon','YYYY-MM')||
      '/img_1280x720uu'||to_char(start_at at time zone 'Europe/Lisbon','YYYY-MM-DD-HH24-MI-SS')||'-1234567.jpg';
    select * into strict article from public.editorial_articles where id=story;
    insert into public.editorial_image_decisions(decision_key,source_url,state,image)
      values('liga-photo:'||fixture||':'||split_part(split_part(src,'/',6),'.',1),src,'ready',
        jsonb_build_object('publicUrl',asset,'sha256',digest));
    select published into strict accepted from public.liga_publish_photo_v2(fixture,round_id,story,direct,
      prev_version,article.image_url,article.image_caption,asset,src,marker,digest,start_at,'play',page);
    if accepted then raise exception 'mixed domains'; end if;
    select published into strict accepted from public.liga_publish_photo_v2(fixture,round_id,story,direct,
      prev_version,article.image_url,article.image_caption,asset,src,marker,digest,start_at,'play',record_url);
    if not accepted or public.liga_photo_targets_v1(fixture,round_id) is not null then raise exception 'new photo'; end if;
  end if;
  select * into strict article from public.editorial_articles where id=story;
  select linked into strict accepted from public.liga_event_v1(fixture,round_id,start_at,version_no,'live',
    '{"status":"finished","home_score":0,"away_score":0,"is_clock_running":false}',story,direct,article.updated_at,'Rio Ave 0-0 Benfica',
    'Jogo sem golos','Empate final',false,'O jogo da Liga terminou sem golos neste encontro de teste. Crónica provisória em atualização.');
  if not accepted or not exists(select from public.editorial_articles where id=story
    and right(body,length(base))=base and strpos(body,para)=0) or not exists(
      select from public.liga_reader_links_v3(array[fixture]) where live_copy is null and body_at is null)
      then raise exception 'provisional report'; end if;
  if exists(select from public.liga_reader_links_v5(array[fixture]) r where r.goal_clips is not null)
    then raise exception 'clips after full time'; end if;
  if not exists (select from public.liga_reader_links_v4(array[fixture]) r
      where r.match_id=fixture and r.report_at is not null and r.report_pending and r.live_copy is null)
    then raise exception 'not watching provisional report'; end if;
  select * into strict article from public.editorial_articles where id=story;
  if public.liga_opening_time(article) is not null then raise exception 'report overrode deliberate move'; end if;
  -- Restore the saved third slot as it was before the nomination. At
  -- full time the same article should remain the public lead.
  reset role;
  update public.matchday_live_layout_placements set slot_position=3,updated_at=now()-interval '1 minute'
    where bank_item_id=bank;
  set local role service_role;
  if public.liga_opening_time(article) is distinct from start_at then raise exception 'whistle evicted lead'; end if;
  update public.editorial_articles set body='Crónica revista com as oportunidades de ambas as equipas.',
    updated_at=clock_timestamp() where id=story returning updated_at into prev_version;
  if not exists(select from public.liga_reader_links_v4(array[fixture]) r
      join public.editorial_articles a on a.id=story and a.slug=r.chronicle
      where r.report_pending is false and r.report_at=prev_version)
    then raise exception 'final report revision not delivered'; end if;
  select * into strict article from public.editorial_articles where id=story;
  if public.liga_opening_time(article) is distinct from start_at then raise exception 'revision evicted lead'; end if;
  update public.editorial_articles set status='draft' where id=story;
  select * into strict article from public.editorial_articles where id=story;
  if public.liga_opening_time(article) is not null then raise exception 'draft report retained lead'; end if;
  if exists(select from public.liga_reader_links_v4(array[fixture]) r
      where r.report_pending is not null or r.report_at is not null or r.chronicle is not null)
    then raise exception 'draft report disclosed'; end if;
end $$;
rollback;
