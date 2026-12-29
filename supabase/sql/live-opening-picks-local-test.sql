-- Apenas na base efémera de scripts/test-mesa-edicao-sql.mjs.
begin;
set local plpgsql.check_asserts=on;
do $$
declare
  c uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); d uuid:=gen_random_uuid();
  other_day uuid:=gen_random_uuid(); item uuid:=gen_random_uuid();
  ids uuid[]; first_five uuid[]; r uuid; r2 uuid; x jsonb; original jsonb;
begin
  if current_setting('jornada.test_database',true) is distinct from 'isolated'
    then raise exception 'isolated database required'; end if;
  assert not has_table_privilege('authenticated','public.matchday_live_opening_picks','select');
  assert not has_table_privilege('anon','public.matchday_live_opening_picks','update');
  assert not has_function_privilege('anon','public.publish_live_opening_picks_v1(uuid,uuid,uuid[])','execute');
  assert not has_function_privilege('authenticated','public.live_opening_picks_v1(public.matchday_editorial_desk_control)','execute');
  insert into public.competitions(id,name,slug) values(c,'Liga teste','ensaio-'||c);
  insert into public.seasons(id,competition_id,label) values(s,c,'2026/27');
  insert into public.matchdays(id,season_id,number,label) values(d,s,16,'J16'),(other_day,s,15,'J15');
  insert into public.matchday_editorial_desk_control(matchday_id,is_managed) values(d,true),(other_day,false);
  insert into public.editorial_articles(id,slug,status,competition_id,season_id,matchday_id,label,title,subtitle,body,author,image_url,published_at)
    select gen_random_uuid(),'a-'||i,case when i=7 then 'draft' else 'published' end,c,s,
      case when i=8 then other_day else d end,'REAÇÕES | Jogo','Chamada '||i,'Texto','Corpo','Redação','/ensaio',
      now()-i*interval '1 minute' from generate_series(1,9) i;
  select array_agg(id order by slug),jsonb_agg(to_jsonb(a) order by slug) into ids,original from public.editorial_articles a;
  first_five:=array[ids[4],ids[2],ids[5],ids[3],ids[1]];
  insert into public.matchday_editorial_bank_items(matchday_id,id,source_type,source_id,title)
    values (d,item,'editorial_article',ids[6]::text,'Direita');
  insert into public.matchday_live_layout_placements(matchday_id,bank_item_id,placement_type,slot_position)
    values (d,item,'opening',5);
  insert into public.matchday_live_side_compositions(matchday_id,article_id,details,related_one)
    values (d,ids[6],'{"extras":[{"text":"Outra notícia"}]}',ids[9]);
  assert not (public.newsroom_edition_layout_v1(d) ? 'picks');
  set local role service_role;
  select saved into r from public.publish_live_opening_picks_v1(d,null,first_five);
  assert r is not null;
  select public.live_opening_picks_v1(ctrl) into x from public.matchday_editorial_desk_control ctrl where matchday_id=d;
  assert x#>>'{items,0,id}'=ids[4]::text and x#>>'{items,4,title}'='Chamada 1';
  assert public.newsroom_edition_layout_v1(d)->'picks'=x;
  begin
    perform public.publish_live_opening_picks_v1(d,null,ids[1:5]);
    raise exception 'lost update on insert';
  exception when raise_exception then if sqlerrm<>'picks-stale' then raise; end if;
  end;
  begin
    perform public.publish_live_opening_picks_v1(d,r,ids[1:4]||ids[1]);
    raise exception 'allowed duplicate';
  exception when raise_exception then if sqlerrm<>'picks-invalid' then raise; end if;
  end;
  for i in 6..8 loop
    begin
      perform public.publish_live_opening_picks_v1(d,r,ids[1:4]||ids[i]);
      raise exception 'unavailable selection %',i;
    exception when raise_exception then if sqlerrm<>'picks-conflict' then raise; end if;
    end;
  end loop;
  begin
    perform public.publish_live_opening_picks_v1(other_day,null,ids[1:5]);
    raise exception 'wrote to archive';
  exception when raise_exception then if sqlerrm<>'picks-day' then raise; end if;
  end;
  -- The former related story is now available. The primary article in
  -- slot 5 is still protected, and no existing composition was edited.
  select saved into r2 from public.publish_live_opening_picks_v1(d,r,ids[1:4]||ids[9]);
  assert r2 is not null and r2<>r;
  assert (select related_one=ids[9] from public.matchday_live_side_compositions where matchday_id=d);
  assert public.newsroom_edition_layout_v1(d)#>>'{picks,items,4,id}'=ids[9]::text;
  r:=r2;
  select saved into r2 from public.publish_live_opening_picks_v1(d,r,ids[1:5]);
  assert r2 is not null and r2<>r;
  begin
    perform public.publish_live_opening_picks_v1(d,r,first_five);
    raise exception 'lost update on update';
  exception when raise_exception then if sqlerrm<>'picks-stale' then raise; end if;
  end;
  reset role;
  assert (select jsonb_agg(to_jsonb(a) order by slug)=original from public.editorial_articles a);
  update public.editorial_articles set status='draft' where id=ids[1];
  update public.editorial_articles set title='Título revisto' where id=ids[2];
  update public.editorial_articles set published_at=now()+interval '1 hour' where id=ids[5];
  x:=public.newsroom_edition_layout_v1(d)->'picks';
  assert x#>>'{items,0,title}'='Título revisto' and x#>>'{items,0,pos}'='2' and jsonb_array_length(x->'items')=3;
  assert x->'unavailable' @> '["/noticias/a-1","/noticias/a-5"]'::jsonb;
  update public.matchday_editorial_desk_control set is_managed=false where matchday_id=d;
  assert not (public.newsroom_edition_layout_v1(d) ? 'picks');
end $$;
rollback;
