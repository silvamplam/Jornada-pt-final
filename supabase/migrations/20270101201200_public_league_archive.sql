-- The publication belongs to a round even after the desk removes its placement.
-- Only the server receives the club choices. Never load the body or image here.
create or replace function public.read_public_league_archive_v1(
  p_matchday_id uuid,
  p_known text default null
)
returns table (revision text, payload jsonb)
language sql stable security invoker
set search_path = ''
as $archive$
  with stories as materialized (
    select coalesce(jsonb_agg(
      jsonb_build_array(a.slug, a.title, a.label, a.published_at, a.club_ids)
      order by a.published_at desc nulls last, a.id
    ), '[]'::jsonb) as items
    from public.editorial_articles a
    where a.matchday_id = p_matchday_id
      and a.status = 'published'
      and btrim(a.slug) <> '' and btrim(a.title) <> ''
      and exists (
        select 1
        from public.matchdays m
        join public.matchday_editorial_desk_control d on d.matchday_id = m.id
        join public.seasons s on s.id = m.season_id
        join public.competitions c on c.id = s.competition_id
        where m.id = p_matchday_id and d.is_managed is true
          and c.slug = 'liga-portugal' and c.is_active is true
          and (s.is_current is true or current_date between s.starts_on and s.ends_on)
      )
  ), versioned as materialized (
    select md5(items::text) as token, items from stories
  )
  select token, case when token is distinct from p_known then items end
  from versioned;
$archive$;

revoke all on function public.read_public_league_archive_v1(uuid, text) from public, anon, authenticated;
grant execute on function public.read_public_league_archive_v1(uuid, text) to service_role;
notify pgrst, 'reload schema';
