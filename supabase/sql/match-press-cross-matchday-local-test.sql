-- Dados fictícios. Executar na base local de scripts/test-mesa-edicao-sql.mjs.
begin;
set local plpgsql.check_asserts = on;
do $test$
declare
  c uuid:=gen_random_uuid(); s uuid:=gen_random_uuid();
  d uuid:=gen_random_uuid(); game_day uuid:=gen_random_uuid();
  m uuid:=gen_random_uuid(); h uuid:=gen_random_uuid(); v uuid:=gen_random_uuid();
  a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); extra uuid:=gen_random_uuid();
  original uuid; correct uuid; links jsonb; phase text;
begin
  if current_setting('jornada.test_database',true) is distinct from 'isolated'
    then raise exception 'isolated database required'; end if;

  insert into public.competitions(id,name,slug) values(c,'Liga teste','ensaio-'||c);
  insert into public.seasons(id,competition_id,label) values(s,c,'2026/27');
  insert into public.matchdays(id,season_id,number,label) values(d,s,16,'J16'),(game_day,s,17,'J17');
  insert into public.teams(id,name,short_name,slug)
    values(h,'Visitado','VIS','vis-'||h),(v,'Visitante','VIA','via-'||v);
  insert into public.matches(id,competition_id,season_id,matchday_id,home_team_id,away_team_id)
    values(m,c,s,game_day,h,v);
  insert into public.editorial_articles(id,slug,status,competition_id,season_id,matchday_id,label,title,subtitle,body,author,image_url,published_at)
    values(a,'ensaio-visitado','published',c,s,d,'CI','Um','Texto','Corpo','Redação','https://example.test/a',now()),
          (b,'ensaio-visitante','published',c,s,game_day,'CI','Dois','Texto','Corpo','Redação','https://example.test/b',now()),
          (extra,'ensaio-terceiro','published',c,s,d,'CI','Três','Texto','Corpo','Redação','https://example.test/c',now());

  -- O id do jogo é da J17, o da edição da peça continua a ser o da J16.
  begin
    perform public.set_match_press_conference(a,game_day,m,'Visitado',null,null);
    raise exception 'aceitou jornada errada do artigo';
  exception when raise_exception then if sqlerrm<>'press-invalid' then raise; end if;
  end;
  insert into public.liga_match_coverage(match_id,published_lineups_at) values(m,now());
  begin
    perform public.set_match_press_conference(a,d,m,'Visitado',null,null);
    raise exception 'aceitou ligação entre jornadas depois dos onzes';
  exception when raise_exception then if sqlerrm<>'press-closed' then raise; end if;
  end;
  delete from public.liga_match_coverage where match_id=m;
  update public.matches set status='live' where id=m;
  begin
    perform public.set_match_press_conference(a,d,m,'Visitado',null,null);
    raise exception 'aceitou ligação entre jornadas em direto';
  exception when raise_exception then if sqlerrm<>'press-closed' then raise; end if;
  end;
  update public.matches set status='scheduled' where id=m;
  select revision into original from public.set_match_press_conference(a,d,m,'Visitado',null,null);
  assert original is not null;
  select public.match_press_links(x) into links from public.matches x where x.id=m;
  assert links='[{"slug":"ensaio-visitado","home":"Visitado"}]'::jsonb;
  assert (select matchday_id=d from public.editorial_articles where id=a);
  assert (select matchday_id=game_day from public.matches where id=m);

  perform public.set_match_press_conference(b,game_day,m,null,'Visitante',null);
  begin
    perform public.set_match_press_conference(extra,d,m,'Outra pessoa',null,null);
    raise exception 'substituiu lugar ocupado';
  exception when raise_exception then if sqlerrm<>'press-occupied' then raise; end if;
  end;
  select revision into correct from public.set_match_press_conference(a,d,m,'Técnico',null,original);
  assert correct<>original;
  begin
    perform public.set_match_press_conference(a,d,null,null,null,original);
    raise exception 'aceitou uma revisão ultrapassada';
  exception when raise_exception then if sqlerrm<>'press-changed' then raise; end if;
  end;
  foreach phase in array array['scheduled','live','halftime','live']
  loop
    update public.matches set status=phase where id=m;
    select public.match_press_links(x) into links from public.matches x where x.id=m;
    assert links='[{"slug":"ensaio-visitado","home":"Técnico"},{"slug":"ensaio-visitante","away":"Visitante"}]'::jsonb,phase;
  end loop;
  update public.matches set status='scheduled' where id=m;

  -- Uma peça já associada deixa de poder ser lida e alterada quando muda de âmbito.
  foreach phase in array array['competição','época','sem jornada','sem fotografia','rascunho','crónica']
  loop
    begin
      case phase
        when 'competição' then update public.editorial_articles set competition_id=gen_random_uuid() where id=a;
        when 'época' then update public.editorial_articles set season_id=gen_random_uuid() where id=a;
        when 'sem jornada' then update public.matches set matchday_id=null where id=m;
        when 'sem fotografia' then update public.editorial_articles set image_url=null where id=a;
        when 'rascunho' then update public.editorial_articles set status='draft' where id=a;
        when 'crónica' then insert into public.match_chronicles(match_id,article_id) values(m,a);
      end case;
      select public.match_press_links(x) into links from public.matches x where x.id=m;
      if phase='sem jornada' then assert links is null;
      else assert links='[{"slug":"ensaio-visitante","away":"Visitante"}]'::jsonb,phase;
      end if;
      perform public.set_match_press_conference(a,d,m,'Técnico',null,correct);
      raise exception 'aceitou %',phase;
    exception when raise_exception then if sqlerrm<>'press-invalid' then raise; end if;
    end;
  end loop;
  foreach phase in array array['postponed','cancelled','finished']
  loop
    update public.matches set status=phase where id=m;
    select public.match_press_links(x) into links from public.matches x where x.id=m;
    assert links is null,phase;
    begin
      perform public.set_match_press_conference(a,d,m,'Técnico',null,correct);
      raise exception 'aceitou %',phase;
    exception when raise_exception then if sqlerrm<>'press-invalid' then raise; end if;
    end;
  end loop;
  assert (select count(*)=2 from public.match_press_conferences where match_id=m);
  update public.matches set status='scheduled' where id=m;
  perform public.set_match_press_conference(a,d,null,null,null,correct);
  select public.match_press_links(x) into links from public.matches x where x.id=m;
  assert links='[{"slug":"ensaio-visitante","away":"Visitante"}]'::jsonb;
  assert (select count(*)=3 from public.editorial_articles where season_id=s);
end
$test$;
rollback;
