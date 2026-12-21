begin;

-- Source numbers are Liga match numbers, never the positions of cards on the site.
-- A verified route can exist for hours without either starting XI.
create table public.liga_match_coverage (
  match_id uuid primary key references public.matches(id) on delete cascade,
  fixture_no smallint check (fixture_no between 1 and 9),
  article_id uuid unique references public.editorial_articles(id) on delete cascade,
  lineups text,
  original_body text,
  nominated_at timestamptz,
  lineup_title text,
  lineup_subtitle text,
  published_lineups_at timestamptz,
  published_report_at timestamptz
);
alter table public.liga_match_coverage enable row level security;
revoke all on public.liga_match_coverage from public,anon,authenticated;
grant select,insert,update on public.liga_match_coverage to service_role;

-- The four remaining routes were checked against the League's fixture sheets.
-- No scores, teamsheets or publication state are seeded.
insert into public.liga_match_coverage(match_id,fixture_no)
select m.id,v.num from (values
  ('2026-12-21 18:45Z'::timestamptz,7,'Rio Ave','Benfica'),
  ('2026-12-21 20:45Z'::timestamptz,5,'Famalicão','FC Porto'),
  ('2026-12-22 18:45Z'::timestamptz,4,'Braga','Académico de Viseu'),
  ('2026-12-22 20:45Z'::timestamptz,9,'Sporting','Estoril Praia')
) as v(kickoff,num,home,away)
join public.matches m on m.kickoff_at=v.kickoff and m.status='scheduled'
join public.teams h on m.home_team_id=h.id and h.name=v.home
join public.teams a on m.away_team_id=a.id and a.name=v.away
join public.matchdays d on m.matchday_id=d.id and d.number=15
join public.competitions c on m.competition_id=c.id and c.slug='liga-portugal';

-- The existing one-minute job is shared. Keep score and replay windows intact.
create or replace function jornada_private.liga_due_matches_v1()
returns table (match_id uuid)
language sql stable set search_path = ''
as $$
  select m.id from public.matches m
  join public.competitions c on c.id=m.competition_id and c.slug='liga-portugal'
  left join public.liga_match_coverage k on k.match_id=m.id
  where m.matchday_id is not null
    and m.kickoff_at between now() - interval '14 days' and now()+interval '90 minutes'
    and m.status in ('scheduled','live','halftime','finished')
    and (
      (m.status='scheduled' and m.manual_override and m.kickoff_at>now()
        and (k.lineups is null or extract(minute from now())::int % 5=0
             or m.kickoff_at<=now()+interval '3 minutes'))
      or
      (m.status in ('scheduled','live','halftime') and m.manual_override
        and m.kickoff_at<=now() and m.kickoff_at > now() - interval '5 hours'
        and (m.status <> 'live' or m.is_clock_running is true))
      or
      (m.status='finished' and m.kickoff_at<=now() and m.home_score is not null and m.away_score is not null
        and (
          (m.manual_override and m.kickoff_at>now()-interval '5 hours'
            and k.article_id is not null and k.published_report_at is null
            and not exists (select from public.match_chronicles r where r.match_id=m.id)
            and exists (select from public.editorial_articles a where a.id=k.article_id
              and a.status='published' and a.label ~* '^(onzes|direto) *[|]'))
          or (not exists (select 1 from public.matchday_roundup_items r
                          where r.matchday_id=m.matchday_id and r.match_id=m.id)
            and (m.kickoff_at > now() - interval '5 hours'
              or (m.kickoff_at > now() - interval '1 day' and extract(minute from now())::int % 5=0)
              or extract(minute from now())::int=0))
        ))
    )
$$;

-- Only the four central positions can nominate a preview. The article on
-- the right and its subject must never turn into a live report by inference.
create function public.liga_opening_previews_v1(p_round uuid)
returns table (id uuid, label text, version timestamptz, slot integer, press uuid)
language sql stable security invoker set search_path=''
as $$
  select a.id,a.label::text,a.updated_at,p.slot_position::int,c.match_id
  from public.matchday_live_layout_placements p
  join public.matchday_editorial_bank_items b on p.bank_item_id=b.id and b.matchday_id=p.matchday_id
  join public.editorial_articles a on b.source_type='editorial_article' and b.source_id=a.id::text
    and a.matchday_id=p.matchday_id and a.status='published' and nullif(btrim(a.image_url),'') is not null
  left join public.match_press_conferences c on c.article_id=a.id
  where p.matchday_id=p_round and p.placement_type='opening' and p.slot_position between 1 and 4
    and a.label ~* '^(antevisão|1[.ªaº ]+liga( portugal)?|conferência de imprensa) *[|]'
    and not exists (select from public.match_chronicles r where r.article_id=a.id)
