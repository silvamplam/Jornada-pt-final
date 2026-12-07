create function public.match_strip_physical_video_state(day public.matchdays)
returns text
language sql stable security definer
set search_path = ''
as $$
  select case
    when cutover.matchday_id is null then
      case when settings.matchday_id is not null or exists (
        select 1 from public.matchday_live_layout_zones z
        where z.matchday_id = day.id and not exists (
          select 1 from jornada_private.matchday_live_layout_zone_legacy_projection legacy
          where legacy.matchday_id = z.matchday_id and legacy.zone_id = z.id
        )
      ) then 'unavailable' else 'legacy' end
    when settings.video_module_active and assignment.profile_key = cutover.profile_key
      and exists (
        select 1 from public.matchday_live_layout_blocks block
        where block.matchday_id = day.id and block.block_type = 'video'
      ) and exists (
        select 1 from public.matchday_live_layout_placements placement
        join public.matchday_editorial_bank_items bank
          on bank.matchday_id = placement.matchday_id and bank.id = placement.bank_item_id
        join public.editorial_articles article on article.id::text = bank.source_id
        where placement.matchday_id = day.id and placement.placement_type = 'video_highlight'
          and placement.slot_position = 1 and bank.source_type = 'editorial_article' and bank.status = 'active'
          and article.status = 'published' and btrim(article.slug) <> '' and btrim(article.title) <> ''
          and btrim(article.subtitle) <> '' and btrim(article.image_url) <> ''
      ) then 'published'
    else 'unavailable'
  end
  from (select day.id as id) requested
  left join jornada_private.matchday_live_layout_physical_cutovers cutover on cutover.matchday_id = requested.id
  left join public.matchday_live_layout_workspace_settings settings on settings.matchday_id = requested.id
  left join public.matchday_editorial_profile_assignments assignment on assignment.matchday_id = requested.id;
$$;

revoke all on function public.match_strip_physical_video_state(public.matchdays) from public, anon, authenticated;
grant execute on function public.match_strip_physical_video_state(public.matchdays) to service_role;
notify pgrst, 'reload schema';
