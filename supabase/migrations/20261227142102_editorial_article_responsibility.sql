begin;
set local lock_timeout = '4s';

-- Check the deployed contract at installation time, before attaching a trigger to live writes.
-- These queries resolve column names without reading any article or source rows.
do $preflight$
begin
  perform a.id,a.created_at,a.status,a.published_at,a.title,a.subtitle,a.label,a.body,a.author,
    a.image_caption,a.image_url,a.slug,a.scope,a.matchday_id,a.competition_id,a.season_id,a.newsroom_article_id
    from public.editorial_articles a where false;
  perform p.editorial_article_id,j.sort_order,j.id,n.source_code,n.first_detected_at,snap.extracted_at,snap.source_metadata
    from public.newsroom_editorial_dossier_article_plans p
    join public.newsroom_editorial_dossier_article_plan_sources j on j.article_plan_id=p.id and j.dossier_id=p.dossier_id
    join public.newsroom_editorial_dossier_sources s on s.dossier_id=p.dossier_id and s.id=j.dossier_source_id
    join public.newsroom_articles n on n.id=s.newsroom_article_id
    join public.newsroom_article_snapshots snap on snap.id=s.newsroom_snapshot_id and snap.article_id=n.id
    where false;
  if to_regclass('public.newsroom_editorial_dossier_article_plan_generations') is not null then
    perform g.editorial_article_id,g.provider,g.model,g.generated_body,g.created_at
    from public.newsroom_editorial_dossier_article_plan_generations g where false;
  end if;
end;
$preflight$;

-- The private log has no relationship exposed through the public PostgREST schema.
create schema editorial_responsibility;
revoke all on schema editorial_responsibility from public, anon, authenticated, service_role;
create table editorial_responsibility.activity (
  id bigint generated always as identity primary key,
  article_id uuid not null references public.editorial_articles(id) on delete cascade,
  recorded_at timestamptz not null default clock_timestamp(),
  operation text not null,
  via text not null,
  access_kind text,
  request_id uuid,
  steps jsonb not null default '{}',
  changes jsonb not null default '{}',
  reason text,
  reference text,
  check (jsonb_typeof(steps) = 'object' and jsonb_typeof(changes) = 'object')
);
create index activity_article_idx on editorial_responsibility.activity(article_id, id desc);
alter table editorial_responsibility.activity enable row level security;
revoke all on table editorial_responsibility.activity from public, anon, authenticated, service_role;

-- Store a small window around the first changed character, never a full live report per tick.
create function editorial_responsibility.difference(a text, b text)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  lo int := 0;
  hi int := least(coalesce(length(a),0),coalesce(length(b),0));
  pivot int;
  pos int := 1;
begin
  if greatest(length(a),length(b)) > 180 then
    while lo < hi loop
      pivot := (lo + hi + 1) / 2;
      if left(a,pivot) = left(b,pivot) then lo := pivot; else hi := pivot-1; end if;
    end loop;
    pos := greatest(1,lo - 34);
  end if;
  return jsonb_build_object('before',substr(a,pos,180),'after',substr(b,pos,180),
    'clipped',pos > 1 or greatest(length(a),length(b)) > 180);
end;
$$;

create function editorial_responsibility.log_write()
returns trigger language plpgsql security definer set search_path = '' as $$
<<audit_write>>
declare
  route text := regexp_replace(coalesce(current_setting('request.path',true),''),'^.*/','');
  h text;
  meta jsonb := '{}';
  via text := 'unknown';
  access_kind text;
  req uuid;
  reason text;
  reference text;
  detail jsonb;
  step text;
  stages jsonb := '{}';
  delta jsonb := '{}';
  channel jsonb := '{"actor":"unidentified","evidence":"unknown"}';
  op text;
  is_new boolean := tg_op = 'INSERT';
  published boolean := new.status = 'published' and (is_new or old.status is distinct from new.status);
  written boolean := nullif(btrim(new.body),'') is not null and (is_new or nullif(btrim(old.body),'') is null);
  engine text;
  model text;
