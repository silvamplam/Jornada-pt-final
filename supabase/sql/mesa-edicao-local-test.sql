-- Executar apenas no ensaio local isolado e sem dados reais.
begin;
do $$ begin
  if current_setting('jornada.test_database',true) is distinct from 'isolated'
    then raise exception 'isolated database required'; end if;
end $$;
set local plpgsql.check_asserts=on;
do $$
declare
  c uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); d uuid:=gen_random_uuid();
  m uuid:=gen_random_uuid(); h uuid:=gen_random_uuid(); v uuid:=gen_random_uuid();
  a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); n uuid:=gen_random_uuid();
  item uuid:=gen_random_uuid(); zone uuid:=gen_random_uuid();
  view1 jsonb; view2 jsonb; receipt jsonb; links jsonb; label1 text;
begin
  assert not has_function_privilege('anon','public.newsroom_mesa_edition_v1(uuid,timestamptz,text)','execute');
  assert not has_table_privilege('authenticated','public.newsroom_edition_checkpoints','select');
  assert has_function_privilege('service_role','public.newsroom_mesa_edition_v1(uuid,timestamptz,text)','execute');
  insert into public.competitions(id,name,slug) values(c,'Liga teste','ensaio-'||c);
  insert into public.seasons(id,competition_id,label) values(s,c,'2026/27');
  insert into public.matchdays(id,season_id,number,label) values(d,s,16,'J16');
  insert into public.teams(id,name,short_name,slug) values
    (h,'Santa Clara','SCL','santa-'||h),(v,'Estrela da Amadora','EST','estrela-'||v);
  insert into public.matches(id,competition_id,season_id,matchday_id,home_team_id,away_team_id)
    values(m,c,s,d,h,v);
  insert into public.matchday_editorial_desk_control(matchday_id,is_managed) values(d,true);
  insert into public.editorial_articles(id,slug,status,competition_id,season_id,matchday_id,label,title,subtitle,body,author,image_url,published_at)
    values(a,'ensaio-ci','published',c,s,d,'CI','Um título','Texto','Corpo','Redação Jornada','https://example.test/x',now()-interval '2 hours'),
          (b,'ensaio-onzes','published',c,s,d,'Antevisão','Onzes','Texto','Corpo','Redação Jornada','https://example.test/y',now()-interval '1 hour');
  perform public.set_match_press_conference(a,d,m,'Petit',null,null);
  insert into public.liga_match_coverage(match_id,article_id,published_lineups_at) values(m,a,now());
  foreach label1 in array array['ONZES | Santa Clara-Estrela da Amadora','ONZES | Santa Clara - Estrela da Amadora',
    'ONZES OFICIAIS | SCL – EST','Direto | Santa Clara 1-0 Estrela da Amadora','ONZES | SCL x EST']
  loop
    update public.editorial_articles set label=label1 where id=a;
    select public.match_press_links(x) into links from public.matches x where x.id=m;
    assert jsonb_array_length(links)=1 and links#>>'{0,home}'='Petit',label1;
  end loop;
  update public.matches set status='live',minute=32 where id=m;
  perform public.set_match_press_conference(b,d,m,null,'Pepa',null);
  foreach label1 in array array['live','halftime','live']
  loop
    update public.matches set status=label1,minute=case when label1='halftime' then 45 else 98 end where id=m;
    select public.match_press_links(x) into links from public.matches x where x.id=m;
    assert jsonb_array_length(links)=2 and links#>>'{0,home}'='Petit' and links#>>'{1,away}'='Pepa',label1;
  end loop;
  update public.editorial_articles set status='draft' where id=b;
  select public.match_press_links(x) into links from public.matches x where x.id=m;
  assert jsonb_array_length(links)=1 and links#>>'{0,home}'='Petit';
  update public.editorial_articles set status='published' where id=b;
  foreach label1 in array array['postponed','cancelled','finished']
  loop
    update public.matches set status=label1 where id=m;
    select public.match_press_links(x) into links from public.matches x where x.id=m;
    assert links is null,label1;
  end loop;
  assert (select count(*)=2 from public.match_press_conferences where match_id=m);
  begin
    perform public.set_match_press_conference(b,d,m,null,'Pepa',
      (select revision from public.match_press_conferences where article_id=b));
    raise exception 'accepted link after final whistle';
  exception when raise_exception then if sqlerrm<>'press-invalid' then raise; end if;
  end;
  assert not has_function_privilege('anon','public.match_press_links(public.matches)','execute');
  assert not has_function_privilege('authenticated','public.set_match_press_conference(uuid,uuid,uuid,text,text,uuid)','execute');

  insert into public.matchday_latest_news(matchday_id,link_url,sort_order,title,status)
    select d,'/noticias/teste-'||i,i,'Notícia '||i,'published' from generate_series(1,1000) i;
  insert into public.matchday_latest_news(matchday_id,link_url,sort_order,title,status)
    values(d,'/noticias/ensaio-onzes',1001,'Já publicada','published');
  assert (select count(*)=2 and count(latest_id)=1 and min(next_position)=1002
    from public.newsroom_latest_positions_v1(array[a,b],false));
  assert (select latest_id is not null from public.newsroom_latest_positions_v1(array[b],true));
  assert not has_function_privilege('authenticated','public.newsroom_latest_positions_v1(uuid[],boolean)','execute');
  insert into newsroom_agenda.mentions(source,url,title,first_seen,published)
    values('rtp','https://example.test/nova','Nova',now()-interval '1 hour',now()-interval '1 hour');
  insert into public.newsroom_articles(id,source_code,normalized_url,original_url,title,processing_status,
      first_detected_at,last_detected_at,detected_at,published_at)
    values(n,'record','https://example.test/antiga','https://example.test/antiga','Antiga','ready_for_review',
      now()-interval '1 day',now(),now(),now()-interval '1 day');
  insert into public.matchday_editorial_bank_items(matchday_id,id,source_type,source_id,title)
    values (d,item,'editorial_article',a::text,'Título original');
  insert into public.matchday_live_layout_placements(matchday_id,bank_item_id,placement_type,slot_position)
    values (d,item,'opening',5);
  insert into public.matchday_live_side_compositions(matchday_id,article_id,details,related_one)
    values (d,a,'{"title":"Chamada da direita","extras":[{"text":"Ver a outra notícia"}]}',b);
  insert into public.matchday_live_layout_zones(id,matchday_id,public_title,visual_family)
    values (zone,d,'Atualidade','six_news');
  set local role service_role;
  assert public.newsroom_edition_layout_v1(d)->'companion' = 'null'::jsonb;
  assert (select count(*)=2 and count(latest_id)=1 and min(next_position)=1002
    from public.newsroom_latest_positions_v1(array[a,b],false));
  reset role;
  insert into public.matchday_live_layout_latest_companion(matchday_id,zone_id) values(d,zone);
  insert into public.newsroom_editorial_article_sources(editorial_article_id,newsroom_article_id) values(b,n);
  set local role service_role;
  assert not has_table_privilege('public.matchday_live_layout_latest_companion','select');
  select edition into view1 from public.newsroom_mesa_edition_v1();
  reset role;
  assert view1#>>'{page,slots,0,title}'='Chamada da direita';
  assert view1#>>'{page,slots,0,related,0}'='ensaio-onzes';
  assert view1#>>'{page,companion}'=zone::text;
  assert jsonb_array_length(view1#>'{page,latest}')=25;
  assert (view1->'articles') @> jsonb_build_array(jsonb_build_object('id',b,'sources',jsonb_build_array(n)));
  assert not (view1->'agenda'->>'enabled')::boolean;
  assert (view1->>'token')=(select edition->>'token' from public.newsroom_mesa_edition_v1());
  assert position('https://example.test/x' in view1::text)=0;
  assert jsonb_array_length(view1->'sources')=1,'uma redeteção não conta';
  assert (view1->'before')='null'::jsonb;
  assert jsonb_array_length(view1->'articles')=2;
  assert not exists(select from public.newsroom_edition_checkpoints where matchday_id=d);
  update public.editorial_articles set title='Alteração concorrente' where id=b;
  begin
    perform public.newsroom_mesa_edition_v1(d,(view1->>'at')::timestamptz,view1->>'token');
    raise exception 'accepted stale state';
  exception when raise_exception then if sqlerrm<>'edition-changed' then raise; end if;
  end;
  select edition into view2 from public.newsroom_mesa_edition_v1();
  insert into newsroom_agenda.mentions(source,url,title,first_seen,published)
    values('rtp','https://example.test/depois','Nova após a leitura',statement_timestamp()+interval '1 second',null);
  set local role service_role;
  select edition into receipt from public.newsroom_mesa_edition_v1(d,(view2->>'at')::timestamptz,view2->>'token');
  reset role;
  assert receipt->>'through'=view2->>'through';
  assert (select layout=view2->'page' from public.newsroom_edition_checkpoints where matchday_id=d);
  begin
    perform public.newsroom_mesa_edition_v1(d,(view2->>'at')::timestamptz,view2->>'token');
    raise exception 'accepted duplicate';
  exception when raise_exception then if sqlerrm<>'edition-changed' then raise; end if;
  end;
  insert into newsroom_agenda.mentions(source,url,title,first_seen)
    select 'rtp','https://example.test/'||i,'Notícia '||i,now()+(i||' minutes')::interval from generate_series(1,270) i;
  select to_jsonb(x) into view1 from public.newsroom_edition_sources_v1(now(),now()+interval '5 hours') x;
  assert (view1->>'remaining')::boolean;
  assert jsonb_array_length(view1->'items')=250;
end;
$$;
rollback;
