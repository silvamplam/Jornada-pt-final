import type { OperationResult, SourceCollectionSummary } from "@/lib/redacao-automatica/types";
import type { CollectSourceResult } from "./collection-service";
import type { HttpNewsroomIngestionError } from "./http-newsroom-ingestion-internal";
import { recordFeedIssue, recordIngestionError, sourceCollectionReport, type FeedReport } from "./current-feed-report";

export type NewsroomCurrentFeedCandidate = Readonly<{
  sourceCode: string;
  articleUrl: string;
}>;

export type NewsroomCurrentFeedPersistenceAction =
  | "created"
  | "updated"
  | "reused";

export type NewsroomCurrentFeedPersistenceSummary = Readonly<{
  createdCount: number;
  updatedCount: number;
  reusedCount: number;
  availableCount: number;
}>;

function identity(sourceCode: string, articleUrl: string): string {
  return `${sourceCode.trim().toLowerCase()}\u0000${articleUrl.trim()}`;
}

function currentListingCandidates(
  collections: readonly SourceCollectionSummary[],
): readonly NewsroomCurrentFeedCandidate[] {
  const seen = new Set<string>();
  const selected: NewsroomCurrentFeedCandidate[] = [];

  for (const collection of collections) {
    for (const candidate of collection.candidates) {
      const candidateIdentity = identity(candidate.sourceCode, candidate.normalizedUrl);
      if (seen.has(candidateIdentity)) {
        continue;
      }

      seen.add(candidateIdentity);
      selected.push({
        sourceCode: candidate.sourceCode,
        articleUrl: candidate.normalizedUrl,
      });
    }
  }

  return selected;
}

export function selectNewsroomCurrentFeedCandidates(
  collections: readonly SourceCollectionSummary[],
): Readonly<{
  candidates: readonly NewsroomCurrentFeedCandidate[];
  truncated: false;
}> {
  return {
    candidates: currentListingCandidates(collections),
    truncated: false,
  };
}

const INGESTION_CONCURRENCY = 4;
type FeedIntegration = OperationResult<
  { article: { action: NewsroomCurrentFeedPersistenceAction } }, HttpNewsroomIngestionError
>;

export async function collectCurrentFeedReport(
  sourceCodes: readonly string[],
  dependencies: {
    collect: (sourceCode: string) => Promise<CollectSourceResult>;
    ingest: (candidate: NewsroomCurrentFeedCandidate) => Promise<FeedIntegration>;
    now: () => number;
  },
): Promise<{ report: FeedReport; successfulSourceCount: number; acceptedCount: number }> {
  const startedAt = dependencies.now();
  const collections = await Promise.all(sourceCodes.map(async (code) => {
    const start = dependencies.now();
    try {
      const result = await dependencies.collect(code);
      const summary = result.ok ? result.value : null;
      const errors = result.ok ? result.value.errors : [result.error, ...(result.listingDiagnostics?.errors ?? [])];
      const row = sourceCollectionReport(code, start, dependencies.now(), summary, errors);
      if (!result.ok && result.listingDiagnostics) row.planned = result.listingDiagnostics.planned;
      return { summary, row };
    } catch {
      const row = sourceCollectionReport(code, start, dependencies.now(), null, []);
      recordFeedIssue(row, { scope: "collection", stage: "unknown", code: "unknown" });
      return { summary: null, row };
    }
  }));
  const successful = collections.flatMap(({ summary }) => summary ? [summary] : []);
  const { candidates } = selectNewsroomCurrentFeedCandidates(successful);
  const rows = new Map(collections.map(({ row }) => [row.sourceCode, row]));
  let next = 0;
  async function worker() {
    while (next < candidates.length) {
      const candidate = candidates[next++];
      const row = rows.get(candidate.sourceCode)!;
      row.candidates += 1;
      try {
        const result = await dependencies.ingest(candidate);
        if (result.ok) row[result.value.article.action] += 1;
        else recordIngestionError(row, result.error);
      } catch {
        recordFeedIssue(row, { scope: "integration", stage: "unknown", code: "unknown" });
      }
      row.finishedAt = dependencies.now();
    }
  }
  await Promise.all(Array.from({ length: Math.min(INGESTION_CONCURRENCY, candidates.length) }, worker));
  for (const { summary, row } of collections) {
    if (summary) row.duplicates += summary.acceptedCount - row.candidates;
    row.issues.sort((a, b) => a.scope.localeCompare(b.scope) || a.stage.localeCompare(b.stage)
      || a.code.localeCompare(b.code) || (a.cause ?? "").localeCompare(b.cause ?? "") || (a.http ?? 0) - (b.http ?? 0));
  }
  return {
    report: { startedAt, finishedAt: dependencies.now(), sources: [...rows.values()] },
    successfulSourceCount: successful.length,
    acceptedCount: successful.reduce((n, summary) => n + summary.acceptedCount, 0),
  };
}

export function summarizeNewsroomCurrentFeedPersistence(
  actions: readonly (NewsroomCurrentFeedPersistenceAction | null)[],
): NewsroomCurrentFeedPersistenceSummary {
  const createdCount = actions.filter((action) => action === "created").length;
  const updatedCount = actions.filter((action) => action === "updated").length;
  const reusedCount = actions.filter((action) => action === "reused").length;

  return {
    createdCount,
    updatedCount,
    reusedCount,
    availableCount: createdCount + updatedCount + reusedCount,
  };
}

export function summarizeNewsroomCurrentFeedRun(input: Readonly<{
  requestedSourceCount: number;
  successfulSourceCount: number;
  actions: readonly (NewsroomCurrentFeedPersistenceAction | null)[];
}>): Readonly<{
  status: "updated" | "up_to_date" | "partial";
  newCandidateCount: number;
  attemptedCount: number;
  availableCount: number;
  createdCount: number;
  updatedCount: number;
  existingCount: number;
  failedCount: number;
}> {
  const persistence = summarizeNewsroomCurrentFeedPersistence(input.actions);
  const failedCount = input.actions.length - persistence.availableCount;
  const partial = input.successfulSourceCount < input.requestedSourceCount
    || failedCount > 0;

  return {
    status: partial
      ? "partial"
      : persistence.createdCount + persistence.updatedCount > 0
        ? "updated"
        : "up_to_date",
    newCandidateCount: persistence.createdCount,
    attemptedCount: input.actions.length,
    availableCount: persistence.availableCount,
    createdCount: persistence.createdCount,
    updatedCount: persistence.updatedCount,
    existingCount: persistence.updatedCount + persistence.reusedCount,
    failedCount,
  };
}
