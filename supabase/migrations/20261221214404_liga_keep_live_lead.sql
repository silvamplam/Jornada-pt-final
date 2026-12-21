begin;

-- Keep the temporary lead while neighbouring articles change. Respect an
-- explicit change of the lead or a move of the active article itself.
-- The physical layout, the right-hand slot and past editions stay untouched.
create or replace function public.liga_opening_time(public.editorial_articles)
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
          and p.updated_at>k.nominated_at
          and (p.slot_position=1 or exists (
            select from public.matchday_editorial_bank_items b where b.id=p.bank_item_id
              and b.matchday_id=p.matchday_id and b.source_type='editorial_article'
              and b.source_id=k.article_id::text))));
end;
$$;
commit;
