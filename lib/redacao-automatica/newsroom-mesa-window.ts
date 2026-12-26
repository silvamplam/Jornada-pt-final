import "server-only";
import { isArticleClassificationKey, type ArticleClassificationKey } from "@/lib/editorial-classifications";
import { writeSupabaseAdminReturning } from "@/lib/supabase";
import { isManualNewsroomSource } from "./manual-newsroom-entry-contract";
import { readMesaWithTransientRetry } from "./newsroom-mesa-read-retry";
import { MesaPageRelationInvalidError } from "./newsroom-mesa-page-read-model-internal";
import { loadOperationalDeskReadModel, MESA_OPERATIONAL_CYCLE_STARTED_AT } from "./newsroom-operational-desk-read-model";
import { evaluateNewsroomTopicCandidate, newsroomTopicSearchTerms } from "./newsroom-topic-search";
import { MESA_WINDOW_SIZE, validMesaIds, type MesaWindowSpec } from "./newsroom-mesa-window-contract";

type IndexRow = { totals: [string, ArticleClassificationKey | null, number][]; entries: [string, ArticleClassificationKey | null][] };
type Candidate = {
  id: string; source_code: string; normalized_url: string | null; original_url: string | null;
  title: string; subtitle: string | null; summary: string | null; published_at: string; plain_text: string;
};

export function mesaReadRpc<T>(name: string, args: Record<string, unknown>) {
  return readMesaWithTransientRetry(name, () => writeSupabaseAdminReturning<T>("rpc/" + name, {
    method: "POST", body: JSON.stringify(args),
  }));
}

function emptyCounts() {
  return { total: 0, benfica: 0, sporting: 0, fc_porto: 0, other_liga_clubs: 0, outside_liga_other: 0, unclassified: 0 };
}

// SQL narrows the current versions. Keep the existing editorial score, accents,
// context and canonical URL rules here. Never forward the body to the client.
async function searchNewsroomArticlesInIndex(ids: readonly string[], query: string) {
  const term = newsroomTopicSearchTerms(query)[0];
  if (!term || !ids.length) return [];
  const result = await mesaReadRpc<{ matches: Candidate[] }>("newsroom_mesa_search_v2", {
    p_ids: ids, p_query: query, p_term: term,
  });
  const matches = result[0]?.matches;
  if (result.length !== 1 || !Array.isArray(matches)) throw new MesaPageRelationInvalidError();
  const allowed = new Set(ids);
  const seen = new Set<string>();
  return matches.flatMap((row) => {
    if (!allowed.has(row.id)) throw new MesaPageRelationInvalidError();
    const evaluation = evaluateNewsroomTopicCandidate({
      title: row.title, subtitle: row.subtitle, summary: row.summary, body: row.plain_text,
    }, query);
    return evaluation.exclusionReason ? [] : [{ row, score: evaluation.score }];
  }).sort((a, b) => b.score - a.score
    || Date.parse(b.row.published_at) - Date.parse(a.row.published_at)
    || b.row.id.localeCompare(a.row.id))
    .flatMap(({ row }) => {
      const url = isManualNewsroomSource(row.source_code)
        ? row.id : row.normalized_url?.trim() || row.original_url?.trim() || row.id;
      const key = row.source_code.trim().toLowerCase() + "\u0000" + url;
      if (seen.has(key)) return [];
      seen.add(key);
      return [row.id];
    });
}

export async function readMesaIndex(spec: MesaWindowSpec, search: string) {
  const query = search.trim();
  const archiveSearch = spec.view === "archive" && Boolean(query);
  const rows = await mesaReadRpc<IndexRow>("newsroom_mesa_index_v2", {
    p_cycle_started_at: MESA_OPERATIONAL_CYCLE_STARTED_AT,
    p_view: spec.view, p_source_code: spec.sourceCode, p_classification: archiveSearch ? "all" : spec.filter,
  });
  const row = rows[0];
  if (rows.length !== 1 || !Array.isArray(row?.totals) || !Array.isArray(row.entries)) {
    throw new MesaPageRelationInvalidError();
  }
  const counts = { new: emptyCounts(), published: emptyCounts(), archive: emptyCounts() };
  for (const [view, key, n] of row.totals) {
    if ((view !== "new" && view !== "published" && view !== "archive")
      || (key !== null && !isArticleClassificationKey(key)) || !Number.isSafeInteger(n) || n < 1) {
      throw new MesaPageRelationInvalidError();
    }
    counts[view][key ?? "unclassified"] += n;
    counts[view].total += n;
  }
  const filter = archiveSearch ? "all" : spec.filter;
  const ids = row.entries.map(([id, key]) => {
    if ((key !== null && !isArticleClassificationKey(key))
      || (filter !== "all" && (key ?? "unclassified") !== filter)) throw new MesaPageRelationInvalidError();
    return id;
  });
  const expected = counts[spec.view][filter === "all" ? "total" : filter];
  if (!validMesaIds(ids) || ids.length !== expected) throw new MesaPageRelationInvalidError();
  const selected = query ? await searchNewsroomArticlesInIndex(ids, query) : ids;
  const selectedSet = new Set(selected);
  if (archiveSearch) {
    const byId = new Map(row.entries);
    counts.archive = emptyCounts();
    for (const id of selected) {
      counts.archive[byId.get(id) ?? "unclassified"]++;
      counts.archive.total++;
    }
    return { counts, ids: selected.filter((id) => spec.filter === "all" || (byId.get(id) ?? "unclassified") === spec.filter) };
  }
  // Active views retain the editorial order, including publishedAt before slicing.
  return { counts, ids: query ? ids.filter((id) => selectedSet.has(id)) : ids };
}

export async function readMesaSourceBatch(spec: MesaWindowSpec, ids: readonly string[]) {
  if (ids.length > MESA_WINDOW_SIZE || !validMesaIds(ids)) throw new MesaPageRelationInvalidError();
  if (!ids.length) return [];
  const result = await loadOperationalDeskReadModel({ sourceIds: ids, looseOnly: true });
  if (!result.ok) {
    if (result.error.code === "relation_invalid") throw new MesaPageRelationInvalidError();
    throw new Error("mesa-batch-unavailable");
  }
  const byId = new Map(result.value.sources.map(item => [item.newsroomArticleId, item]));
  return ids.flatMap((id) => {
    const item = byId.get(id);
    if (!item || item.lifecycle !== spec.view || (spec.sourceCode && spec.sourceCode !== item.sourceCode)) return [];
    const key = item.classification.classificationKey ?? "unclassified";
    return spec.filter === "all" || spec.filter === key ? [item] : [];
  });
}
