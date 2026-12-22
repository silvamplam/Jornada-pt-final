-- Store all corroborated actions of a full match, including added time.
-- Same RPC, row locks, source, correction and manual edit checks as before.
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
      and jsonb_typeof(p_keys)='array' and jsonb_array_length(p_keys) between 1 and 256
      and not exists(select from jsonb_array_elements_text(p_keys) x
        where x is null or x !~ '^([0-9]{1,15}|shots|shape|bike:[a-f0-9]{64})$')
      and exists(select from jsonb_array_elements_text(p_keys) x where x !~ '^bike:')
      and (select count(*) from jsonb_array_elements_text(p_keys) x where x like 'bike:%')<=p_home+p_away
      and length(p_text) between 12 and 24000 and p_text !~ '[<>]'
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
