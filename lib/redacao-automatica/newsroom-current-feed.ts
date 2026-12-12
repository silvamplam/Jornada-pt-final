import "server-only";

import type { AdapterRegistry } from "@/lib/redacao-automatica/adapter-registry";
import { createAvailableAdapterRegistry } from "@/lib/redacao-automatica/available-adapter-registry";
import { collectSource } from "@/lib/redacao-automatica/collection-service";
import { ingestHttpNewsroomCurrentFeedArticle } from "@/lib/redacao-automatica/http-newsroom-ingestion";
import { collectCurrentFeedReport } from "@/lib/redacao-automatica/newsroom-current-feed-internal";
import { feedStatus, feedTotals, type FeedReport } from "@/lib/redacao-automatica/current-feed-report";
import { createHttpPageLoader } from "@/lib/redacao-automatica/page-loaders/http-page-loader";
import { registeredSourceConfigurationProvider } from "@/lib/redacao-automatica/source-configuration-provider";
import { evaluateSourceExecution, listRegisteredSources } from "@/lib/redacao-automatica/source-registry";
import type { SourceExecutionMode } from "@/lib/redacao-automatica/types";

export type NewsroomCurrentFeedRefreshStatus =
  | "updated"
  | "up_to_date"
  | "partial";

export type NewsroomCurrentFeedRefreshResult =
  | Readonly<{
      ok: true;
      report: FeedReport;
      value: Readonly<{
        status: NewsroomCurrentFeedRefreshStatus;
        sourceCount: number;
        discoveredCount: number;
        newCandidateCount: number;
        attemptedCount: number;
        availableCount: number;
        createdCount: number;
        updatedCount: number;
        existingCount: number;
        failedCount: number;
        classificationFailedCount: number;
        hasMore: boolean;
      }>;
    }>
  | Readonly<{
      ok: false;
      report: FeedReport;
      error: Readonly<{
        code: "source_unavailable" | "collection_unavailable";
      }>;
    }>;

function availableAdapterRegistry(): AdapterRegistry {
  const registryResult = createAvailableAdapterRegistry();
  if (registryResult.ok) {
    return registryResult.value;
  }

  return {
    resolve() {
      return registryResult;
    },
    keys() {
      return [];
    },
  };
}

export async function refreshNewsroomCurrentFeed(
  requestedSourceCode?: string | null,
  executionMode: SourceExecutionMode = "manual",
): Promise<NewsroomCurrentFeedRefreshResult> {
  const normalizedSourceCode = requestedSourceCode?.trim().toLowerCase() || null;
  const sources = listRegisteredSources().filter((source) => (
    (!normalizedSourceCode || source.code === normalizedSourceCode)
    && evaluateSourceExecution(source, executionMode).ok
  ));

  const timestamp = new Date().toISOString();
  const adapterRegistry = availableAdapterRegistry();
  const pageLoader = createHttpPageLoader();
  const { report, successfulSourceCount, acceptedCount } = await collectCurrentFeedReport(
    sources.map((source) => source.code),
    {
      now: Date.now,
      collect: (sourceCode) => collectSource(
        { sourceCode, detectedAt: timestamp, executionMode },
        {
          sourceProvider: registeredSourceConfigurationProvider,
          adapterRegistry,
          pageLoader,
          now: () => new Date().toISOString(),
        },
      ),
      ingest: (candidate) => ingestHttpNewsroomCurrentFeedArticle({
        sourceCode: candidate.sourceCode,
        articleUrl: candidate.articleUrl,
        detectedAt: timestamp,
        extractedAt: timestamp,
        executionMode,
      }),
    },
  );

  if (successfulSourceCount === 0) {
    return { ok: false, report, error: { code: sources.length ? "collection_unavailable" : "source_unavailable" } };
  }
  const totals = feedTotals(report);
  const status = feedStatus(report);
  return {
    ok: true,
    report,
    value: {
      status: status === "failed" ? "partial" : status,
      sourceCount: successfulSourceCount,
      discoveredCount: acceptedCount,
      newCandidateCount: totals.created,
      attemptedCount: totals.attempted,
      availableCount: totals.available,
      createdCount: totals.created,
      updatedCount: totals.updated,
      existingCount: totals.updated + totals.reused,
      failedCount: totals.failed,
      classificationFailedCount: 0,
      hasMore: false,
    },
  };
}
