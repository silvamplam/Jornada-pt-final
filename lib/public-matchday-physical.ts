import { columnGroupMember, type EditorialColumnGroupMember } from "@/lib/editorial-column-groups";
import { headlineTitleColorForClassification } from "@/lib/editorial-classifications";
import {
  materializeEditorialVisualFamilySlots,
  type EditorialVisualFamily,
  type EditorialVisualFamilySlot,
} from "@/lib/editorial-visual-families";
import {
  type LiveLayoutWorkspaceBankItem,
  type LiveLayoutWorkspacePlacement,
} from "@/lib/editorial-matchday-live-layout-workspace";
import {
  buildLiveLayoutWorkspaceStateV22,
  type LiveLayoutWorkspaceStateV22,
  type MatchdayLiveLayoutWorkspaceReaderRowV22,
} from "@/lib/editorial-matchday-live-layout-workspace-v22";
import {
  resolveMatchdayLatestPlacement,
  type MatchdayLatestPlacementResolution,
} from "@/lib/editorial-matchday-latest-placement";
import { fetchSupabaseAdminTable } from "@/lib/supabase";
import { readVersionedRpc } from "@/lib/supabase-versioned-read";

const SUPPORTED_SOURCE_TYPE = "editorial_article";
const PUBLIC_READER_PROFILE_PROBE = "public_physical_reader_v1";
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type AssignmentRow = Readonly<{
  profile_key: string | null;
}>;

export type PublicMatchdayPhysicalArticleRow = Readonly<{
  club_ids?: string[] | null;
  liga_opening_time?: string | null;
  id: string;
  slug: string | null;
  status: string | null;
  label: string | null;
  title: string | null;
  subtitle: string | null;
  image_url: string | null;
  author: string | null;
  published_at: string | null;
}>;

export type PublicMatchdayPhysicalItem = Readonly<{
  // Missing/null uses the original editorial rules. [] explicitly means no club.
  clubIds?: string[] | null;
  ligaEligible?: boolean;
  leadTitleColor?: string;
  id: string;
  sourceId: string;
  sortOrder: number;
  label: string | null;
  title: string;
  subtitle: string;
  imageUrl: string;
  linkUrl: string;
  author: string | null;
  publishedAt: string | null;
}>;

export type PublicMatchdayPhysicalZoneSlot =
  EditorialVisualFamilySlot<PublicMatchdayPhysicalItem>;

export type PublicMatchdayPhysicalZone = Readonly<{
  columnGroup?: EditorialColumnGroupMember;
  zoneId: string;
  publicTitle: string;
  publicTitleColor?: string | null;
  layoutId: EditorialVisualFamily;
  slots: readonly PublicMatchdayPhysicalZoneSlot[];
}>;

export type PublicMatchdayPhysicalSpecialSlot = Readonly<{
  position: number;
  role: "headline" | "highlight" | "context" | "faixa";
  item: PublicMatchdayPhysicalItem | null;
}>;

export type PublicMatchdayPhysicalBlock =
  | Readonly<{
      blockId: string;
      kind: "zone";
      zoneId: string;
      sortOrder: number;
    }>
  | Readonly<{
      blockId: string;
      kind: "latest";
      sortOrder: number;
    }>
  | Readonly<{
      blockId: string;
      kind: "video";
      sortOrder: number;
    }>;

export type PublicMatchdayPhysicalSnapshot = Readonly<{
  kind: "physical";
  authority: "physical";
  stateToken: string;
  // Text calls can point at articles outside the visible slots. No extra reads.
  clubCalls?: ReadonlyMap<string, { label: string | null; clubIds: string[] }>;
  opening: Readonly<{
    slots: readonly PublicMatchdayPhysicalSpecialSlot[];
  }>;
  faixa: Readonly<{
    publicTitle: string;
    slots: readonly PublicMatchdayPhysicalSpecialSlot[];
  }>;
  blocks: readonly PublicMatchdayPhysicalBlock[];
  zones: readonly PublicMatchdayPhysicalZone[];
  latest: Readonly<{
    mode: "latest_news" | "editorial_line";
    destination: MatchdayLatestPlacementResolution;
    title: string;
    titleColor: string | null;
  }>;
  video: Readonly<{
    active: boolean;
    roundupHeading: string;
    highlightSectionTitle: string;
    highlight: PublicMatchdayPhysicalItem | null;
  }>;
  settings: Readonly<{
    headlineTitleColor: string | null;
  }>;
}>;

