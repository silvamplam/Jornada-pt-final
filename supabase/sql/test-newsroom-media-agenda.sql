-- Only for an isolated local database with the Agenda migrations installed.
-- The surrounding transaction rolls all fixtures back. No HTTP requests.
begin;
do $$
begin
  -- Local databases may not load the safeupdate extension used in the API.
  if exists (
    select 1
    from pg_proc p
    cross join lateral regexp_split_to_table(p.prosrc, ';') stmt
    where p.oid in ('newsroom_agenda.configure(boolean)'::regprocedure,
                    'public.newsroom_agenda_claim_v1(text)'::regprocedure)
      and stmt ~* 'update[[:space:]]+newsroom_agenda[.]state[[:space:]]'
      and stmt !~* 'where[[:space:]]+(s[.])?singleton[[:space:]]*='
  ) then raise exception 'Unqualified Agenda state update'; end if;
  if has_function_privilege('anon','public.newsroom_agenda_read_v1(text,integer)','execute')
     or has_function_privilege('authenticated','public.newsroom_agenda_configure_v1(boolean)','execute')
     or has_function_privilege('authenticated','public.newsroom_agenda_finish_v1(uuid,jsonb,jsonb)','execute')
     or has_function_privilege('anon','public.newsroom_agenda_claim_v1(text)','execute')
     or has_schema_privilege('anon','newsroom_agenda','usage') then raise exception 'Unexpected grants'; end if;
end $$;

set local role service_role;
do $$
declare
  held uuid;
  cnt integer;
  snap jsonb;
  sample jsonb := jsonb_build_array(
    jsonb_build_object('source','rtp','url','https://www.rtp.pt/fixture-old','title','Ontem','published',now()-interval '25 hours'),
    jsonb_build_object('source','rtp','url','https://www.rtp.pt/fixture-today','title','Agora','published',now()-interval '5 minutes'),
    jsonb_build_object('source','rtp','url','https://www.rtp.pt/fixture-boundary','title','Limite','published',now()-interval '1 hour'),
    jsonb_build_object('source','rtp','url','https://www.rtp.pt/future','title','Amanhã','published',now()+interval '10 minutes'),
    jsonb_build_object('source','rtp','url','https://www.rtp.pt/unknown','title','Sem data')
  );
begin
  if exists(select from public.newsroom_agenda_claim_v1(repeat('0',64))) then raise exception 'Unknown ticket'; end if;
  select lease into held from public.newsroom_agenda_claim_v1(null);
  if held is null or exists(select from public.newsroom_agenda_claim_v1(null) where lease is not null) then
    raise exception 'Lease overlap';
  end if;
  if exists(select from public.newsroom_agenda_finish_v1(gen_random_uuid(),'{}',sample)) then raise exception 'Wrong lease'; end if;
  select changed into cnt from public.newsroom_agenda_finish_v1(held,'{"rtp":{"etag":"x","count":4,"digest":"y"}}',sample);
  if cnt is distinct from 4 then raise exception 'Unexpected fixtures'; end if;
  if exists(select from public.newsroom_agenda_finish_v1(held,'{}',sample)) then raise exception 'Lease reused'; end if;
  select snapshot into snap from public.newsroom_agenda_read_v1('current',60);
  if jsonb_array_length(snap->'articles') <> 2 or snap->'status'->'rtp' ?| array['etag','digest'] then
    raise exception 'Unnecessary data returned %',snap;
  end if;
  select lease into held from public.newsroom_agenda_claim_v1(null);
  select changed into cnt from public.newsroom_agenda_finish_v1(held,'{}',sample);
  if cnt is distinct from 0 then raise exception 'Re-reading a feed changed state'; end if;
  sample := jsonb_set(jsonb_set(sample,'{0,title}','"Título corrigido"'),'{0,published}',to_jsonb(now()));
  select lease into held from public.newsroom_agenda_claim_v1(null);
  select changed into cnt from public.newsroom_agenda_finish_v1(held,'{}',sample);
  if cnt is distinct from 1 then raise exception 'Revision was lost'; end if;
  select snapshot into snap from public.newsroom_agenda_read_v1('current',60);
  if jsonb_array_length(snap->'articles') <> 2 then raise exception 'Old story promoted'; end if;
  select snapshot into snap from public.newsroom_agenda_read_v1('edits',60);
  if jsonb_array_length(snap->'articles') <> 1 or snap#>>'{articles,0,previous}' is distinct from 'Ontem' then
    raise exception 'Previous title missing';
  end if;
  select snapshot into snap from public.newsroom_agenda_read_v1('context',60);
  if jsonb_array_length(snap->'articles') <> 1 or snap#>>'{articles,0,title}' is distinct from 'Título corrigido' then
    raise exception 'Context overlaps current publications';
  end if;
  update newsroom_agenda.state set enabled=true,ticket=sha256(convert_to(repeat('1',64),'UTF8')),expires=now()+interval '90 seconds' where singleton = true;
  select lease into held from public.newsroom_agenda_claim_v1(repeat('1',64));
  if held is null or exists(select from public.newsroom_agenda_claim_v1(repeat('1',64))) then raise exception 'One-time ticket failed'; end if;
