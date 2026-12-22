-- Local isolated database only. All fixtures roll back.
begin;
set local role service_role;
do $$
declare
  held uuid;
  claimed jsonb;
  state jsonb := '{"cover_abola":{"digest":"private","etag":"private"}}';
  snap jsonb;
  n integer;
  lead text := 'https://www.abola.pt/noticias/porto-1234567890123456789';
  other text := 'https://www.abola.pt/noticias/benfica-1234567890123456790';
  pub timestamptz := now()-interval '2 hours';
  headlines jsonb := jsonb_build_array(
    jsonb_build_object('source','abola','url',lead,'title','Porto vence','published',pub),
    jsonb_build_object('source','abola','url',other,'title','Benfica vence','published',now()-interval '30 minutes'));
  sheet jsonb := jsonb_build_array(jsonb_build_object('source','abola','slots',jsonb_build_array(
    jsonb_build_object('id','1234567890123456789','rank',1,'title','Porto vence','url',lead),
    jsonb_build_object('id','1234567890123456790','rank',2,'title','Benfica vence','url',other))));
  before_move timestamptz;
begin
  if has_function_privilege('anon','public.newsroom_agenda_finish_v2(uuid,jsonb,jsonb,jsonb)','execute')
    or has_function_privilege('authenticated','public.newsroom_agenda_finish_v2(uuid,jsonb,jsonb,jsonb)','execute')
    or has_table_privilege('authenticated','newsroom_agenda.placements','select')
    then raise exception 'Unexpected cover access'; end if;

  select lease,progress into held,claimed from public.newsroom_agenda_claim_v1(null);
  if (claimed->>'coversVersion')::int is distinct from 1 then raise exception 'No capability'; end if;
  if exists(select from public.newsroom_agenda_finish_v2(gen_random_uuid(),state,headlines,sheet))
    then raise exception 'Wrong lease'; end if;
  select changed into n from public.newsroom_agenda_finish_v2(held,state,headlines,sheet);
  if n is distinct from 2 then raise exception 'Missing articles'; end if;
  select snapshot into snap from public.newsroom_agenda_read_v2('covers',60,array['abola']);
  if jsonb_array_length(snap->'placements')<>2 or snap->'articles'<>'[]'::jsonb
    or snap#>'{status,cover_abola}' ?| array['etag','digest']
    or (snap#>>'{placements,0,published}')::timestamptz is distinct from pub
    then raise exception 'Incorrect cover data %',snap; end if;
  before_move := (snap#>>'{placements,0,since}')::timestamptz;

  -- Swap both positions, then replay unchanged and with a cosmetic title edit.
  sheet := jsonb_set(jsonb_set(sheet,'{0,slots,0,rank}','2'),'{0,slots,1,rank}','1');
  for i in 1..3 loop
    select lease into held from public.newsroom_agenda_claim_v1(null);
    if i=3 then sheet := jsonb_set(sheet,'{0,slots,0,title}','"Porto triunfa"'); end if;
    select changed into n from public.newsroom_agenda_finish_v2(held,state,'[]',sheet);
    if n is distinct from 0 then raise exception 'Cover affected publication'; end if;
  end loop;
  if (select count(*) from newsroom_agenda.placements)<>4 or not exists(
    select from newsroom_agenda.placements where url=lead and rank=2 and former=1
    and since=before_move and ended is null and title='Porto triunfa')
    then raise exception 'Lost movement or duplicate reading'; end if;
  select snapshot into snap from public.newsroom_agenda_read_v2('current',60,array['abola']);
  if jsonb_array_length(snap->'articles')<>1 or snap#>>'{articles,0,url}'<>other or snap ? 'placements'
    then raise exception 'Old headline made current'; end if;
  select snapshot into snap from public.newsroom_agenda_read_v2('edits',60,array['abola']);
  if snap->'articles'<>'[]'::jsonb then raise exception 'Cover treated as text revision'; end if;
  select snapshot into snap from public.newsroom_agenda_read_v2('covers',60,array['zerozero']);
  if snap->'placements'<>'[]'::jsonb then raise exception 'Cross-source leak'; end if;

  select lease into held from public.newsroom_agenda_claim_v1(null);
  begin
    perform public.newsroom_agenda_finish_v2(held,state,'[]','[{"source":"abola","slots":[]}]');
    raise exception 'Blank cover cleared the list';
  exception when raise_exception then
    if sqlerrm<>'invalid cover' then raise; end if;
  end;
  perform public.newsroom_agenda_finish_v2(held,state,'[]',sheet #- '{0,slots,0}');
  if (select count(*) from newsroom_agenda.placements where ended is null)<>1
    then raise exception 'Story failed to leave'; end if;
  select lease into held from public.newsroom_agenda_claim_v1(null);
  perform public.newsroom_agenda_finish_v2(held,state,'[]',sheet);
  if not exists (select from newsroom_agenda.placements where url=lead and ended is null
    and since>before_move and former is null) then raise exception 'Bad re-entry'; end if;

  -- One story can have a new slug, a new XML publication time and a manual copy.
  select lease into held from public.newsroom_agenda_claim_v1(null);
  headlines := jsonb_set(headlines,'{0,url}',to_jsonb(replace(lead,'porto-','outro-titulo-')));
  headlines := jsonb_set(headlines,'{0,published}',to_jsonb(now()));
  perform public.newsroom_agenda_finish_v2(held,state,headlines,'[]');
  if (select count(*) from newsroom_agenda.mentions where source='abola')<>2 then raise exception 'Slug duplicate'; end if;
  insert into public.newsroom_articles(source_code,original_url,normalized_url,title,processing_status,
      published_at,detected_at,first_detected_at,last_detected_at)
    values ('abola',lead,lead||'?ref=home','Título da Mesa','normalized',now(),now(),now(),now()),
           ('abola',other,other,'Título rejeitado','rejected',now(),now(),now(),now());
  select snapshot into snap from public.newsroom_agenda_read_v2('current',60,array['abola']);
  if snap->'articles'<>'[]'::jsonb then raise exception 'Editorial status or original date lost %',snap; end if;
  select snapshot into snap from public.newsroom_agenda_read_v2('context',60,array['abola']);
  if jsonb_array_length(snap->'articles')<>1 or snap#>>'{articles,0,title}'<>'Título da Mesa'
    or (snap#>>'{articles,0,published}')::timestamptz is distinct from pub then raise exception 'Duplicate XML/manual'; end if;
end $$;
rollback;
