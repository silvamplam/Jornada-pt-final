-- Disposable local database only. Load the base tables from the Mesa pg17
-- fixture, the match_chronicles migration and save_editorial_match_chronicle first.
begin;
do $test$
declare
  competition uuid := gen_random_uuid();
  season uuid := gen_random_uuid();
  edition uuid := gen_random_uuid();
  game_day uuid := gen_random_uuid();
  game uuid := gen_random_uuid();
  first_id uuid := gen_random_uuid();
  next_id uuid := gen_random_uuid();
  article jsonb;
  replacement jsonb;
begin
  insert into public.competitions(id) values (competition);
  insert into public.seasons(id,competition_id) values (season,competition);
  insert into public.matchdays(id,season_id) values (edition,season),(game_day,season);
  insert into public.matches(id,competition_id,season_id,matchday_id) values(game,competition,season,game_day);
  article := jsonb_build_object('id',first_id,'slug','primeira','status','draft','scope','matchday',
    'title','Primeira','body','Texto','competition_id',competition,'season_id',season,'matchday_id',edition,
    'created_at',now(),'updated_at',now());
  perform public.save_editorial_match_chronicle(article,true,game,game_day,null,null);
  assert not exists (select 1 from public.match_chronicles c join public.editorial_articles e
    on c.article_id=e.id where c.match_id=game and e.status='published');
  article := article || '{"status":"published"}'::jsonb;
  perform public.save_editorial_match_chronicle(article,false,game,game_day,game,null);
  assert exists (select 1 from public.match_chronicles where article_id=first_id and match_id=game);
  replacement := article || jsonb_build_object('id',next_id,'slug','segunda','title','Segunda');
  begin
    perform public.save_editorial_match_chronicle(replacement,true,game,game_day,null,null);
    raise exception 'unconfirmed replacement';
  exception when raise_exception then
    if sqlerrm <> 'chronicle-changed' then raise; end if;
  end;
  begin
    perform public.save_editorial_match_chronicle(replacement || '{"status":"draft"}'::jsonb,
      true,game,game_day,null,first_id);
    raise exception 'draft replaced a published chronicle';
  exception when raise_exception then
    if sqlerrm <> 'chronicle-draft-replace' then raise; end if;
  end;
  begin
    perform public.save_editorial_match_chronicle(replacement,true,game,edition,null,first_id);
    raise exception 'wrong matchday';
  exception when raise_exception then
    if sqlerrm <> 'invalid-chronicle' then raise; end if;
  end;
  assert not exists (select 1 from public.editorial_articles where id=next_id);
  perform public.save_editorial_match_chronicle(replacement,true,game,game_day,null,first_id);
  begin
    perform public.save_editorial_match_chronicle(article,false,null,null,game,null);
    raise exception 'stale form removed new association';
  exception when raise_exception then
    if sqlerrm <> 'chronicle-changed' then raise; end if;
  end;
  assert exists (select 1 from public.match_chronicles where article_id=next_id and match_id=game);
  perform public.save_editorial_match_chronicle(replacement,false,null,null,game,null);
  assert not exists (select 1 from public.match_chronicles where match_id=game);
  assert (select count(*)=2 from public.editorial_articles where id in (first_id,next_id));
end;
$test$;
rollback;