end $$;

-- A manual collection can contain newly detected articles published days ago.
-- Only their publication or revision times may put them in the current window.
reset role;
insert into public.newsroom_articles
  (source_code, original_url, normalized_url, title, processing_status,
   published_at, modified_at, detected_at, first_detected_at, last_detected_at)
select src, link, link, label, status, now() - age_minutes * interval '1 minute',
       case when revised then now() - interval '3 minutes' end, now(), now(), now()
from (values
  ('record','recent-record', 'detected',         5,false),
  ('abola', 'recent-abola',  'detected',        10,false),
  ('record','normalized',    'normalized',      60,false),
  ('abola', 'review',        'ready_for_review',15,false),
  ('record','earlier',       'detected',       120,false),
  ('abola', 'amended',       'normalized',     180,true),
  ('record','too-old',       'detected',      3000,false),
  ('record','day-only',      'detected',         5,false),
  ('abola', 'undated',       'detected',      null,false),
  ('abola', 'future',        'detected',        -5,false),
  ('record','duplicate',     'duplicate',        5,false),
  ('abola', 'rejected',      'rejected',         5,false),
  ('record','failed',        'failed',           5,false)
) f(src,label,status,age_minutes,revised)
cross join lateral (select 'https://www.' || src || '.pt/agenda-test/' || label as link) u;

insert into public.newsroom_article_snapshots(article_id,content_hash,body,source_metadata,extracted_at)
select id,'fixture','[]',case when title = 'day-only' then '{"publishedAtPrecision":"date"}'::jsonb
                             else '{"publishedAtPrecision":"instant"}'::jsonb end, now()
from public.newsroom_articles where normalized_url like '%/agenda-test/%';

set local role service_role;
do $$
declare
  expected record;
  actual text[];
begin
  for expected in select * from (values
    ('current',array['normalized','recent-abola','recent-record','review']),
    ('context',array['amended','earlier']),
    ('edits',array['amended'])
  ) t(mode,titles) loop
    select array_agg(item->>'title' order by item->>'title') into actual
    from public.newsroom_agenda_read_v1(expected.mode,60)
    cross join lateral jsonb_array_elements(snapshot->'articles') item
    where item->>'source' in ('abola','record');
    if actual is distinct from expected.titles then
      raise exception 'Manual articles in %: expected %, got %',expected.mode,expected.titles,actual;
    end if;
  end loop;
end $$;

-- The source selection precedes the cap, even for an outlet with one story.
do $$
declare
  snap jsonb;
begin
  if has_function_privilege('anon','public.newsroom_agenda_read_v2(text,integer,text[])','execute')
    or has_function_privilege('authenticated','public.newsroom_agenda_read_v2(text,integer,text[])','execute')
    then raise exception 'Unexpected agenda access'; end if;

  insert into newsroom_agenda.mentions(source,url,title,published,first_seen)
    select 'zerozero', 'https://www.zerozero.pt/noticias/'||n, 'Golo '||n, now(), now()
    from generate_series(1,601) n;
  insert into newsroom_agenda.mentions(source,url,title,published,first_seen) values
    ('maisfutebol','https://maisfutebol.iol.pt/one','Entrevista',now()-interval '6 minutes',now()),
    ('uefa','https://www.uefa.com/two','Sorteio',now(),now());

  select snapshot into snap from public.newsroom_agenda_read_v1('current',60);
  if jsonb_array_length(snap->'articles') <> 600 or not (snap->>'truncated')::boolean
    or snap->'articles' @> '[{"source":"uefa"}]'::jsonb then raise exception 'Legacy press scope'; end if;
  select snapshot into snap from public.newsroom_agenda_read_v2('current',60,array['maisfutebol']);
  if jsonb_array_length(snap->'articles') <> 1 or snap#>>'{articles,0,source}' <> 'maisfutebol'
    or (snap->>'truncated')::boolean then raise exception 'Source applied after limit'; end if;
  select snapshot into snap from public.newsroom_agenda_read_v2('current',60,array['record']);
  if jsonb_array_length(snap->'articles') <> 2 then raise exception 'Manual source selection'; end if;
  select snapshot into snap from public.newsroom_agenda_read_v2('current',60,array['uefa']);
  if jsonb_array_length(snap->'articles') <> 1 or snap#>>'{articles,0,source}' <> 'uefa'
    then raise exception 'Official scope'; end if;
  begin
    perform 1 from public.newsroom_agenda_read_v2('current',60,array['zerozero','uefa']);
    raise exception 'Mixed scopes accepted';
  exception when raise_exception then
    if sqlerrm <> 'cannot mix official sources and media' then raise; end if;
  end;
end $$;
rollback;