export type PublicMatchdayInvalidPhysicalSnapshot = Readonly<{
  kind: "invalid_physical_snapshot";
  reason: string;
}>;

export type PublicMatchdayPhysicalReadResult =
  | PublicMatchdayPhysicalSnapshot
  | PublicMatchdayInvalidPhysicalSnapshot
  | Readonly<{ kind: "legacy_candidate" }>;

export type PublicMatchdayPhysicalTableFetcher =
  <T>(path: string) => Promise<T[]>;

export type PublicMatchdayPhysicalDependencies = Readonly<{
  fetchTable?: PublicMatchdayPhysicalTableFetcher;
}>;

function physicalError(code: string): never {
  throw new Error(`public-matchday-physical-${code}`);
}

function cleanText(value: string | null | undefined): string | null {
  const clean = value?.trim();
  return clean || null;
}

function invalidPhysicalSnapshot(
  reason: string,
): PublicMatchdayInvalidPhysicalSnapshot {
  return {
    kind: "invalid_physical_snapshot",
    reason,
  };
}

function errorReason(error: unknown): string {
  if (!(error instanceof Error)) return "snapshot-invalid";

  return error.message
    .replace(/^public-matchday-physical-/, "")
    .replace(/^matchday-live-layout-workspace-/, "workspace-")
    .replace(/^matchday-live-layout-physical-/, "workspace-");
}

function recordId(value: unknown): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  const id = (value as Record<string, unknown>).id;
  return typeof id === "string" && UUID_PATTERN.test(id.trim())
    ? id.trim().toLowerCase()
    : null;
}

function projectionZoneId(value: unknown): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  const id = (value as Record<string, unknown>).zone_id;
  return typeof id === "string" && UUID_PATTERN.test(id.trim())
    ? id.trim().toLowerCase()
    : null;
}

function hasPhysicalEvidenceWithoutMarker(
  row: MatchdayLiveLayoutWorkspaceReaderRowV22,
): boolean {
  if (row.workspace_settings !== null) return true;
  if (!Array.isArray(row.zones) || !Array.isArray(row.legacy_zone_projection)) {
    return physicalError("authority-evidence-invalid");
  }

  const projectedZoneIds = new Set<string>();
  for (const projection of row.legacy_zone_projection) {
    const zoneId = projectionZoneId(projection);
    if (!zoneId) return physicalError("authority-evidence-invalid");
    projectedZoneIds.add(zoneId);
  }

  for (const zone of row.zones) {
    const zoneId = recordId(zone);
    if (!zoneId) return physicalError("authority-evidence-invalid");
    if (!projectedZoneIds.has(zoneId)) return true;
  }

  return false;
}

function articleIdsFilter(ids: readonly string[]): string {
  return ids.map((id) => encodeURIComponent(id)).join(",");
}

function materializeSpecialSlots(
  count: number,
  roleAt: (position: number) => PublicMatchdayPhysicalSpecialSlot["role"],
  placements: readonly LiveLayoutWorkspacePlacement[],
  itemByPlacementId: ReadonlyMap<string, PublicMatchdayPhysicalItem>,
): PublicMatchdayPhysicalSpecialSlot[] {
  const itemByPosition = new Map(
    placements.map((placement) => [
      placement.slotPosition,
      itemByPlacementId.get(placement.id)
        ?? physicalError("placement-article-missing"),
    ] as const),
  );

  return Array.from({ length: count }, (_, index) => {
    const position = index + 1;
    return {
      position,
      role: roleAt(position),
      item: itemByPosition.get(position) ?? null,
    };
  });
}

