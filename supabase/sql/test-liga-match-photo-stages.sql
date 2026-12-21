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
  start_at timestamptz := now()+interval '30 minutes';
  origin text := 'https://local.invalid/storage/v1/object/public/editorial-images/';
  page text := 'https://www.abola.pt/futebol/jogo/rio-ave-benfica-11216383/liveblog';
  src text;
  asset text;
  media text;
  digest text;
  new_caption text;
  snapshot jsonb;
  accepted boolean;
  article public.editorial_articles%rowtype;
  prev_version timestamptz;
  version_no int;
  phase text;
begin
  if has_table_privilege('anon','public.liga_match_photos','SELECT')
    or has_function_privilege('authenticated','public.liga_reader_links_v2(uuid[])','execute')
    or has_function_privilege('anon','public.liga_photo_targets_v1(uuid,uuid)','execute')
    then raise exception 'unexpected public grant'; end if;
  insert into public.competitions(id,name,slug) values(competition,'Liga Portugal','liga-portugal');
  insert into public.seasons(id,label,competition_id) values(season,'2026/27',competition);
  insert into public.matchdays(id,season_id,label,number) values(round_id,season,'J15',15);
  insert into public.teams(id,name,short_name,slug)
    values(home,'Rio Ave','RIO','rio-ave'),(away,'Benfica','BEN','benfica');
  insert into public.matches(id,season_id,competition_id,matchday_id,home_team_id,away_team_id,
    manual_override,status,kickoff_at) values(fixture,season,competition,round_id,home,away,true,'scheduled',start_at);
  for n in 0..4 loop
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
  for n in 1..4 loop
    phase := (array['arrival','warmup','play','play'])[n];
    if n=4 then
      -- A later cycle still sees the same 0-0 and an untouched photo.
      update public.liga_match_photos set published_at=now()-interval '30 seconds' where match_id=fixture;
      snapshot:=public.liga_photo_targets_v1(fixture,round_id);
      if snapshot->0->>'capturedAt' is distinct from '2026-12-20T20:39:00.000Z'
        or snapshot->0->>'stage' is distinct from 'play' or snapshot->0->>'after' is null
        then raise exception 'missing repeat target'; end if;
    end if;
    digest := repeat(n::text,64);
    media := gen_random_uuid()::text;
    asset := origin||'editorial/sha256/'||digest||'.jpg';
    new_caption := 'Fotografia confirmada da fase '||phase||'.';
    select * into strict article from public.editorial_articles where id=story;
    src := 'https://sportal365images.com/process/smp-images-production/abola.pt/'||
      to_char((case when n=3 then now()-interval '1 minute' else start_at end) at time zone 'Europe/Lisbon','DDMMYYYY')||'/'||media||'.jpg';
    insert into public.editorial_image_decisions(decision_key,source_url,state,image)
      values('liga-photo:'||fixture||':'||media||case when n=4 then ':iptc2' else '' end,src,'ready',
        jsonb_build_object('publicUrl',asset,'sha256',digest,'capturedAt',
          case when n=3 then '2026-12-20T20:39:00.000Z' else '2026-12-20T20:40:00.000Z' end));
    if n<4 then
      select published into accepted from public.liga_publish_photo_v2(fixture,round_id,story,article.label,article.updated_at,
        article.image_url,article.image_caption,asset,src,new_caption,digest,start_at,'play',page);
      if accepted then raise exception 'action before kick-off'; end if;
    end if;
    if n=3 then
      start_at:=now()-interval '1 minute';
      update public.matches set status='live',kickoff_at=start_at,is_clock_running=true,home_score=0,away_score=0 where id=fixture;
      update public.editorial_articles set label='DIRETO | Rio Ave-Benfica' where id=story returning * into article;
    end if;
    if n>=2 then
      select published into accepted from public.liga_publish_photo_v2(fixture,round_id,story,article.label,article.updated_at,
        article.image_url,article.image_caption,asset,src,new_caption,digest,start_at,'arrival',page);
      if accepted then raise exception 'regression'; end if;
      update public.editorial_articles set image_caption='Escolha da redação' where id=story;
      if public.liga_photo_targets_v1(fixture,round_id) is not null then raise exception 'lost manual edit'; end if;
      update public.editorial_articles set image_caption=article.image_caption where id=story;
    end if;
    select live_revision into version_no from public.matches where id=fixture;
    prev_version := article.updated_at-interval '1 second';
    select published into accepted from public.liga_publish_photo_v2(fixture,round_id,story,article.label,prev_version,
      article.image_url,article.image_caption,asset,src,new_caption,digest,start_at,phase,page);
    if accepted then raise exception 'stale version'; end if;
    select published into strict accepted from public.liga_publish_photo_v2(fixture,round_id,story,article.label,article.updated_at,
      article.image_url,article.image_caption,asset,src,new_caption,digest,start_at,phase,page);
    if not accepted then raise exception 'stage failed %',phase; end if;
    if not exists(select from public.liga_reader_links_v2(array[fixture]) where photo_stage=phase and photo_at is not null)
      or not exists(select from public.editorial_articles a where a.id=story and a.image_url=asset
        and a.image_caption=new_caption and a.body=article.body and a.published_at=article.published_at and a.slug=article.slug)
      or (select live_revision from public.matches where id=fixture)<>version_no then raise exception 'wrong receipt %',phase; end if;
    snapshot := public.liga_photo_targets_v1(fixture,round_id);
    if n<3 and (snapshot->0->>'stage' is distinct from phase or not (snapshot->0->'seen' ? media))
      then raise exception 'missing intermediate state %',phase; end if;
    if n>=3 and snapshot is not null then raise exception 'same transaction cannot republish'; end if;
  end loop;
  if (select count(*) from public.editorial_image_replacement_promotions where article_id=story)<>4
    then raise exception 'audit'; end if;
end $$;
rollback;
