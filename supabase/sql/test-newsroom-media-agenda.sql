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
rollback;