$$;
revoke all on function public.liga_opening_previews_v1(uuid) from public,anon,authenticated;
grant execute on function public.liga_opening_previews_v1(uuid) to service_role;

create function public.liga_desk_fixtures_v3()
returns table (id uuid, matchday_id uuid, season text, round_no integer,
  home text, away text, kickoff_at timestamptz, status text, home_score integer,
  away_score integer, live_revision bigint, minute integer, live_started_at timestamptz,
  live_base_minute integer, is_clock_running boolean, archive jsonb, stories jsonb, coverage jsonb)
language sql stable security invoker set search_path=''
as $$
  select f.*,jsonb_strip_nulls(jsonb_build_object(
    'source',k.fixture_no,'article',k.article_id,'ready',k.lineups is not null,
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
revoke all on function public.liga_desk_fixtures_v3() from public,anon,authenticated;
grant execute on function public.liga_desk_fixtures_v3() to service_role;

-- Never send article bodies to the poller. Recheck the nomination, publishing
-- state, timestamp, round, fixture, and both sets of IDs under the match lock.
create function public.liga_lineups_v1(p_match uuid,p_round uuid,p_kickoff timestamptz,
  p_version bigint,p_number integer,p_article uuid,p_old_label text,p_edited timestamptz,
  p_copy jsonb,p_players jsonb)
returns table(published boolean)
language plpgsql security invoker set search_path=''
as $$
declare
  m public.matches%rowtype;
  a public.editorial_articles%rowtype;
  k public.liga_match_coverage%rowtype;
  base text;
  first_time boolean;
begin
  select t.* into m from public.matches t join public.competitions c on c.id=t.competition_id
    where t.id=p_match and t.matchday_id=p_round and t.manual_override and t.kickoff_at=p_kickoff
      and t.live_revision=p_version and c.slug='liga-portugal'
      and t.kickoff_at between now()-interval '20 minutes' and now()+interval '90 minutes'
      and (t.status='scheduled' or (t.status='live' and t.is_clock_running)) for update of t;
  if not found or p_number is null or p_number not between 1 and 9 then return; end if;
  select * into k from public.liga_match_coverage where match_id=p_match for update;
  if k.fixture_no is distinct from p_number and k.fixture_no is not null then return; end if;
  if p_copy is null then
    insert into public.liga_match_coverage(match_id,fixture_no) values(p_match,p_number)
      on conflict (match_id) do update set fixture_no=p_number where liga_match_coverage.fixture_no is null;
    return query select false; return;
  end if;
  if (p_copy->>'label' like 'ONZES | %' and length(p_copy->>'title') between 4 and 145
      and length(p_copy->>'subtitle') between 4 and 320 and length(p_copy->>'lineups') between 80 and 2100
      and jsonb_array_length(p_players->'home')=11 and jsonb_array_length(p_players->'away')=11
      and (select count(distinct value) from jsonb_array_elements_text((p_players->'home')||(p_players->'away'))
        where value ~ '^[1-9][0-9]*$')=22) is not true then return; end if;
  if k.lineups=p_copy->>'lineups' or (k.article_id is not null and k.article_id<>p_article)
    or exists (select from public.match_chronicles r where r.match_id=p_match or r.article_id=p_article)
    then return; end if;
  select e.* into a from public.editorial_articles e
    where e.id=p_article and e.matchday_id=p_round and e.season_id=m.season_id
      and e.competition_id=m.competition_id and e.status='published'
      and e.label=p_old_label and e.updated_at=p_edited and nullif(btrim(e.image_url),'') is not null for update;
  if not found then return; end if;
  first_time := k.article_id is null;
  if first_time then
    if m.status<>'scheduled' or not exists(select from public.liga_opening_previews_v1(p_round) v
        where v.id=a.id and (v.press is null or v.press=p_match)) then return; end if;
    base := case when nullif(btrim(a.body),'') is null then '' else
      E'\n\nAntes do jogo\n\n'||a.title||E'\n\n'||a.body end;
  else
    base := coalesce(k.original_body,'');
    if a.body is distinct from coalesce(k.lineups,'')||base
      or (m.status='scheduled' and (a.label<>p_copy->>'label'
         or (a.title,a.subtitle) is distinct from (k.lineup_title,k.lineup_subtitle)))
      or (m.status='live' and (k.lineups is not null or a.label not like 'DIRETO | %')) then return; end if;
  end if;
  update public.editorial_articles set
    label=case when m.status='scheduled' then p_copy->>'label' else a.label end,
    title=case when m.status='scheduled' then p_copy->>'title' else a.title end,
    subtitle=case when m.status='scheduled' then p_copy->>'subtitle' else a.subtitle end,
    image_caption=case when first_time and coalesce(a.image_caption,'') !~* '\marquivo\M'
      then 'Fotografia de arquivo. '||coalesce(a.image_caption,'') else a.image_caption end,
    body=(p_copy->>'lineups')||base,updated_at=now() where id=a.id;
  insert into public.liga_match_coverage(match_id,fixture_no,article_id,lineups,original_body,nominated_at,
    lineup_title,lineup_subtitle,published_lineups_at)
    values(p_match,p_number,a.id,p_copy->>'lineups',base,now(),p_copy->>'title',p_copy->>'subtitle',now())
  on conflict (match_id) do update set fixture_no=p_number,article_id=a.id,lineups=excluded.lineups,
    original_body=base,nominated_at=coalesce(liga_match_coverage.nominated_at,now()),
    lineup_title=excluded.lineup_title,lineup_subtitle=excluded.lineup_subtitle,
    published_lineups_at=now();
  perform public.sync_editorial_article_live_snapshots_v15(a.id,a.slug);
  return query select true;
end;
$$;
revoke all on function public.liga_lineups_v1(uuid,uuid,timestamptz,bigint,integer,uuid,text,timestamptz,jsonb,jsonb)
  from public,anon,authenticated;
grant execute on function public.liga_lineups_v1(uuid,uuid,timestamptz,bigint,integer,uuid,text,timestamptz,jsonb,jsonb)
  to service_role;

-- The last clock update, article and new rail link commit together. The same
-- entry point handles a confirmed kick-off when the league sheet arrived late.
create function public.liga_event_v1(
  p_match uuid, p_round uuid, p_kickoff timestamptz, p_version bigint, p_status text,
  p_change jsonb, p_article uuid, p_old_label text, p_edited timestamptz,
  p_label text, p_title text, p_subtitle text, p_preview boolean, p_report text)
returns table(live_revision integer,edited timestamptz,linked boolean)
language plpgsql security invoker set search_path=''
as $$
declare
  m public.matches%rowtype;
  a public.editorial_articles%rowtype;
  next_revision integer;
  written timestamptz;
  linked_now boolean := false;
  base text;
  finishing boolean := (p_change->>'status')='finished';
begin
  select t.* into m from public.matches t join public.competitions c on c.id=t.competition_id
    where t.id=p_match and t.matchday_id=p_round and t.manual_override and t.kickoff_at=p_kickoff
      and t.status=p_status and t.live_revision=p_version and c.slug='liga-portugal'
      and t.kickoff_at between now()-interval '5 hours' and now() for update of t;
  if not found then return; end if;
  if p_status='finished' and (not finishing or p_preview or m.home_score is distinct from (p_change->>'home_score')::int
      or m.away_score is distinct from (p_change->>'away_score')::int or not exists(
        select from public.liga_match_coverage k where k.match_id=p_match and k.article_id=p_article
        and k.published_report_at is null)) then return; end if;
  if not finishing and not p_preview then return; end if;
  if finishing and (length(p_report) between 40 and 6000 and length(p_title) between 4 and 145
    and length(p_subtitle) between 4 and 320 and length(p_label) between 5 and 140
    and strpos(p_label,' '||(p_change->>'home_score')||'-'||(p_change->>'away_score')||' ')>0) is not true
    then return; end if;
  select e.* into a from public.editorial_articles e
    where e.id=p_article and e.matchday_id=p_round and e.season_id=m.season_id
      and e.competition_id=m.competition_id and e.status='published' and e.updated_at=p_edited
      and e.label=p_old_label and nullif(btrim(e.image_url),'') is not null
      and not exists(select from public.match_chronicles r where r.match_id=p_match or r.article_id=e.id)
      and not exists(select from public.liga_match_coverage k where k.match_id=p_match
        and (k.published_report_at is not null or (k.article_id is not null and k.article_id<>e.id)))
    for update;
  if not found then return; end if;
  if p_preview then
    if not exists (select from public.liga_opening_previews_v1(p_round) v
      where v.id=a.id and (v.press is null or v.press=p_match))
      or (not finishing and (p_label like 'DIRETO | %' and length(p_title) between 4 and 145
        and length(p_subtitle) between 4 and 320) is not true) then return; end if;
    base := case when nullif(btrim(a.body),'') is null then '' else
      E'\n\nAntes do jogo\n\n'||a.title||E'\n\n'||a.body end;
  else
    if a.label !~* '(^|[|]) *(onzes( oficiais)?|(em )?direto|ao vivo) *([|]|$)' then return; end if;
    base := coalesce(a.body,'');
  end if;
  if p_status='finished' then
    next_revision := m.live_revision;
  else
    select s.live_revision,s.edited into next_revision,written
      from public.liga_score_copy_v1(p_match,p_round,p_kickoff,p_version,p_status,
        p_change,p_article,p_old_label,p_edited,p_label,p_title,p_subtitle) s;
    if not found then return; end if;
  end if;
  if finishing then
    insert into public.match_chronicles(match_id,article_id) values(p_match,a.id);
    linked_now := true;
    base := p_report||case when nullif(btrim(base),'') is not null then E'\n\n'||ltrim(base,E'\n ') else '' end;
  end if;
  update public.editorial_articles e set label=p_label,title=p_title,subtitle=p_subtitle,body=base,
    image_caption=case when p_preview and coalesce(a.image_caption,'') !~* '\marquivo\M'
      then 'Fotografia de arquivo. '||coalesce(a.image_caption,'') else a.image_caption end,
    updated_at=now() where e.id=a.id returning e.updated_at into written;
  insert into public.liga_match_coverage(match_id,article_id,original_body,nominated_at,published_report_at)
    values(p_match,a.id,case when p_preview and not finishing then base end,now(),case when finishing then now() end)
    on conflict(match_id) do update set article_id=a.id,
      original_body=coalesce(liga_match_coverage.original_body,excluded.original_body),
      nominated_at=coalesce(liga_match_coverage.nominated_at,now()),
      published_report_at=excluded.published_report_at;
  perform public.sync_editorial_article_live_snapshots_v15(a.id,a.slug);
  return query select next_revision,written,linked_now;
end;
$$;
revoke all on function public.liga_event_v1(uuid,uuid,timestamptz,bigint,text,jsonb,uuid,text,timestamptz,text,text,text,boolean,text)
  from public,anon,authenticated;
grant execute on function public.liga_event_v1(uuid,uuid,timestamptz,bigint,text,jsonb,uuid,text,timestamptz,text,text,text,boolean,text)
  to service_role;

-- Extend the one cached read for videos with the public article address and
-- publication times. No article text or unpublished destination leaves the DB.
create function public.liga_reader_links_v1(p_ids uuid[])
returns table(match_id uuid,title text,video_url text,type text,status text,is_embeddable boolean,
  chronicle text, lineups_at timestamptz, report_at timestamptz)
language sql stable security invoker set search_path=''
as $$
  select m.id,r.title::text,r.video_url::text,r.type::text,r.status::text,r.is_embeddable,
    e.slug::text,case when m.status='scheduled' and x.id is not null then k.published_lineups_at end,
    case when e.id=k.article_id then k.published_report_at end
  from public.matches m
  left join public.liga_match_coverage k on k.match_id=m.id
  left join public.editorial_articles x on x.id=k.article_id and x.status='published' and x.label like 'ONZES | %'
  left join public.match_chronicles l on l.match_id=m.id
  left join public.editorial_articles e on e.id=l.article_id and e.status='published'
  left join public.matchday_roundup_items r on r.match_id=m.id and r.status='published'
    and r.type in ('video','resumo') and r.is_embeddable is true
  where m.id=any(p_ids) and cardinality(p_ids)<=50
$$;
revoke all on function public.liga_reader_links_v1(uuid[]) from public,anon,authenticated;
grant execute on function public.liga_reader_links_v1(uuid[]) to service_role;

-- Only project the temporary lead while the editor's opening order is
-- unchanged. Never move a physical placement or alter a historical edition.
create function public.liga_opening_time(public.editorial_articles)
returns timestamptz language plpgsql stable security invoker set search_path=''
as $$
begin
  if $1.label is null or $1.label !~ '^(ONZES|DIRETO) [|] ' then return null; end if;
  return (select m.kickoff_at from public.liga_match_coverage k
    join public.matches m on k.match_id=m.id
    where k.article_id=$1.id and m.matchday_id=$1.matchday_id and m.manual_override
      and m.status in ('scheduled','live','halftime') and k.published_report_at is null
      and m.kickoff_at between now()-interval '5 hours' and now()+interval '90 minutes'
      and exists(select from public.teams t where t.id in (m.home_team_id,m.away_team_id)
        and t.slug in ('fc-porto','benfica','sporting'))
      and not exists(select from public.matchday_live_layout_placements p
        where p.matchday_id=m.matchday_id and p.placement_type='opening' and p.slot_position between 1 and 4
          and p.updated_at>k.nominated_at));
end;
$$;
revoke all on function public.liga_opening_time(public.editorial_articles) from public,anon,authenticated;
grant execute on function public.liga_opening_time(public.editorial_articles) to service_role;
notify pgrst,'reload schema';
commit;