begin
  if not is_new then
    if old.title is distinct from new.title then delta := delta || jsonb_build_object('title',editorial_responsibility.difference(old.title,new.title)); end if;
    if old.subtitle is distinct from new.subtitle then delta := delta || jsonb_build_object('subtitle',editorial_responsibility.difference(old.subtitle,new.subtitle)); end if;
    if old.label is distinct from new.label then delta := delta || jsonb_build_object('label',editorial_responsibility.difference(old.label,new.label)); end if;
    if old.body is distinct from new.body then delta := delta || jsonb_build_object('body',editorial_responsibility.difference(old.body,new.body)); end if;
    if old.author is distinct from new.author then delta := delta || jsonb_build_object('author',editorial_responsibility.difference(old.author,new.author)); end if;
    if old.image_caption is distinct from new.image_caption then delta := delta || jsonb_build_object('image_caption',editorial_responsibility.difference(old.image_caption,new.image_caption)); end if;
    if old.image_url is distinct from new.image_url then delta := delta || '{"image_url":{}}'; end if;
    if old.slug is distinct from new.slug then delta := delta || '{"slug":{}}'; end if;
    if old.published_at is distinct from new.published_at then delta := delta || '{"published_at":{}}'; end if;
    if old.status is distinct from new.status then delta := delta || jsonb_build_object('status',editorial_responsibility.difference(old.status,new.status)); end if;
    if (old.scope,old.matchday_id,old.competition_id,old.season_id) is distinct from
       (new.scope,new.matchday_id,new.competition_id,new.season_id) then delta := delta || '{"context":{}}'; end if;
  end if;

  -- A client cannot supply a trusted identity or mark its own declaration as verified.
  -- Decode only the admin server's allowlisted, size-bounded metadata. No raw headers are saved.
  begin
    if current_setting('role', true) = 'service_role' or
       (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'role') = 'service_role' then
      h := nullif(current_setting('request.headers',true),'')::jsonb->>'x-jornada-editorial';
      if length(h) between 1 and 7000 then
        meta := convert_from(decode(h,'base64'),'UTF8')::jsonb;
        req := (meta->>'requestId')::uuid;
      end if;
    end if;
  exception when data_exception then meta := '{}'; req := null;
  end;

  if meta->>'via' in ('editor','batch') then
    via := meta->>'via';
    if meta->>'access' in ('owner','newsroom') then access_kind := meta->>'access'; end if;
    reference := nullif(left(meta->>'reference',160),'');
    reason := nullif(left(meta->>'reason',240),'');
    foreach step in array array['detection','collection','writing','review','publication','correction'] loop
      detail := meta->'steps'->step;
      if detail->>'actor' in ('direction','journalist','agenda','dot','chatgpt','scheduled','api','other') then
        stages := stages || jsonb_build_object(step,jsonb_strip_nulls(jsonb_build_object(
          'actor',detail->>'actor','evidence','declared','name',left(detail->>'name',64),'model',left(detail->>'model',45))));
      end if;
    end loop;
  end if;

  if route in ('liga_lineups_v2','liga_write_body_v1','liga_event_v1','liga_score_copy_v1',
               'liga_finish_photo_v1','liga_publish_photo_v2','liga_kickoff_notice_v1',
               'liga_goal_clips_v1','liga_add_final_goal_clips_v1','liga_publish_vsports_v1') then
    via := 'league';
    channel := '{"actor":"league","evidence":"system"}';
    stages := case when delta ?| array['body','title','subtitle'] or is_new
                   then jsonb_build_object('collection',channel) else '{}'::jsonb end;
    reason := case route when 'liga_lineups_v2' then 'Onzes e suplentes'
      when 'liga_finish_photo_v1' then 'Fotografia final' when 'liga_publish_photo_v2' then 'Fotografia de jogo'
      when 'liga_write_body_v1' then 'Relato do jogo' when 'liga_score_copy_v1' then 'Marcador'
      when 'liga_event_v1' then 'Evolução do jogo ou crónica provisória' else 'Atualização do jogo' end;
    reference := route;
  elsif route in ('newsroom_publish_mesa_output_v3','newsroom_publish_mesa_intent_output_v2') then
    via := 'mesa';
  elsif is_new and new.newsroom_article_id is not null then
    via := 'import';
    channel := '{"actor":"import","evidence":"system"}';
  end if;

  -- The generator saves the immutable receipt BEFORE setting the draft body. Older
  -- installations may lack that optional module. No receipt lookup on live edits.
  if written and via <> 'league' and to_regclass('public.newsroom_editorial_dossier_article_plan_generations') is not null then
    select g.provider,g.model into engine,model
    from public.newsroom_editorial_dossier_article_plan_generations g
    where g.editorial_article_id = new.id and g.generated_body = new.body limit 1;
    if found then
      via := 'generation';
      channel := jsonb_build_object('actor','generation','evidence','system','name',left(engine,64),'model',left(model,90));
      stages := stages - 'writing';
    end if;
  end if;

  if not published then stages := stages - 'publication';
  else stages := stages || jsonb_build_object('publication',coalesce(stages->'publication',channel)); end if;

  if written then
    stages := stages || jsonb_build_object('writing',coalesce(stages->'writing',channel));
  else
    -- A later rewrite is attributed to the change, leaving the initial text intact.
    if delta ? 'body' and stages ? 'writing' and not (stages ? 'correction') then
      stages := stages || jsonb_build_object('correction', stages->'writing');
    end if;
    stages := stages - 'writing';
  end if;

  if not is_new and (delta - 'published_at' - 'status' <> '{}'::jsonb or
      (not published and delta <> '{}'::jsonb)) and not (written and (via = 'generation' or delta - 'body' - 'status' - 'published_at' = '{}'::jsonb)) then
    stages := stages || jsonb_build_object('correction',coalesce(stages->'correction',channel));
  else
    stages := stages - 'correction';
  end if;

  if not is_new and delta = '{}'::jsonb and stages = '{}'::jsonb then return new; end if;
  op := case when published then 'publish' when is_new then 'create' when via = 'generation' then 'generate'
    when delta = '{}'::jsonb then 'declare' when via = 'league' then 'live'
    when old.status = 'published' and new.status <> 'published' then 'withdraw'
    when reason is not null or stages->'correction'->>'evidence' = 'declared' then 'correct' else 'edit' end;
  if op = 'declare' and exists (
    select 1 from (select a.steps,a.reason as why,a.reference as ref,a.operation,a.access_kind,a.via from editorial_responsibility.activity a
      where a.article_id=new.id order by id desc limit 1) prev
    where prev.operation='declare' and prev.steps=stages and prev.access_kind is not distinct from audit_write.access_kind and prev.via = audit_write.via and prev.why is not distinct from audit_write.reason
    and prev.ref is not distinct from audit_write.reference
  ) then return new; end if;
  insert into editorial_responsibility.activity(article_id,operation,via,access_kind,request_id,steps,changes,reason,reference)
    values (new.id,op,via,access_kind,req,stages,delta,reason,reference);
  return new;
