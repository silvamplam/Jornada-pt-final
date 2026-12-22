begin;

-- A report keeps the lead of its live article. The desk can still replace
-- the headline or move the article. No saved placements are rewritten.
create or replace function public.liga_opening_time(public.editorial_articles)
returns timestamptz language plpgsql stable security invoker set search_path=''
as $$
declare
  in_play boolean := $1.label ~ '^(ONZES|DIRETO) [|] ';
begin
  if $1.label is null or (not in_play and $1.label !~ ' [0-9]{1,2}-[0-9]{1,2} ') then return null; end if;
  return (select m.kickoff_at from public.liga_match_coverage k
    join public.matches m on k.match_id=m.id
    where k.article_id=$1.id and m.matchday_id=$1.matchday_id and m.manual_override
      and k.nominated_at is not null
      and ((in_play and m.status in ('scheduled','live','halftime') and k.published_report_at is null
        and m.kickoff_at between now()-interval '5 hours' and now()+interval '90 minutes')
        or (not in_play and m.status='finished' and k.published_report_at is not null
          and $1.status='published' and strpos($1.label,' '||m.home_score||'-'||m.away_score||' ')>0
          and exists(select from public.match_chronicles c where c.match_id=m.id and c.article_id=k.article_id)))
      and exists(select from public.teams t where t.id in (m.home_team_id,m.away_team_id)
        and t.slug in ('fc-porto','benfica','sporting'))
      and not exists(select from public.matchday_live_layout_placements p
        where p.matchday_id=m.matchday_id and p.placement_type='opening' and p.slot_position between 1 and 4
          and p.updated_at>k.nominated_at
          and (p.slot_position=1 or exists (
            select from public.matchday_editorial_bank_items b where b.id=p.bank_item_id
              and b.matchday_id=p.matchday_id and b.source_type='editorial_article'
              and b.source_id=k.article_id::text))));
end;
$$;
commit;
