begin;

-- A version is a transport validator only. It never authorizes a write or
-- replaces a workspace/reconciliation token. Always hash the actual projection,
-- including deletions, scheduling windows and computed fields.
create function jornada_private.egress_response_v1(doc jsonb, known text)
returns table(revision text, payload jsonb)
language sql immutable security invoker set search_path = ''
as $$
  with stamp as materialized (select pg_catalog.md5(doc::text) as tag)
  select tag, case when tag is distinct from known then doc end from stamp
$$;
revoke all on function jornada_private.egress_response_v1(jsonb,text) from public, anon, authenticated;
grant execute on function jornada_private.egress_response_v1(jsonb,text) to service_role;

-- The public reader needs the placement graph and its sources, not the editor's
-- unplaced inventory or the token that guards edits. Keep the v22 validator,
-- including conflicts with explicit bank selections and state memory.
create function jornada_private.public_layout_projection_v1(p_matchday_id uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  with authority as materialized (
    select matchday_id, profile_key, cutover_at
    from jornada_private.matchday_live_layout_physical_cutovers where matchday_id = p_matchday_id
  ), placed as materialized (
    select id, matchday_id, bank_item_id, placement_type, zone_id, slot_position, created_at, updated_at
    from public.matchday_live_layout_placements
    where matchday_id = p_matchday_id and exists (select from authority)
  ), bank as materialized (
    select b.id, b.matchday_id, b.source_type, b.source_id, b.status, b.title,
      null::text as label, null::text as subtitle, null::text as image_url, null::text as link_url,
      b.automatic_eligible, b.editorially_worked_at, b.classification_key, b.classification_source,
      b.classified_at, b.continuity_source_matchday_id, b.continuity_source_composition_id,
      exists (
        select from public.matchday_editorial_profile_manual_overrides o
        where o.matchday_id = b.matchday_id and o.profile_key = 'public_physical_reader_v1'
          and o.placement_target = 'bank'
          and lower(btrim(o.source_type)) = lower(btrim(b.source_type))
          and lower(btrim(o.source_id)) = lower(btrim(b.source_id))
      ) as is_explicit_bank
    from public.matchday_editorial_bank_items b
    where b.matchday_id = p_matchday_id and b.id in (select bank_item_id from placed)
  ), memory as materialized (
    select matchday_id, bank_item_id, memory_kind, recorded_at
    from public.matchday_live_layout_bank_item_state_memory
    where matchday_id = p_matchday_id and bank_item_id in (select bank_item_id from placed)
  ), settings as (
    select s.matchday_id, s.faixa_slot_count, s.headline_title_color, s.latest_zone_placement,
      s.latest_zone_title, s.latest_zone_mode, s.latest_zone_title_color, s.video_module_active,
      s.created_at, s.updated_at, jornada_private.live_column_groups_json(p_matchday_id) as column_groups,
      coalesce(s.faixa_public_title, '') as faixa_public_title,
      coalesce(e.roundup_video_heading, '') as roundup_video_heading,
      coalesce(e.video_highlight_section_title, '') as video_highlight_section_title
    from public.matchday_live_layout_workspace_settings s
    left join public.matchday_editorials e on e.matchday_id = s.matchday_id
    where s.matchday_id = p_matchday_id
  ), articles as (
    select a.id, a.slug, a.status, a.label, a.title, a.subtitle, a.image_url, a.author,
      a.published_at, public.liga_opening_time(a) as liga_opening_time
    from public.editorial_articles a
    where a.status = 'published' and a.id in (
      select case when btrim(source_id) ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
        then btrim(source_id)::uuid end
      from bank where lower(btrim(source_type)) = 'editorial_article'
    )
  )
  select jsonb_build_object(
    'physical_cutover', (select to_jsonb(c) from authority c),
    'workspace_settings', (select to_jsonb(s) from settings s),
    'zones', array(select z from (
      select id, matchday_id, public_title, public_title_color, visual_family
      from public.matchday_live_layout_zones where matchday_id = p_matchday_id order by id
    ) z),
    'blocks', array(select b from (
      select id, matchday_id, block_type, zone_id, sort_order
      from public.matchday_live_layout_blocks where matchday_id = p_matchday_id order by sort_order, id
    ) b),
    'placements', array(select p from placed p order by placement_type, zone_id nulls first, slot_position, bank_item_id, id),
    'bank_items', array(select b from bank b order by id),
    'state_memory', array(select m from memory m order by bank_item_id),
    'explicit_bank_item_ids', array(select id from bank where is_explicit_bank order by id),
    'displaced_bank_item_ids', array(select bank_item_id from memory where memory_kind = 'displaced' order by bank_item_id),
    'worked_bank_item_ids', array(select id from bank where editorially_worked_at is not null order by id),
    'legacy_zone_projection', array(select l from (
      select matchday_id, legacy_zone_key, zone_id
      from jornada_private.matchday_live_layout_zone_legacy_projection
      where matchday_id = p_matchday_id order by legacy_zone_key
    ) l),
    'latest_companion', (select jsonb_build_object('matchday_id', matchday_id, 'zone_id', zone_id,
      'created_at',created_at, 'updated_at',updated_at)
      from public.matchday_live_layout_latest_companion where matchday_id = p_matchday_id),
    'assignments', array(select jsonb_build_object('profile_key', profile_key)
      from public.matchday_editorial_profile_assignments where matchday_id = p_matchday_id limit 2),
    'articles', array(select a from articles a order by id)
  )
$$;
revoke all on function jornada_private.public_layout_projection_v1(uuid) from public, anon, authenticated;
grant execute on function jornada_private.public_layout_projection_v1(uuid) to service_role;

-- Pre-bound invoker wrappers. No change to schema USAGE or table privileges.
create function public.read_public_layout_v1(p_matchday_id uuid, p_known text default null)
returns table(revision text, payload jsonb)
language sql stable security invoker set search_path = ''
begin atomic
  select * from jornada_private.egress_response_v1(
    jornada_private.public_layout_projection_v1(p_matchday_id), p_known);
end;
revoke all on function public.read_public_layout_v1(uuid,text) from public, anon, authenticated;
grant execute on function public.read_public_layout_v1(uuid,text) to service_role;

-- Compact, lossless tuples. Preserve raw status, dates and scores and let the
-- existing TypeScript code apply all eligibility, form and tie-break rules.
create function public.read_classification_matches_v1(p_season_id uuid, p_day_ids uuid[], p_known text default null)
returns table(revision text, payload jsonb)
language sql stable security invoker set search_path = ''
begin atomic
  with games as materialized (
    select id, matchday_id, home_team_id, away_team_id, scheduled_date, kickoff_at, status, home_score, away_score
    from public.matches
    where season_id = p_season_id and matchday_id = any(p_day_ids)
    order by id limit 1000
  ), teams as (
    select array(select home_team_id from games union select away_team_id from games order by 1) as ids
  )
  select result.* from teams cross join lateral jornada_private.egress_response_v1(
    jsonb_build_object('teams', teams.ids, 'games', array(
      select jsonb_build_array(array_position(p_day_ids, g.matchday_id) - 1,
        array_position(teams.ids, g.home_team_id) - 1, array_position(teams.ids, g.away_team_id) - 1,
        g.scheduled_date, g.kickoff_at, g.status, g.home_score, g.away_score)
      from games g order by g.id
    )), p_known
  ) result;
end;
revoke all on function public.read_classification_matches_v1(uuid,uuid[],text) from public, anon, authenticated;
grant execute on function public.read_classification_matches_v1(uuid,uuid[],text) to service_role;


-- Preserve the exact editing token and complete inventory, including unplaced
-- items. The public projection must never be reused as editing authority.
create function public.read_desk_workspace_v1(p_matchday_id uuid, p_profile_key text, p_known text default null)
returns table(revision text, payload jsonb)
language sql stable security invoker set search_path = ''
begin atomic
  select result.* from public.read_matchday_live_layout_workspace_v22(p_matchday_id, p_profile_key) w
  cross join lateral jornada_private.egress_response_v1(to_jsonb(w), p_known) result;
end;
revoke all on function public.read_desk_workspace_v1(uuid,text,text) from public, anon, authenticated;
grant execute on function public.read_desk_workspace_v1(uuid,text,text) to service_role;

-- Read all tracking rows once, in the existing order. The old paginated RPC
-- evaluates the same projection once per 1000 rows and repeats 35 keys per item.
create function public.read_desk_tracking_v1(p_matchday_id uuid, p_profile_key text, p_known text default null)
returns table(revision text, payload jsonb)
language sql stable security invoker set search_path = ''
begin atomic
  select * from jornada_private.egress_response_v1(
    to_jsonb(array(
      select jsonb_build_array(
        r.bank_item_id, r.source_type, r.source_id, r.label,
        r.title, r.subtitle, r.image_url, r.link_url,
        r.bank_status, r.automatic_eligible, r.classification_key, r.classification_source,
        r.classified_at, r.article_id, r.article_published_at, r.article_updated_at,
        r.has_automatic_state, r.automatic_zone_key, r.automatic_sort_order, r.placement_count,
        r.transversal_conflict, r.memory_kind, r.history_unknown, r.memory_placement_conflict,
        r.is_explicit_bank, r.bank_placement_conflict, r.editorial_state, r.placement_id,
        r.placement_type, r.zone_id, r.placement_zone_key, r.slot_position,
        r.placement_created_at, r.state_recorded_at, r.inactive_historical_count
      )
      from public.read_matchday_live_desk_aggregate_tracking(p_matchday_id,p_profile_key) with ordinality r
      order by r.ordinality
    )), p_known
  );
end;
revoke all on function public.read_desk_tracking_v1(uuid,text,text) from public, anon, authenticated;
grant execute on function public.read_desk_tracking_v1(uuid,text,text) to service_role;

commit;
