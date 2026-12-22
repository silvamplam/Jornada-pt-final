begin;
-- Transient notice, independent of the scoreboard and of newsroom copy.
alter table public.liga_match_coverage add column kickoff_notice jsonb;
create function public.liga_kickoff_notice_v1(p_id uuid,p_kickoff timestamptz,p_article uuid,p_code text,p_checked timestamptz)
returns void language plpgsql security invoker set search_path=''
as $$
begin
  if (p_code in ('waiting','tribute','fog','rain','light','pitch','fans','emergency','video')
    and p_checked between now()-interval '45 seconds' and now()+interval '5 seconds'
    and p_kickoff between p_checked-interval '3 hours' and p_checked-interval '30 seconds') is not true then return; end if;
  perform 1 from public.matches m join public.competitions c on m.competition_id=c.id
    where m.id=p_id and m.status='scheduled' and m.kickoff_at=p_kickoff and m.manual_override
      and c.slug='liga-portugal' and m.home_score is null and m.away_score is null for update of m;
  if not found then return; end if;
  update public.liga_match_coverage as k
    set kickoff_notice=jsonb_build_object('kickoff',p_kickoff,'checked',p_checked,'reason',p_code)
    where k.match_id=p_id and k.article_id=p_article and k.lineups is not null and k.published_report_at is null
      and (k.kickoff_notice is null or (k.kickoff_notice->>'checked')::timestamptz<p_checked);
end $$;

-- Use the same read as photos and headlines. No changes to the three-second
-- score request, match revisions or the frequency of the automation.
create function public.liga_reader_links_v6(p_ids uuid[])
returns table(match_id uuid,title text,video_url text,type text,status text,is_embeddable boolean,
  chronicle text,lineups_at timestamptz,report_at timestamptz,photo_at timestamptz,photo_stage text,
  body_at timestamptz,heading_at timestamptz,live_copy jsonb,report_pending boolean,goal_clips jsonb,kickoff_notice jsonb)
language sql stable security invoker set search_path=''
as $$
  select r.*,case when m.status in ('live','halftime') and m.kickoff_at between now()-interval '5 hours' and now()
    then k.goal_clips end,
    case when m.status='scheduled' and (k.kickoff_notice->>'kickoff')::timestamptz=m.kickoff_at
      and (k.kickoff_notice->>'checked')::timestamptz>now()-interval '85 seconds' then k.kickoff_notice end
  from public.liga_reader_links_v4(p_ids) r
  join public.matches m on m.id=r.match_id
  left join public.liga_match_coverage k on k.match_id=r.match_id
$$;
revoke all on function public.liga_kickoff_notice_v1(uuid,timestamptz,uuid,text,timestamptz),
  public.liga_reader_links_v6(uuid[]) from public,anon,authenticated;
grant execute on function public.liga_kickoff_notice_v1(uuid,timestamptz,uuid,text,timestamptz),
  public.liga_reader_links_v6(uuid[]) to service_role;
notify pgrst,'reload schema';
commit;
