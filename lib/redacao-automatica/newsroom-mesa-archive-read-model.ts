import "server-only";
import { isArticleClassificationKey, type ArticleClassificationKey } from "@/lib/editorial-classifications";
import type { EditorialDeskClassificationFilter } from "./newsroom-desk-read-model-internal";
import { MESA_OPERATIONAL_CYCLE_STARTED_AT, type OperationalDeskClassificationCounts } from "./newsroom-operational-desk-read-model";
import { findRegisteredSource } from "./source-registry";
import { MesaPageRelationInvalidError } from "./newsroom-mesa-page-read-model-internal";
import { mesaReadRpc, readMesaIndex } from "./newsroom-mesa-window";
import { MESA_WINDOW_SIZE, validMesaIds, type MesaWindowSpec } from "./newsroom-mesa-window-contract";

export type MesaArchiveSourceItem = Readonly<{
  newsroomArticleId: string;
  newsroomSnapshotId: string | null;
  sourceCode: string;
  sourceName: string;
  url: string | null;
  title: string;
  subtitle: string | null;
  summary: string | null;
  imageCandidateUrl: string | null;
  publishedAt: string | null;
  lastDetectedAt: string;
  classificationKey: ArticleClassificationKey | null;
  archiveLabel: "seen" | "dismissed";
  cycleEligible: boolean;
}>;

export type MesaArchiveReadInput = Readonly<{
  query: string;
  sourceCode: string | null;
  classification: EditorialDeskClassificationFilter;
}>;

export type MesaArchiveReadModel = Readonly<{
  sources: readonly MesaArchiveSourceItem[];
  counts: OperationalDeskClassificationCounts;
  total: number;
  indexIds?: readonly string[];
}>;

export type MesaArchiveReadModelResult =
  | Readonly<{ ok: true; value: MesaArchiveReadModel }>
  | Readonly<{
      ok: false;
      error: Readonly<{
        code: "relation_invalid" | "read_unavailable";
        message: string;
      }>;
    }>;

type ArchiveRow = {
  id: string; snapshot_id: string | null; source_code: string; source_url: string | null;
  title: string; subtitle: string | null; summary: string | null; image_url: string | null;
  published_at: string | null; last_detected_at: string; first_detected_at: string;
  classification_key: ArticleClassificationKey | null; decision: "seen" | "dismissed";
};

export async function readMesaArchiveBatch(spec: MesaWindowSpec, ids: readonly string[]): Promise<MesaArchiveSourceItem[]> {
  if (ids.length > MESA_WINDOW_SIZE || !validMesaIds(ids)) throw new MesaPageRelationInvalidError();
  if (!ids.length) return [];
  const rows = await mesaReadRpc<ArchiveRow>("newsroom_mesa_archive_rows_v2", {
    p_ids: ids, p_source_code: spec.sourceCode,
  });
  const byId = new Map(rows.map(row => [row.id, row]));
  if (byId.size !== rows.length || rows.some(row => !ids.includes(row.id))) throw new MesaPageRelationInvalidError();
  return ids.flatMap((id) => {
    const row = byId.get(id);
    if (!row) return []; // Reopened or updated after the index was read.
    const first = Date.parse(row.first_detected_at);
    if (!Number.isFinite(first) || (row.decision !== "seen" && row.decision !== "dismissed")
      || (row.classification_key !== null && !isArticleClassificationKey(row.classification_key))) {
      throw new MesaPageRelationInvalidError();
    }
    if (spec.filter !== "all" && spec.filter !== (row.classification_key ?? "unclassified")) return [];
    return [{
      newsroomArticleId: id, newsroomSnapshotId: row.snapshot_id, sourceCode: row.source_code,
      sourceName: findRegisteredSource(row.source_code)?.name ?? row.source_code,
      url: row.source_url, title: row.title, subtitle: row.subtitle, summary: row.summary,
      imageCandidateUrl: row.image_url, publishedAt: row.published_at, lastDetectedAt: row.last_detected_at,
      classificationKey: row.classification_key, archiveLabel: row.decision,
      cycleEligible: first >= Date.parse(MESA_OPERATIONAL_CYCLE_STARTED_AT),
    }];
  });
}

export async function loadMesaArchiveReadModel(input: MesaArchiveReadInput): Promise<MesaArchiveReadModelResult> {
  const spec: MesaWindowSpec = { view: "archive", sourceCode: input.sourceCode,
    filter: input.classification.mode === "classified" ? input.classification.classificationKey : input.classification.mode };
  try {
    const { ids, counts } = await readMesaIndex(spec, input.query);
    const sources = await readMesaArchiveBatch(spec, ids.slice(0, MESA_WINDOW_SIZE));
    return { ok: true, value: { sources, counts: counts.archive, total: counts.archive.total, indexIds: ids } };
  } catch (error) {
    return { ok: false, error: { code: error instanceof MesaPageRelationInvalidError ? "relation_invalid" : "read_unavailable",
      message: "Não foi possível ler as fontes do Arquivo." } };
  }
}