function resolvePublicItems(
  workspace: LiveLayoutWorkspaceStateV22,
  articleRows: readonly PublicMatchdayPhysicalArticleRow[],
): ReadonlyMap<string, PublicMatchdayPhysicalItem> {
  const articleById = new Map<string, PublicMatchdayPhysicalArticleRow>();
  for (const article of articleRows) {
    const id = cleanText(article.id)?.toLowerCase();
    if (!id || !UUID_PATTERN.test(id) || articleById.has(id)) {
      return physicalError("article-result-invalid");
    }
    articleById.set(id, article);
  }

  const bankItemById = new Map<string, LiveLayoutWorkspaceBankItem>(
    workspace.bankItems.map((item) => [item.id, item]),
  );
  const itemByPlacementId = new Map<string, PublicMatchdayPhysicalItem>();

  for (const placement of workspace.placements) {
    const bankItem = bankItemById.get(placement.bankItemId);
    if (!bankItem) return physicalError("placement-bank-item-missing");
    if (bankItem.sourceType !== SUPPORTED_SOURCE_TYPE) {
      return physicalError("placement-source-unsupported");
    }
    if (bankItem.status !== "active") {
      return physicalError("placed-bank-item-inactive");
    }

    const article = articleById.get(bankItem.sourceId);
    const slug = cleanText(article?.slug);
    const title = cleanText(article?.title);
    const subtitle = cleanText(article?.subtitle);
    const imageUrl = cleanText(article?.image_url);

    if (
      !article
      || cleanText(article.status)?.toLowerCase() !== "published"
      || !slug
      || !title
      || !subtitle
      || !imageUrl
    ) {
      return physicalError("placed-article-unpublishable");
    }

    itemByPlacementId.set(placement.id, {
      // Only the public scope is needed. Keep the desk’s classification private.
      clubIds: article.club_ids ?? null,
      ligaEligible: bankItem.classification ? bankItem.classification.key !== "outside_liga_other" : undefined,
      leadTitleColor: headlineTitleColorForClassification(bankItem.classification?.key ?? null),
      id: placement.id,
      sourceId: bankItem.sourceId,
      sortOrder: placement.slotPosition,
      label: cleanText(article.label),
      title,
      subtitle,
      imageUrl,
      linkUrl: `/noticias/${slug}`,
      author: cleanText(article.author),
      publishedAt: article.published_at,
    });
  }

  return itemByPlacementId;
}

// A confirmed big game can take the lead without rewriting the editor's saved
// layout. Keep another live game central and never move the right-hand article.
export function withMatchLead(slots: PublicMatchdayPhysicalSpecialSlot[], rows: readonly Pick<PublicMatchdayPhysicalArticleRow,"id"|"liga_opening_time">[]) {
  const timed = new Map(rows.filter(r => r.liga_opening_time).map(r => [r.id,Date.parse(r.liga_opening_time!)]));
  if (!timed.size) return slots;
  const central = slots.slice(0,4).map(s => s.item);
  const candidates = central.filter((i): i is PublicMatchdayPhysicalItem => !!i && Number.isFinite(timed.get(i.sourceId)))
    .sort((a,b) => timed.get(a.sourceId)! - timed.get(b.sourceId)!);
  if (!candidates.length) return slots;
  // The desk query nominates only live coverage or its own linked chronicle.
  // Keep the order of simultaneous games. Once all end, retain the latest
  // fixture without promoting older reports out of their saved positions.
  const active = candidates.filter(i => !i.label || /^(ONZES|DIRETO) [|] /.test(i.label));
  const latest = timed.get(candidates[candidates.length - 1].sourceId);
  const first = active.length ? active : [candidates.find(i => timed.get(i.sourceId) === latest)!];
  const order = [...first,...central.filter(i=>!i || !first.includes(i))];
  return slots.map((s,i) => {
    if (i>=4 || s.item===order[i]) return s;
    const item = order[i];
    return {...s,item:item ? {...item,sortOrder:s.position} : null};
  });
}

// The stored colour can predate an editorial swap or a reclassification.
// Always use the story that will actually render after all projections.
export function projectedHeadlineSettings(
  slots: readonly PublicMatchdayPhysicalSpecialSlot[],
): PublicMatchdayPhysicalSnapshot["settings"] {
  return {
    headlineTitleColor: slots[0]?.item?.leadTitleColor ?? headlineTitleColorForClassification(null),
  };
}