end;
$$;
revoke all on all functions in schema editorial_responsibility from public, anon, authenticated, service_role;
create trigger editorial_article_activity after insert or update on public.editorial_articles
  for each row execute function editorial_responsibility.log_write();

-- One article, keyset paging. Summary always refers to the whole history, never just the visible page.
create function public.editorial_responsibility_v1(p_article uuid,p_before bigint default null)
returns table(sheet jsonb) language plpgsql stable security definer set search_path = '' as $$
declare
  generation jsonb;
  sources jsonb;
  summary jsonb;
  events jsonb;
  next_id text;
  dates jsonb;
begin
  select jsonb_build_object('created',a.created_at,'published',a.published_at) into dates
    from public.editorial_articles a where a.id = p_article;
  if not found then return; end if;

  with page as materialized (
    select a.id, a.recorded_at, a.operation,a.via,a.access_kind,a.steps,a.changes,a.reason,a.reference
    from editorial_responsibility.activity a where a.article_id=p_article and (p_before is null or a.id<p_before)
    order by a.id desc limit 21
  ), visible as (select * from page order by id desc limit 20)
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',v.id::text,'at',v.recorded_at,'operation',v.operation,'via',v.via,'access',v.access_kind,
    'steps',v.steps,'changes',v.changes,'reason',v.reason,'reference',v.reference) order by v.id desc),'[]'),
    case when (select count(*) from page)>20 then min(v.id)::text end
  into events,next_id from visible v;

  if p_before is null then
    select coalesce(jsonb_object_agg(k.stage,t.credit),'{}') into summary
    from unnest(array['detection','collection','writing','review','publication','correction']) k(stage)
    cross join lateral (
      select (a.steps->k.stage) || jsonb_build_object('at',a.recorded_at) as credit
      from editorial_responsibility.activity a where a.article_id=p_article and a.steps ? k.stage
      order by case when k.stage in ('detection','writing') then a.id end asc, a.id desc limit 1
    ) t;
    if to_regclass('public.newsroom_editorial_dossier_article_plan_generations') is not null then
      select jsonb_build_object('provider',left(g.provider,64),'model',left(g.model,90),
        'at',g.created_at,'matches',g.generated_body=a.body) into generation
      from public.newsroom_editorial_dossier_article_plan_generations g
      join public.editorial_articles a on a.id=g.editorial_article_id
      where g.editorial_article_id=p_article limit 1;
    end if;
    -- Use the frozen snapshot assigned to this output, never a coincidence of URL, title or time.
    select coalesce(jsonb_agg(s.item),'[]') into sources from (
      select jsonb_build_object('medium',left(n.source_code,80),'detected',n.first_detected_at,'at',snap.extracted_at,
        'method',case when snap.source_metadata->>'origin'='manual' then 'manual'
          when snap.source_metadata->>'ingestionMode' in ('offline_local_html','http_automatic_article','http_manual_article')
            then snap.source_metadata->>'ingestionMode' else 'unknown' end) as item
      from public.newsroom_editorial_dossier_article_plans p
      join public.newsroom_editorial_dossier_article_plan_sources j on j.article_plan_id=p.id and j.dossier_id=p.dossier_id
      join public.newsroom_editorial_dossier_sources s on s.dossier_id=p.dossier_id and s.id=j.dossier_source_id
      join public.newsroom_articles n on n.id=s.newsroom_article_id
      join public.newsroom_article_snapshots snap on snap.id=s.newsroom_snapshot_id and snap.article_id=n.id
      where p.editorial_article_id=p_article order by j.sort_order,j.id limit 20
    ) s;
  end if;
  return query select dates || jsonb_build_object('events',events,'next',next_id,
    'summary',coalesce(summary,'{}'),'sources',coalesce(sources,'[]'),'generation',generation);
end;
$$;
revoke all on function public.editorial_responsibility_v1(uuid,bigint) from public,anon,authenticated;
grant execute on function public.editorial_responsibility_v1(uuid,bigint) to service_role;
notify pgrst, 'reload schema';
commit;
