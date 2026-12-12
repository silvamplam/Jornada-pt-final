import type { HttpNewsroomIngestionError, HttpNewsroomIngestionErrorCode } from "./http-newsroom-ingestion-internal";
import type { NewsroomPersistenceErrorCode } from "./newsroom-article-persistence-internal";
import type { CollectionError, SourceCollectionSummary } from "./types";
import { safeCollectionDetail, type SafeCollectionDetail } from "./collection-error-detail";

export const reportStages = {
  configuration: "Configuração da fonte",
  listing: "Consulta das listagens",
  listing_setup: "Preparação das listagens",
  listing_load: "Carregamento da listagem",
  discovery: "Descoberta de artigos",
  link_validation: "Validação das ligações",
  loading: "Carregamento do artigo",
  parsing: "Extração do conteúdo",
  validation: "Validação dos dados",
  normalization: "Normalização",
  persistence: "Gravação na base de dados",
  unknown: "Etapa desconhecida",
} as const;

export const reportReasons = {
  input_invalid: "Os dados recebidos são inválidos.",
  source_not_found: "A fonte não foi encontrada.",
  source_inactive: "A fonte está inativa para esta operação.",
  legal_hold: "A fonte está suspensa para validação jurídica.",
  source_forbidden: "A operação não está autorizada para esta fonte.",
  adapter_unavailable: "O adaptador está indisponível.",
  adapter_missing: "O adaptador não foi encontrado.",
  adapter_source_mismatch: "O adaptador pertence a outra fonte.",
  invalid_adapter_key: "O identificador do adaptador é inválido.",
  duplicate_adapter_key: "O identificador do adaptador está duplicado.",
  invalid_url: "A ligação é inválida.",
  domain_not_allowed: "O domínio não está autorizado.",
  private_network_blocked: "O destino foi bloqueado pela política de rede.",
  dns_resolution_failed: "Não foi possível resolver o endereço da fonte.",
  redirect_blocked: "O redirecionamento foi bloqueado.",
  timeout: "O pedido excedeu o tempo de espera.",
  http_error: "A fonte devolveu uma resposta HTTP não aceite.",
  response_too_large: "A resposta excedeu o tamanho permitido.",
  load_failed: "Não foi possível carregar a página.",
  unsupported_content: "O formato do conteúdo não é suportado.",
  parse_failed: "Não foi possível interpretar o conteúdo recebido.",
  required_field_missing: "Faltam dados obrigatórios.",
  duplicate: "O registo já foi processado.",
  normalized_article_invalid: "O artigo normalizado é inválido.",
  parsing_failed: "Não foi possível extrair o conteúdo do artigo.",
  persistence_failed: "Não foi possível concluir a gravação.",
  article_write_failed: "A gravação do artigo falhou.",
  snapshot_write_failed: "A gravação da versão do artigo falhou.",
  persistence_conflict: "A gravação encontrou um conflito.",
  persistence_unavailable: "O serviço de gravação está indisponível.",
  unknown: "Causa desconhecida.",
  grouped: "Ocorrências agrupadas nesta etapa.",
} satisfies Record<HttpNewsroomIngestionErrorCode | NewsroomPersistenceErrorCode | "unknown" | "grouped", string>;

export type FeedIssue = {
  scope: "collection" | "integration";
  stage: keyof typeof reportStages;
  code: keyof typeof reportReasons;
  cause?: keyof typeof reportReasons;
  detail?: SafeCollectionDetail;
  http?: number;
  count: number;
};

export type FeedSourceReport = {
  sourceCode: string;
  startedAt: number;
  finishedAt: number;
  planned: number | null;
  loaded: number;
  discovered: number;
  rejected: number;
  duplicates: number;
  candidates: number;
  created: number;
  updated: number;
  reused: number;
  issues: FeedIssue[];
};

export type FeedReport = {
  startedAt: number;
  finishedAt: number;
  sources: FeedSourceReport[];
  compact?: "reasons" | "stages";
};

type IssueDetails = Omit<FeedIssue, "count">;

