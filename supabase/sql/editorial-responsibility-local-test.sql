-- Run only against an isolated, migrated test database with no application data.
begin;
do $$
declare
  target uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  meta jsonb;
  sheet jsonb;
  before_id bigint;
  i int;
begin
  if current_setting('jornada.test_database',true) is distinct from 'isolated' then
    raise exception 'isolated replay required';
  end if;
  if has_schema_privilege('anon','editorial_responsibility','USAGE') or
     has_table_privilege('authenticated','editorial_responsibility.activity','SELECT') or
     has_table_privilege('service_role','editorial_responsibility.activity','UPDATE') or
     has_function_privilege('anon','public.editorial_responsibility_v1(uuid,bigint)','execute') or
     has_function_privilege('authenticated','public.editorial_responsibility_v1(uuid,bigint)','execute') or
     not has_function_privilege('service_role','public.editorial_responsibility_v1(uuid,bigint)','execute') then
    raise exception 'wrong privileges';
  end if;
  meta := jsonb_build_object('via','editor','access','newsroom','requestId',gen_random_uuid(),
    'reference','Ficha da Liga','steps','{"detection":{"actor":"agenda"},"collection":{"actor":"dot"},
    "writing":{"actor":"scheduled","name":"Antevisões","evidence":"system","model":"teste-1"},
    "publication":{"actor":"scheduled"},"correction":{"actor":"direction"}}'::jsonb);
  perform set_config('request.headers',jsonb_build_object('x-jornada-editorial',encode(convert_to(meta::text,'utf8'),'base64'))::text,true);
  perform set_config('request.path','/editorial_articles',true);
  perform set_config('request.jwt.claims','{"role":"authenticated"}',true);
  insert into public.editorial_articles(id,slug,title,author,body,status)
    values(other,other::text,'Outra','Não é prova','Texto','published');
  select r.sheet into sheet from public.editorial_responsibility_v1(other) r;
  assert sheet#>>'{summary,writing,actor}'='unidentified';
  assert sheet#>>'{summary,publication,actor}'='unidentified';
  assert not (sheet->'summary' ? 'review');
  perform set_config('request.jwt.claims','{"role":"service_role"}',true);
  insert into public.editorial_articles(id,slug,title,author,body,status)
    values(target,target::text,'Relato','Redação Jornada',repeat('á',300)||'Porto','draft');
  select r.sheet into sheet from public.editorial_responsibility_v1(target) r;
  assert sheet#>>'{summary,writing,actor}'='scheduled';
  assert sheet#>>'{summary,writing,evidence}'='declared';
  assert sheet#>>'{summary,writing,model}'='teste-1';
  assert sheet#>>'{summary,collection,actor}'='dot';
  assert sheet#>>'{summary,detection,actor}'='agenda';
  assert not (sheet->'summary' ?| array['correction','publication']);
  assert sheet#>>'{events,0,access}'='newsroom';
  meta := '{"via":"batch","access":"owner","steps":{"review":{"actor":"journalist"},"publication":{"actor":"dot"}}}'::jsonb;
  perform set_config('request.headers',jsonb_build_object('x-jornada-editorial',encode(convert_to(meta::text,'utf8'),'base64'))::text,true);
  perform set_config('request.path','/rpc/newsroom_publish_mesa_intent_output_v2',true);
  update public.editorial_articles set status='published',published_at=now() where id=target;
  select r.sheet into sheet from public.editorial_responsibility_v1(target) r;
  assert sheet#>>'{events,0,via}'='mesa';
  assert sheet#>>'{summary,review,actor}'='journalist';
  assert sheet#>>'{summary,publication,actor}'='dot';
  assert sheet#>>'{summary,writing,actor}'='scheduled';
  meta := '{"via":"editor","reason":"Equipa corrigida","steps":{"correction":{"actor":"direction"}}}'::jsonb;
  perform set_config('request.headers',jsonb_build_object('x-jornada-editorial',encode(convert_to(meta::text,'utf8'),'base64'))::text,true);
  perform set_config('request.path','/editorial_articles',true);
  update public.editorial_articles set body=repeat('á',300)||'Nacional', author='Equipa' where id=target;
  update public.editorial_articles set updated_at=clock_timestamp() where id=target;
  select r.sheet into sheet from public.editorial_responsibility_v1(target) r;
  assert jsonb_array_length(sheet->'events')=3;
  assert sheet#>>'{events,0,reason}'='Equipa corrigida';
  assert sheet#>>'{events,0,changes,body,before}' like '%Porto';
  assert sheet#>>'{events,0,changes,body,after}' like '%Nacional';
  assert (sheet#>>'{events,0,changes,body,clipped}')::boolean;
  assert sheet#>>'{summary,correction,actor}'='direction';
  assert sheet#>>'{summary,writing,actor}'='scheduled';
  assert sheet#>>'{summary,publication,actor}'='dot';
  meta := '{"via":"editor","steps":{"review":{"actor":"direction"}}}'::jsonb;
  perform set_config('request.headers',jsonb_build_object('x-jornada-editorial',encode(convert_to(meta::text,'utf8'),'base64'))::text,true);
  update public.editorial_articles set title=title where id=target;
  update public.editorial_articles set title=title where id=target;
  select r.sheet into sheet from public.editorial_responsibility_v1(target) r;
  assert jsonb_array_length(sheet->'events')=4;
  assert sheet#>>'{summary,review,actor}'='direction';
  meta := '{"via":"editor","steps":{"writing":{"actor":"journalist","name":"Ana"}}}'::jsonb;
  perform set_config('request.headers',jsonb_build_object('x-jornada-editorial',encode(convert_to(meta::text,'utf8'),'base64'))::text,true);
  update public.editorial_articles set body='Nova versão' where id=other;
  select r.sheet into sheet from public.editorial_responsibility_v1(other) r;
  assert sheet#>>'{summary,writing,actor}'='unidentified';
  assert sheet#>>'{summary,correction,name}'='Ana';
  perform set_config('request.headers','{"x-jornada-editorial":"!invalid"}',true);
  perform set_config('request.path','/rpc/liga_write_body_v1',true);
  for i in 1..22 loop
    update public.editorial_articles set body='Direto '||i where id=target;
  end loop;
  select r.sheet into sheet from public.editorial_responsibility_v1(target) r;
  assert jsonb_array_length(sheet->'events')=20;
  assert sheet#>>'{summary,correction,actor}'='league';
  assert sheet#>>'{summary,writing,actor}'='scheduled';
  assert sheet#>>'{summary,publication,actor}'='dot';
  assert sheet#>>'{events,0,operation}'='live';
  before_id:=(sheet->>'next')::bigint;
  select r.sheet into sheet from public.editorial_responsibility_v1(target,before_id) r;
  assert jsonb_array_length(sheet->'events')=6;
  assert (sheet#>>'{events,0,id}')::bigint < before_id;
  assert sheet->>'next' is null;
  assert not exists(select 1 from public.editorial_responsibility_v1(gen_random_uuid()));
  delete from public.editorial_articles where id=target;
  assert not exists(select 1 from editorial_responsibility.activity where article_id=target);
end $$;
rollback;
