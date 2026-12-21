begin;

-- Keep verified finishes with their play evidence. They are private,
-- expire with a score correction and do not add a per-match request.
create or replace function public.liga_desk_fixtures_v3()
returns table (id uuid, matchday_id uuid, season text, round_no integer,
  home text, away text, kickoff_at timestamptz, status text, home_score integer,
  away_score integer, live_revision bigint, minute integer, live_started_at timestamptz,
  live_base_minute integer, is_clock_running boolean, archive jsonb, stories jsonb, coverage jsonb)
language sql stable security invoker set search_path=''
as $$
  select f.*,jsonb_strip_nulls(jsonb_build_object(
    'source',k.fixture_no,'article',k.article_id,'ready',k.lineups is not null,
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

create or replace function public.liga_write_body_v1(
  p_match uuid, p_round uuid, p_kickoff timestamptz, p_version bigint, p_status text,
  p_home integer, p_away integer, p_article uuid, p_label text, p_edited timestamptz,
  p_source text, p_cursor integer, p_keys jsonb, p_text text,
  p_title text, p_subtitle text, p_fault jsonb)
returns table(edited timestamptz,heading boolean)
language plpgsql security invoker set search_path=''
as $$
declare
  m public.matches%rowtype;
  k public.liga_match_coverage%rowtype;
  a public.editorial_articles%rowtype;
  base text;
  prefix text;
  stamp timestamptz;
  promote boolean;
begin
  if (p_status in ('live','halftime') and p_source ~ '^[0-9]{4,14}$'
      and p_label like 'DIRETO | %' and p_cursor between 10100 and 29000
      and jsonb_typeof(p_keys)='array' and jsonb_array_length(p_keys) between 1 and 16
      and not exists(select from jsonb_array_elements_text(p_keys) x
        where x is null or x !~ '^([0-9]{1,15}|shots|bike:[a-f0-9]{64})$')
      and exists(select from jsonb_array_elements_text(p_keys) x where x !~ '^bike:')
      and (select count(*) from jsonb_array_elements_text(p_keys) x where x like 'bike:%')<=p_home+p_away
      and length(p_text) between 12 and 4800 and p_text !~ '[<>]'
      and ((p_title is null and p_subtitle is null) or
        (length(p_title) between 5 and 145 and length(p_subtitle) between 4 and 320
          and (p_title||p_subtitle) !~ '[<>]'))
      and (p_fault is null or (jsonb_typeof(p_fault)='object' and length(p_fault::text)<400
        and p_keys ? (p_fault->>'id') and length(p_fault->>'name') between 2 and 65))
    ) is not true then return; end if;
  select t.* into m from public.matches t join public.competitions c on c.id=t.competition_id
    where t.id=p_match and t.matchday_id=p_round and t.manual_override and c.slug='liga-portugal'
      and t.kickoff_at=p_kickoff and t.kickoff_at between now()-interval '5 hours' and now()
      and t.status=p_status and t.live_revision=p_version and t.home_score=p_home and t.away_score=p_away
      and (t.status<>'live' or t.is_clock_running) for update of t;
  if not found then return; end if;
  select * into k from public.liga_match_coverage where match_id=m.id and article_id=p_article
    and published_report_at is null for update;
  if not found or p_cursor<coalesce(k.live_cursor,0) or (k.live_source is not null and k.live_source<>p_source)
    or exists(select from public.match_chronicles x where x.match_id=m.id or x.article_id=p_article)
    then return; end if;
  base := coalesce(k.live_intro,'')||coalesce(k.lineups,'')||coalesce(k.original_body,'');
  prefix := p_text||E'\n\n';
  if prefix=k.live_body then
    -- A rollout can find an already verified sentence without a receipt.
    -- Bind evidence only if the automatic body and article are untouched.
    if p_keys is distinct from k.live_keys and exists(
      select from jsonb_array_elements_text(p_keys) x where x like 'bike:%')
      and exists(select from public.editorial_articles where id=p_article and status='published'
        and label=p_label and updated_at=p_edited and body=prefix||base for update)
    then
      update public.liga_match_coverage set live_keys=p_keys where match_id=m.id;
      return query select p_edited,false;
    end if;
    return;
  end if;
  select * into a from public.editorial_articles where id=p_article and status='published'
    and matchday_id=p_round and competition_id=m.competition_id and season_id=m.season_id
    and label=p_label and updated_at=p_edited and body=coalesce(k.live_body,'')||base for update;
  if not found then return; end if;
  promote := coalesce(p_title is not null and p_subtitle is not null
    and a.title=k.live_title and a.subtitle=k.live_subtitle
    and (a.title,a.subtitle) is distinct from (p_title,p_subtitle),false);
  update public.editorial_articles set body=prefix||base,updated_at=now(),
    title=case when promote then p_title else title end,
    subtitle=case when promote then p_subtitle else subtitle end
    where id=p_article returning updated_at into stamp;
  update public.liga_match_coverage set live_body=prefix,live_body_at=stamp,live_source=p_source,
    live_cursor=p_cursor,live_keys=p_keys,live_fault=p_fault,
    live_title=case when promote then p_title else live_title end,
    live_subtitle=case when promote then p_subtitle else live_subtitle end,
    live_heading_at=case when promote then stamp else live_heading_at end
    where match_id=m.id;
  if promote then perform public.sync_editorial_article_live_snapshots_v15(p_article,a.slug); end if;
  return query select stamp,promote;
end;
$$;

commit;