export function buildPublicMatchdayPhysicalSnapshot(
  workspace: LiveLayoutWorkspaceStateV22,
  articleRows: readonly PublicMatchdayPhysicalArticleRow[],
): PublicMatchdayPhysicalSnapshot {
  const settings = workspace.workspaceSettings;
  const cutover = workspace.physicalCutover;
  if (!settings || !cutover) return physicalError("authority-missing");
  if (workspace.zones.length === 0) return physicalError("zones-missing");

  const latestBlocks = workspace.blocks.filter((block) => block.kind === "latest");
  const videoBlocks = workspace.blocks.filter((block) => block.kind === "video");
  if (latestBlocks.length !== 1) return physicalError("latest-block-invalid");
  if (videoBlocks.length > 1) return physicalError("video-block-invalid");

  const itemByPlacementId = resolvePublicItems(workspace, articleRows);
  const placementsOfType = (
    type: LiveLayoutWorkspacePlacement["placementType"],
  ) => workspace.placements.filter((placement) => placement.placementType === type);

  const openingPlacements = placementsOfType("opening");
  const faixaPlacements = placementsOfType("faixa");
  const videoPlacements = placementsOfType("video_highlight");

  if (faixaPlacements.some((placement) => placement.slotPosition > settings.faixaSlotCount)) {
    return physicalError("faixa-placement-out-of-capacity");
  }
  if (videoPlacements.length > 1) return physicalError("video-highlight-invalid");
  if (!settings.videoModuleActive && videoPlacements.length > 0) {
    return physicalError("video-highlight-inactive");
  }
  if (
    settings.videoModuleActive
    && (videoBlocks.length !== 1 || videoPlacements.length !== 1)
  ) {
    return physicalError("video-module-incomplete");
  }

  const zones = workspace.zones.map((zone) => {
    const placements = workspace.placements.filter(
      (placement) => placement.placementType === "zone" && placement.zoneId === zone.id,
    );
    const slotResult = materializeEditorialVisualFamilySlots(
      zone.visualFamily,
      placements.map((placement) => ({
        position: placement.slotPosition,
        item: itemByPlacementId.get(placement.id)
          ?? physicalError("placement-article-missing"),
      })),
    );

    if (!slotResult.ok) {
      return physicalError(`zone-slots-${slotResult.reason}`);
    }

    return {
      zoneId: zone.id,
      publicTitle: zone.publicTitle,
      publicTitleColor: zone.publicTitleColor ?? null,
      ...(columnGroupMember(workspace.columnGroups, zone.id) ? { columnGroup: columnGroupMember(workspace.columnGroups, zone.id) } : {}),
      layoutId: zone.visualFamily,
      slots: slotResult.slots,
    } satisfies PublicMatchdayPhysicalZone;
  });

  const opening = materializeSpecialSlots(
    5,
    (position) => position === 1 ? "headline" : position === 5 ? "context" : "highlight",
    openingPlacements,
    itemByPlacementId,
  );
  // The fixture time belongs to the original article. Carrying its report
  // into another matchday must not carry over its automatic lead priority.
  const inherited = new Set(workspace.bankItems
    .filter(item => item.continuitySourceMatchdayId && item.continuitySourceMatchdayId !== workspace.matchdayId)
    .map(item => item.sourceId));
  const slots = withMatchLead(opening, articleRows.filter(row => !inherited.has(row.id)));
  return {
    kind: "physical",
    authority: "physical",
    stateToken: workspace.stateToken,
    opening: { slots },
    faixa: {
      publicTitle: settings.faixaPublicTitle,
      slots: materializeSpecialSlots(
        settings.faixaSlotCount,
        () => "faixa",
        faixaPlacements,
        itemByPlacementId,
      ),
    },
    blocks: workspace.blocks.map((block) => block.kind === "zone"
      ? {
          blockId: block.id,
          kind: block.kind,
          zoneId: block.zoneId,
          sortOrder: block.sortOrder,
        }
      : {
          blockId: block.id,
          kind: block.kind,
          sortOrder: block.sortOrder,
        }),
    zones,
    latest: {
      mode: settings.latestZoneMode,
      destination: resolveMatchdayLatestPlacement(
        settings.latestZonePlacement,
        workspace.latestCompanion?.zoneId ?? null,
        workspace.zones.find((zone) => zone.id === workspace.latestCompanion?.zoneId)?.visualFamily,
      ),
      title: settings.latestZoneTitle,
      titleColor: settings.latestZoneTitleColor,
    },
    video: {
      active: settings.videoModuleActive,
      roundupHeading: settings.roundupVideoHeading,
      highlightSectionTitle: settings.videoHighlightSectionTitle,
      highlight: videoPlacements[0]
        ? itemByPlacementId.get(videoPlacements[0].id)
          ?? physicalError("placement-article-missing")
        : null,
    },
    settings: projectedHeadlineSettings(slots),
  };
}

