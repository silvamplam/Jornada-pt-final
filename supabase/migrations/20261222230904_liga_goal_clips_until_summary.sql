begin;
-- The existing publication batch serves the confirmed goals until the
-- public strip can offer a playable full summary. A chronicle alone is
-- not a video. Leave summary eligibility and duplicate checks to the reader.
create or replace function public.liga_reader_links_v6(p_ids uuid[])
returns table(match_id uuid,title text,video_url text,type text,status text,is_embeddable boolean,
  chronicle text,lineups_at timestamptz,report_at timestamptz,photo_at timestamptz,photo_stage text,
  body_at timestamptz,heading_at timestamptz,live_copy jsonb,report_pending boolean,goal_clips jsonb,kickoff_notice jsonb)
language sql stable security invoker set search_path=''
as $$
  select r.*,case when m.status='finished' or
    (m.status in ('live','halftime') and m.kickoff_at between now()-interval '5 hours' and now())
    then k.goal_clips end,
    case when m.status='scheduled' and (k.kickoff_notice->>'kickoff')::timestamptz=m.kickoff_at
      and (k.kickoff_notice->>'checked')::timestamptz>now()-interval '85 seconds' then k.kickoff_notice end
  from public.liga_reader_links_v4(p_ids) r
  join public.matches m on m.id=r.match_id
  left join public.liga_match_coverage k on k.match_id=r.match_id
$$;
commit;
