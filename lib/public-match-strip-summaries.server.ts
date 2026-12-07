import { isHistoricalPublishedReferenceCompositionAuthority } from "./editorial-reference-composition-publication";
import { publicMatchSummariesByMatchId, type PublicMatchSummary } from "./public-match-summary-links";
import { isPublishedMatchSummaryHighlight } from "./public-match-summary-highlight.server";
import { resolvePublicMatchdayEditorialAuthority } from "./public-matchday-editorial";
import { readPublicMatchdayThematicSnapshot } from "./public-matchday-thematic";
import { readPublishedHeadlineMedia, type PublicMatchdayEditorial, type PublicReferenceComposition } from "./public-matchday";
import { fetchSupabaseAdminTable } from "./supabase";

type SummaryRow = Parameters<typeof publicMatchSummariesByMatchId>[0][number];
type StripEdition = {
  id: string;
  physical_state: "published" | "unavailable" | "legacy";
  season: { competition: { slug: string } };
  desk: { is_managed: boolean } | null;
  transition: { source_composition_id: string } | null;
  composition: (Pick<PublicReferenceComposition, "id" | "presentation_mode"> & { highlight: { link_url_snapshot: string | null }[] })[];
  editorial: Pick<PublicMatchdayEditorial, "complementary_mode" | "complementary_status"
    | "complementary_title" | "complementary_text" | "complementary_image_url" | "complementary_link_url"> | null;
  roundup: SummaryRow[];
};

async function canOpenSummary(day: StripEdition) {
  const ref = day.composition[0];
  const managed = day.desk?.is_managed ?? null;
  const authority = resolvePublicMatchdayEditorialAuthority({
    editorialReadKind: day.physical_state === "legacy" ? "legacy" : "physical",
    sourceDeskIsManaged: managed === true,
    hasPublishedReferenceComposition: Boolean(ref),
    historicalRepublishedReferenceComposition: isHistoricalPublishedReferenceCompositionAuthority({
      hasContinuityTransition: Boolean(day.transition),
      sourceDeskIsManaged: managed,
      sourceCompositionId: day.transition?.source_composition_id ?? null,
      currentPublishedCompositionId: ref?.id ?? null,
      currentPublishedCompositionPresentationMode: ref?.presentation_mode ?? null,
    }),
  });
  if (authority === "published_reference_composition") return isPublishedMatchSummaryHighlight(ref.highlight[0]?.link_url_snapshot ?? null);
  if (day.physical_state !== "legacy") return day.physical_state === "published";

  const editorial = day.editorial;
  if (editorial?.complementary_mode !== "roundup_video" || editorial.complementary_status !== "published") return false;
  const thematic = await readPublicMatchdayThematicSnapshot(day.id);
  if (thematic && (thematic.kind !== "thematic" || thematic.competitionSlug !== day.season.competition.slug)) return false;
  const href = editorial.complementary_link_url ?? null;
  const hasTextOrImage = editorial.complementary_title?.trim() || editorial.complementary_text?.trim() || editorial.complementary_image_url?.trim();
  if (!hasTextOrImage && !await readPublishedHeadlineMedia(href)) return false;
  return isPublishedMatchSummaryHighlight(href);
}

export async function readMatchSummariesForDays(ids: readonly (string | null)[]) {
  const dayIds = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (!dayIds.length) return new Map<string, PublicMatchSummary>();
  const select = [
    "id,physical_state:match_strip_physical_video_state,season:seasons!season_id(competition:competitions!competition_id(slug))",
    "desk:matchday_editorial_desk_control!matchday_id(is_managed)",
    "transition:matchday_editorial_continuity_transitions!source_matchday_id(source_composition_id)",
    "composition:matchday_reference_compositions!matchday_id(id,presentation_mode,highlight:matchday_reference_composition_items!composition_id(link_url_snapshot))",
    "editorial:matchday_editorials!matchday_id(complementary_mode,complementary_status,complementary_title,complementary_text,complementary_image_url,complementary_link_url)",
    "roundup:matchday_roundup_items!matchday_id(match_id,title,video_url,type,status,is_embeddable)",
  ].join(",");
  const params = new URLSearchParams({
    select, id: `in.(${dayIds.join(",")})`,
    "composition.status": "eq.published", "composition.is_current": "is.true",
    "composition.highlight.slot_type": "eq.complement", "composition.highlight.order": "sort_order.asc", "composition.highlight.limit": "1",
    "roundup.status": "eq.published", "roundup.order": "sort_order.asc", "roundup.limit": "50",
  });
  const rows = await fetchSupabaseAdminTable<StripEdition>(`matchdays?${params}`).catch(() => []);
  const editions = await Promise.all(rows.map(async day => {
    const summaries = publicMatchSummariesByMatchId(day.roundup);
    if (summaries.size && !await canOpenSummary(day)) summaries.clear();
    return [...summaries];
  }));
  return new Map(editions.flat());
}
