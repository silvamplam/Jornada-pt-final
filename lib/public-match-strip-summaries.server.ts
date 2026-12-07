import { isHistoricalPublishedReferenceCompositionAuthority } from "./editorial-reference-composition-publication";
import { publicMatchSummariesByMatchId, type PublicMatchSummary } from "./public-match-summary-links";
import { isPublishedMatchSummaryHighlight } from "./public-match-summary-highlight.server";
import { readPublicMatchdayEditorialSnapshot, resolvePublicMatchdayEditorialAuthority, type PublicMatchdayEditorialReadResult } from "./public-matchday-editorial";
import { readPublishedHeadlineMedia, type PublicMatchdayContext, type PublicMatchdayEditorial, type PublicReferenceComposition } from "./public-matchday";
import { fetchSupabaseAdminTable } from "./supabase";

type SummaryRow = Parameters<typeof publicMatchSummariesByMatchId>[0][number];
type VideoEditorial = Pick<PublicMatchdayEditorial, "complementary_mode" | "complementary_status"
  | "complementary_title" | "complementary_text" | "complementary_image_url" | "complementary_link_url">;
type SummaryEdition = {
  id: string;
  competitionSlug: string;
  isManaged: boolean;
  hasReference: boolean;
  historicalReference: boolean;
  referenceHighlight: string | null;
  editorial: VideoEditorial | null;
  roundup: readonly SummaryRow[];
  hasComplementMedia?: boolean;
};

async function canOpenSummary(edition: SummaryEdition, snapshot?: PublicMatchdayEditorialReadResult) {
  if (edition.historicalReference && edition.hasReference && !edition.isManaged) {
    return isPublishedMatchSummaryHighlight(edition.referenceHighlight);
  }

  const read = snapshot ?? await readPublicMatchdayEditorialSnapshot(edition.id);
  const authority = resolvePublicMatchdayEditorialAuthority({
    editorialReadKind: read.kind,
    sourceDeskIsManaged: edition.isManaged,
    hasPublishedReferenceComposition: edition.hasReference,
    historicalRepublishedReferenceComposition: edition.historicalReference,
  });
  if (authority === "published_reference_composition") return isPublishedMatchSummaryHighlight(edition.referenceHighlight);
  if (read.kind === "physical") return read.video.active && read.video.highlight !== null;
  if (read.kind !== "legacy" && !(read.kind === "legacy_thematic" && read.snapshot.competitionSlug === edition.competitionSlug)) return false;

  const editorial = edition.editorial;
  if (editorial?.complementary_mode !== "roundup_video" || editorial.complementary_status !== "published") return false;
  const href = editorial.complementary_link_url ?? null;
  const hasTextOrImage = editorial.complementary_title?.trim() || editorial.complementary_text?.trim() || editorial.complementary_image_url?.trim();
  if (!hasTextOrImage && !(edition.hasComplementMedia ?? await readPublishedHeadlineMedia(href))) return false;
  return isPublishedMatchSummaryHighlight(href);
}

async function editionSummaries(edition: SummaryEdition, snapshot?: PublicMatchdayEditorialReadResult) {
  const summaries = publicMatchSummariesByMatchId(edition.roundup);
  if (summaries.size && !await canOpenSummary(edition, snapshot)) summaries.clear();
  return summaries;
}

export function readContextMatchSummaries(context: PublicMatchdayContext, snapshot?: PublicMatchdayEditorialReadResult) {
  return editionSummaries({
    id: context.matchday.id, competitionSlug: context.competition.slug,
    isManaged: context.editorialDeskControl.isManaged,
    hasReference: context.hasPublishedReferenceComposition,
    historicalReference: context.historicalRepublishedReferenceComposition,
    referenceHighlight: context.referenceSlots.complement?.[0]?.link_url_snapshot ?? null,
    editorial: context.editorial, roundup: context.roundupItems, hasComplementMedia: Boolean(context.complementMedia),
  }, snapshot);
}

type StripEditionRow = {
  id: string;
  season: { competition: { slug: string } };
  desk: { is_managed: boolean } | null;
  transition: { source_composition_id: string } | null;
  composition: (Pick<PublicReferenceComposition, "id" | "presentation_mode"> & { highlight: { link_url_snapshot: string | null }[] })[];
  editorial: VideoEditorial | null;
  roundup: SummaryRow[];
};

// Article pages and featured games only need the release decision and the players for their editions.
export async function readMatchSummariesForDays(ids: readonly (string | null)[]) {
  const dayIds = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (!dayIds.length) return new Map<string, PublicMatchSummary>();
  const select = [
    "id,season:seasons!season_id(competition:competitions!competition_id(slug))",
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
  const rows = await fetchSupabaseAdminTable<StripEditionRow>(`matchdays?${params}`).catch(() => []);
  const editions = await Promise.all(rows.map(row => {
    const ref = row.composition[0];
    const managed = row.desk?.is_managed ?? null;
    return editionSummaries({
      id: row.id, competitionSlug: row.season.competition.slug, isManaged: managed === true,
      hasReference: Boolean(ref), referenceHighlight: ref?.highlight[0]?.link_url_snapshot ?? null,
      historicalReference: isHistoricalPublishedReferenceCompositionAuthority({
        hasContinuityTransition: Boolean(row.transition), sourceDeskIsManaged: managed,
        sourceCompositionId: row.transition?.source_composition_id ?? null,
        currentPublishedCompositionId: ref?.id ?? null, currentPublishedCompositionPresentationMode: ref?.presentation_mode ?? null,
      }),
      editorial: row.editorial, roundup: row.roundup,
    });
  }));
  return new Map(editions.flatMap(edition => [...edition]));
}