export async function readPublicMatchdayPhysicalSnapshot(
  matchdayId: string,
  dependencies: PublicMatchdayPhysicalDependencies = {},
): Promise<PublicMatchdayPhysicalReadResult> {
  const cleanMatchdayId = matchdayId.trim().toLowerCase();
  if (!UUID_PATTERN.test(cleanMatchdayId)) {
    return invalidPhysicalSnapshot("invalid-matchday-id");
  }

  const fetchTable = dependencies.fetchTable ?? fetchSupabaseAdminTable;
  let row: MatchdayLiveLayoutWorkspaceReaderRowV22 | undefined;
  type PublicProjection = Omit<MatchdayLiveLayoutWorkspaceReaderRowV22, "state_token"> & {
    assignments: AssignmentRow[];
    articles: PublicMatchdayPhysicalArticleRow[];
    club_calls?: Pick<PublicMatchdayPhysicalArticleRow, "id" | "slug" | "label" | "club_ids">[];
  };
  let projection: PublicProjection | undefined;

  try {
    const snapshot = await readVersionedRpc<PublicProjection>(
      `rpc/read_public_layout_v1?p_matchday_id=${cleanMatchdayId}`, fetchTable,
    );
    if (snapshot) {
      projection = snapshot.payload;
      if (!Array.isArray(projection.articles) || !Array.isArray(projection.assignments)) {
        return invalidPhysicalSnapshot("workspace-authority-shape-invalid");
      }
      row = { ...projection, state_token: snapshot.revision };
    } else {
      [row] = await fetchTable<MatchdayLiveLayoutWorkspaceReaderRowV22>(
        `rpc/read_matchday_live_layout_workspace_v22?p_matchday_id=${cleanMatchdayId}&p_profile_key=${PUBLIC_READER_PROFILE_PROBE}`,
      );
    }
  } catch {
    return invalidPhysicalSnapshot("workspace-read-failed");
  }

  if (!row) return invalidPhysicalSnapshot("workspace-row-missing");
  if (!("physical_cutover" in row) || !("workspace_settings" in row)) {
    return invalidPhysicalSnapshot("workspace-authority-shape-invalid");
  }

  const markerPresent = row.physical_cutover !== null;
  if (!markerPresent) {
    try {
      return hasPhysicalEvidenceWithoutMarker(row)
        ? invalidPhysicalSnapshot("physical-evidence-without-authority")
        : { kind: "legacy_candidate" };
    } catch (error) {
      return invalidPhysicalSnapshot(errorReason(error));
    }
  }

  try {
    const workspace = buildLiveLayoutWorkspaceStateV22(cleanMatchdayId, row);
    if (!workspace.physicalCutover) return physicalError("authority-missing");

    const assignments = projection ? projection.assignments : await fetchTable<AssignmentRow>(
      `matchday_editorial_profile_assignments?select=profile_key&matchday_id=eq.${encodeURIComponent(
        cleanMatchdayId,
      )}&limit=2`,
    );
    if (
      assignments.length !== 1
      || cleanText(assignments[0]?.profile_key) !== workspace.physicalCutover.profileKey
    ) {
      return physicalError("authority-profile-mismatch");
    }
    if (projection) {
      const layout = buildPublicMatchdayPhysicalSnapshot(workspace, projection.articles);
      if (!projection.club_calls?.length) return layout;
      const clubCalls = new Map<string, { label: string | null; clubIds: string[] }>();
      for (const row of projection.club_calls) {
        const slug = cleanText(row.slug);
        if (slug && Array.isArray(row.club_ids)) {
          clubCalls.set(`/noticias/${slug}`, { label: cleanText(row.label), clubIds: row.club_ids });
        }
      }
      return clubCalls.size ? { ...layout, clubCalls } : layout;
    }

    const placedSourceIds = Array.from(new Set(
      workspace.placements.map((placement) => {
        const bankItem = workspace.bankItems.find(
          (candidate) => candidate.id === placement.bankItemId,
        );
        if (!bankItem) return physicalError("placement-bank-item-missing");
        if (bankItem.sourceType !== SUPPORTED_SOURCE_TYPE) {
          return physicalError("placement-source-unsupported");
        }
        return bankItem.sourceId;
      }),
    ));

    const articles = placedSourceIds.length > 0
      ? await fetchTable<PublicMatchdayPhysicalArticleRow>(
          `editorial_articles?select=id,slug,status,label,title,subtitle,image_url,author,published_at,liga_opening_time,club_ids&id=in.(${articleIdsFilter(
            placedSourceIds,
          )})`,
        )
      : [];

    return buildPublicMatchdayPhysicalSnapshot(workspace, articles);
  } catch (error) {
    return invalidPhysicalSnapshot(errorReason(error));
  }
}
