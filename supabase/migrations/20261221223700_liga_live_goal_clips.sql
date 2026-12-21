begin;
-- Transient, verified goal players live apart from the one full-time summary.
alter table public.liga_match_coverage add column goal_clips jsonb
  check (jsonb_typeof(goal_clips)='array' and jsonb_array_length(goal_clips)<=5);

create or replace function public.liga_desk_fixtures_v3()
returns table (id uuid, matchday_id uuid, season text, round_no integer,
  home text, away text, kickoff_at timestamptz, status text, home_score integer,
  away_score integer, live_revision bigint, minute integer, live_started_at timestamptz,
  live_base_minute integer, is_clock_running boolean, archive jsonb, stories jsonb, coverage jsonb)
language sql stable security invoker set search_path=''
as $$
  select f.*,jsonb_strip_nulls(jsonb_build_object(
    'clips',case when f.status in ('live','halftime') then k.goal_clips end,
    'source',k.fixture_no,'article',k.article_id,'ready',k.lineups is not null,
    'squad',case when k.article_id is not null and k.published_report_at is null
      and (f.status in ('live','halftime') or (f.status='scheduled' and f.kickoff_at<=now()))
      then k.lineups end,
    'bodyHash',encode(sha256(convert_to(k.live_body,'UTF8')),'hex'),
    'hadShotBalance',k.live_keys ? 'shots',
    'bodyCursor',k.live_cursor,'bodySource',k.live_source,'bodyFault',k.live_fault,
    'techniques',(select jsonb_agg(x order by x) from jsonb_array_elements_text(k.live_keys) x
      where x like 'bike:%' and f.status in ('live','halftime')),
    'bodyIntroUntil',k.live_intro_until,
    'approvedPhoto',case when f.archive is not null then k.approved_photo end,
    'bodyBlocked',case when f.status in ('live','halftime') and k.article_id is not null then
      not exists(select from public.editorial_articles a where a.id=k.article_id and a.status='published'
        and a.body=coalesce(k.live_body,'')||coalesce(k.live_intro,'')||coalesce(k.lineups,'')||coalesce(k.original_body,'')) end,
    'previews',case when k.article_id is null and f.status<>'finished'
      then (select jsonb_agg(to_jsonb(p)) from public.liga_opening_previews_v1(f.matchday_id) p) end,
    'linked',exists(select from public.match_chronicles r where r.match_id=f.id),
    'summary',case when f.status='finished' then exists(select from public.matchday_roundup_items r
      where r.matchday_id=f.matchday_id and r.match_id=f.id) end,
    'report',case when f.status='finished' and f.kickoff_at>now()-interval '5 hours'
      and k.published_report_at is null then (select jsonb_build_object('id',a.id,'label',a.label,'version',a.updated_at)
        from public.editorial_articles a where a.id=k.article_id and a.matchday_id=f.matchday_id
        and a.status='published' and a.label ~* '^(onzes|direto) *[|]') end))
  from public.liga_desk_fixtures_v2() f left join public.liga_match_coverage k on k.match_id=f.id
$$;


-- Guard against late workers, score reversals and changes of game.
create function public.liga_goal_clips_v1(p_id uuid,p_kickoff timestamptz,p_home int,p_away int,p_old jsonb,p_new jsonb)
returns void language plpgsql security invoker set search_path=''
as $$
begin
  perform 1 from public.matches m join public.competitions c on c.id=m.competition_id
    where m.id=p_id and c.slug='liga-portugal' and m.status in ('live','halftime')
    and m.kickoff_at=p_kickoff and m.home_score=p_home and m.away_score=p_away for update of m;
  if not found or p_new is null then return; end if;
  insert into public.liga_match_coverage as k(match_id,goal_clips) values(p_id,p_new)
    on conflict(match_id) do update set goal_clips=excluded.goal_clips
    where coalesce(k.goal_clips,'[]'::jsonb)=p_old and k.goal_clips is distinct from p_new;
end $$;

create function public.liga_reader_links_v5(p_ids uuid[])
returns table(match_id uuid,title text,video_url text,type text,status text,is_embeddable boolean,
  chronicle text,lineups_at timestamptz,report_at timestamptz,photo_at timestamptz,photo_stage text,
  body_at timestamptz,heading_at timestamptz,live_copy jsonb,report_pending boolean,goal_clips jsonb)
language sql stable security invoker set search_path=''
as $$
  select r.*,case when m.status in ('live','halftime') and m.kickoff_at between now()-interval '5 hours' and now()
    then k.goal_clips end
  from public.liga_reader_links_v4(p_ids) r
  join public.matches m on m.id=r.match_id
  left join public.liga_match_coverage k on k.match_id=r.match_id
$$;
revoke all on function public.liga_goal_clips_v1(uuid,timestamptz,int,int,jsonb,jsonb),
  public.liga_reader_links_v5(uuid[]) from public,anon,authenticated;
grant execute on function public.liga_goal_clips_v1(uuid,timestamptz,int,int,jsonb,jsonb),
  public.liga_reader_links_v5(uuid[]) to service_role;
notify pgrst,'reload schema';
commit;