export function recordFeedIssue(row: FeedSourceReport, details: IssueDetails) {
  const { scope, stage, code, cause, http } = details;
  const detail = safeCollectionDetail(details.detail);
  const issue: IssueDetails = {
    scope,
    stage: Object.hasOwn(reportStages, stage) ? stage : "unknown",
    code: Object.hasOwn(reportReasons, code) ? code : "unknown",
    ...(cause && Object.hasOwn(reportReasons, cause) && { cause }),
    ...(detail && { detail }),
    ...(typeof http === "number" && Number.isInteger(http) && http >= 100 && http <= 599 && { http }),
  };
  const existing = row.issues.find((item) => item.scope === issue.scope && item.stage === issue.stage
    && item.code === issue.code && item.cause === issue.cause && item.http === issue.http && item.detail === issue.detail);
  if (existing) existing.count += 1;
  else row.issues.push({ ...issue, count: 1 });
}

function collectionStage(error: CollectionError): FeedIssue["stage"] {
  if (error.collectionStep) return error.collectionStep;
  switch (error.stage) {
    case "article": return "loading";
    default: return error.stage;
  }
}

export function sourceCollectionReport(
  sourceCode: string, startedAt: number, finishedAt: number,
  summary: SourceCollectionSummary | null, errors: readonly CollectionError[],
): FeedSourceReport {
  const row: FeedSourceReport = {
    sourceCode, startedAt, finishedAt,
    planned: summary ? summary.listingUrls.length + errors.filter((e) => e.collectionStep === "listing_setup").length : null,
    loaded: summary?.loadedListingCount ?? 0,
    discovered: summary?.discoveredCount ?? 0,
    rejected: summary?.rejectedCount ?? 0,
    duplicates: summary?.duplicateCount ?? 0,
    candidates: 0,
    created: 0, updated: 0, reused: 0, issues: [],
  };
  for (const error of errors) {
    recordFeedIssue(row, {
      scope: "collection", stage: collectionStage(error), code: error.code,
      detail: safeCollectionDetail(error.detail),
      ...(error.statusCode !== undefined && { http: error.statusCode }),
    });
  }
  return row;
}

export function recordIngestionError(row: FeedSourceReport, error: HttpNewsroomIngestionError) {
  const cause = error.persistenceCode ?? error.causeCode;
  recordFeedIssue(row, {
    scope: "integration", stage: error.stage, code: error.code,
    detail: error.safeDetail,
    ...(cause && { cause }), ...(error.statusCode !== undefined && { http: error.statusCode }),
  });
}

export function feedCounts(row: FeedSourceReport) {
  const { planned, loaded, discovered, rejected, duplicates, candidates, created, updated, reused } = row;
  const available = created + updated + reused;
  const failed = row.issues.reduce((n, issue) => n + (issue.scope === "integration" ? issue.count : 0), 0);
  return { planned, loaded, discovered, rejected, duplicates, candidates, attempted: available + failed, created, updated, reused, available, failed };
}

export type FeedCounts = ReturnType<typeof feedCounts>;

export function feedTotals(report: FeedReport): FeedCounts {
  const total: FeedCounts = {
    planned: 0, loaded: 0, discovered: 0, rejected: 0, duplicates: 0, candidates: 0,
    attempted: 0, created: 0, updated: 0, reused: 0, available: 0, failed: 0,
  };
  for (const row of report.sources) {
    const counts = feedCounts(row);
    for (const field of Object.keys(total) as (keyof FeedCounts)[]) {
      if (field === "planned") {
        total.planned = total.planned === null || counts.planned === null ? null : total.planned + counts.planned;
      } else {
        total[field] += counts[field];
      }
    }
  }
  return total;
}

export function listingStatus(row: FeedSourceReport) {
  if (row.loaded === 0) return "Indisponível";
  if (row.loaded !== row.planned || row.issues.some((issue) =>
    issue.scope === "collection" && issue.stage !== "link_validation")) return "Parcial";
  return "Completa";
}

export type FeedStatus = "updated" | "up_to_date" | "partial" | "failed";

export function sourceStatus(row: FeedSourceReport): FeedStatus {
  const { attempted, available } = feedCounts(row);
  const failedDiscoveries = row.issues.reduce((n, issue) => n + (issue.stage === "discovery" ? issue.count : 0), 0);
  if (row.loaded <= failedDiscoveries || (attempted > 0 && available === 0)) return "failed";
  if (row.issues.length || row.loaded !== row.planned) return "partial";
  return row.created + row.updated > 0 ? "updated" : "up_to_date";
}

export function feedStatus(report: FeedReport): FeedStatus {
  const states = report.sources.map(sourceStatus);
  if (states.every((state) => state === "failed")) return "failed";
  if (states.some((state) => state === "partial" || state === "failed")) return "partial";
  return states.includes("updated") ? "updated" : "up_to_date";
}
