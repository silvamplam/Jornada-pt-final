import assert from "node:assert/strict";
import test from "node:test";
import { deflateRawSync } from "node:zlib";
import { feedCounts, feedStatus, feedTotals, listingStatus, sourceStatus, reportReasons, reportStages,
  type FeedIssue, type FeedReport } from "./current-feed-report";
import { decodeFeedReport, encodeFeedReport, feedRedirectLocation, MAX_FEED_LOCATION_BYTES, MAX_FEED_REPORT_BYTES } from "./current-feed-report-transport";
import { collectCurrentFeedReport, type NewsroomCurrentFeedPersistenceAction } from "./newsroom-current-feed-internal";
import type { HttpNewsroomIngestionError } from "./http-newsroom-ingestion-internal";
import type { CollectionError, SourceCollectionSummary } from "./types";

type Outcome = NewsroomCurrentFeedPersistenceAction | HttpNewsroomIngestionError | Error;
type SourceFixture = {
  sourceCode: string;
  outcomes: Outcome[];
  collection?: Partial<SourceCollectionSummary>;
  unavailable?: CollectionError;
};
const stamp = "2026-12-12T10:00:00.000Z";
function loadFailure(code: CollectionError["code"], statusCode?: number): CollectionError {
  return { code, statusCode, stage: "listing", collectionStep: "listing_load", recoverable: true,
    sourceCode: null, url: "https://private.invalid/?token=SENSITIVE", detail: "SENSITIVE" };
}
function ingestionError(stage: HttpNewsroomIngestionError["stage"], code: HttpNewsroomIngestionError["code"],
  extra: Partial<HttpNewsroomIngestionError> = {}): HttpNewsroomIngestionError {
  return { code, stage, sourceCode: null, message: "SENSITIVE", persistenceCode: null, operationIncomplete: false, ...extra };
}

async function simulate(...fixtures: SourceFixture[]) {
  let time = Date.parse(stamp);
  const collections: string[] = [];
  const attempts = new Set<string>();
  const { report } = await collectCurrentFeedReport(fixtures.map((f) => f.sourceCode), {
    now: () => time++,
    async collect(sourceCode) {
      collections.push(sourceCode);
      const fixture = fixtures.find((f) => f.sourceCode === sourceCode)!;
      if (fixture.unavailable) return { ok: false, error: fixture.unavailable };
      const candidates = fixture.outcomes.map((_, index) => {
        const url = `https://${sourceCode}.invalid/${index}`;
        return { sourceCode, originalUrl: url, normalizedUrl: url, sourcePageUrl: url, detectedAt: stamp, sourceMetadata: {} };
      });
      return { ok: true, value: {
        sourceCode, startedAt: stamp, finishedAt: stamp, listingUrls: ["https://private.invalid/list"],
        loadedListingCount: 1, discoveredCount: candidates.length, rejectedCount: 0, duplicateCount: 0,
        acceptedCount: candidates.length, candidates, errors: [], ...fixture.collection,
      } };
    },
    async ingest(candidate) {
      assert.equal(attempts.has(candidate.articleUrl), false);
      attempts.add(candidate.articleUrl);
      const fixture = fixtures.find((f) => f.sourceCode === candidate.sourceCode)!;
      const action = fixture.outcomes[Number(new URL(candidate.articleUrl).pathname.slice(1))];
      if (action instanceof Error) throw action;
      return typeof action === "string" ? { ok: true, value: { article: { action } } } : { ok: false, error: action };
    },
  });
  assert.deepEqual(collections, fixtures.map((f) => f.sourceCode));
  const totals = feedTotals(report);
  assert.equal(attempts.size, fixtures.reduce((n, f) => n + f.outcomes.length, 0));
  assert.equal(totals.attempted, attempts.size);
  for (const counts of [totals, ...report.sources.map(feedCounts)]) {
    assert.equal(counts.available, counts.created + counts.updated + counts.reused);
    assert.equal(counts.attempted, counts.available + counts.failed);
  }
  for (const field of Object.keys(totals) as (keyof typeof totals)[]) {
    const values = report.sources.map((row) => feedCounts(row)[field]);
    assert.equal(totals[field], values.some((v) => v === null) ? null : values.reduce<number>((n, v) => n + v!, 0));
  }
  assert.deepEqual(decodeFeedReport(encodeFeedReport(report)), report);
  assert.doesNotMatch(JSON.stringify(report), /SENSITIVE|\.invalid/);
  return report;
}

test("duas fontes com sucesso e ações exclusivas", async () => {
  const report = await simulate({ sourceCode: "abola", outcomes: ["created", "updated", "reused"],
    collection: { discoveredCount: 5, duplicateCount: 2 } }, { sourceCode: "record", outcomes: ["created"] });
  assert.equal(feedStatus(report), "updated");
  assert.deepEqual(feedTotals(report), { planned: 2, loaded: 2, discovered: 6, rejected: 0, duplicates: 2,
    candidates: 4, attempted: 4, created: 2, updated: 1, reused: 1, available: 4, failed: 0 });
});

test("uma fonte disponível e outra sem listagens carregadas", async () => {
  const report = await simulate({ sourceCode: "abola", outcomes: ["updated"] }, {
    sourceCode: "record", outcomes: [], collection: { loadedListingCount: 0, errors: [loadFailure("http_error", 503)] },
  });
  assert.equal(feedStatus(report), "partial");
  assert.equal(listingStatus(report.sources[1]), "Indisponível");
  assert.equal(report.sources[1].issues[0].http, 503);
  assert.equal(feedTotals(report).failed, 0);
});

test("listagem parcialmente carregada e zero falhas de integração", async () => {
  const report = await simulate({ sourceCode: "abola", outcomes: [], collection: {
    listingUrls: ["a", "b"], loadedListingCount: 1, errors: [loadFailure("timeout")],
  } });
  assert.equal(listingStatus(report.sources[0]), "Parcial");
  assert.equal(feedStatus(report), "partial");
  assert.equal(feedTotals(report).failed, 0);
});

test("consulta completa sem novidades, com e sem artigos conhecidos", async () => {
  const report = await simulate({ sourceCode: "abola", outcomes: [] }, { sourceCode: "record", outcomes: ["reused"] });
  assert.equal(feedStatus(report), "up_to_date");
  assert.deepEqual(report.sources.map(listingStatus), ["Completa", "Completa"]);
  assert.equal(feedTotals(report).reused, 1);
});

test("distingue descoberta, rejeição de ligações e causas de integração", async () => {
  const report = await simulate({
    sourceCode: "record", collection: { listingUrls: ["a", "b"], loadedListingCount: 2, rejectedCount: 1, discoveredCount: 8,
      errors: [{ ...loadFailure("parse_failed"), collectionStep: "discovery" },
        { ...loadFailure("invalid_url"), collectionStep: "link_validation" }] },
    outcomes: ["created", ingestionError("loading", "timeout"),
      ingestionError("loading", "http_error", { statusCode: 403 }), ingestionError("parsing", "parsing_failed"),
      ingestionError("normalization", "normalized_article_invalid", { causeCode: "required_field_missing" }),
      ingestionError("persistence", "persistence_failed", { persistenceCode: "snapshot_write_failed" }),
      new Error("SENSITIVE")],
  });
  assert.equal(feedTotals(report).failed, 6);
  assert.equal(report.sources[0].issues.length, 8);
  assert.deepEqual(report.sources[0].issues.map((i) => i.stage).sort(),
    ["discovery", "link_validation", "loading", "loading", "normalization", "parsing", "persistence", "unknown"]);
  assert.ok(report.sources[0].issues.some((i) => i.cause === "required_field_missing"));
  assert.ok(report.sources[0].issues.some((i) => i.cause === "snapshot_write_failed"));
});

test("falha total, antes das listagens ou na descoberta, e nenhuma fonte elegível", async () => {
  const report = await simulate({ sourceCode: "abola", outcomes: [],
    unavailable: { ...loadFailure("adapter_missing"), collectionStep: undefined, stage: "configuration" } },
    { sourceCode: "record", outcomes: [], collection: { errors: [{ ...loadFailure("parse_failed"), collectionStep: "discovery" }] } });
  assert.equal(feedStatus(report), "failed");
  assert.equal(report.sources[0].planned, null);
  assert.equal(feedTotals(report).attempted, 0);
  assert.equal(feedStatus(await simulate()), "failed");
});

test("57 tentativas com 17 novos e 40 falhas simuladas repartidas por dois jornais", async () => {
  const report = await simulate({ sourceCode: "abola", outcomes: [
    ...Array<Outcome>(17).fill("created"), ...Array<Outcome>(15).fill(ingestionError("loading", "timeout")),
  ] }, { sourceCode: "record", outcomes: Array<Outcome>(25).fill(ingestionError("loading", "http_error", { statusCode: 503 })) });
  assert.equal(feedTotals(report).attempted, 57);
  assert.equal(feedTotals(report).available, 17);
  assert.equal(feedTotals(report).failed, 40);
  assert.deepEqual(report.sources.map((row) => row.issues.map((issue) => issue.count)), [[15], [25]]);
  assert.equal(sourceStatus(report.sources[1]), "failed");
  assert.equal(feedStatus(report), "partial");
  assert.ok(encodeFeedReport(report).length < 512);
});

test("transporte rejeita formatos desconhecidos, códigos livres e expansão excessiva", () => {
  const pack = (value: string) => "1." + deflateRawSync(value).toString("base64url");
  const badCode = ["record", 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, [["collection", "listing_load", "SENSITIVE", null, 503, 1, null]]];
  for (const value of ["bad", "2.abc", pack("a".repeat(300000)), pack(JSON.stringify([0, 0, [badCode]]))]) {
    assert.equal(decodeFeedReport(value), null);
  }
});

function largeReport(issues: FeedIssue[]): FeedReport {
  const startedAt = Date.parse(stamp);
  const finishedAt = startedAt + 23761;
  const candidates = 17 + issues.reduce((sum, i) => sum + (i.scope === "integration" ? i.count : 0), 0);
  const sources = ["record", "abola"].map((sourceCode) => ({
    sourceCode, startedAt, finishedAt, planned: 2, loaded: 1, discovered: candidates + 3,
    rejected: 1, duplicates: 2, candidates, created: 12, updated: 3, reused: 2, issues,
  }));
  return { startedAt, finishedAt, sources };
}

function rawSize(report: FeedReport) {
  const rows = report.sources.map((row) => [
    row.sourceCode, row.startedAt, row.finishedAt, row.planned, row.loaded, row.discovered, row.rejected,
    row.duplicates, row.candidates, row.created, row.updated, row.reused,
    row.issues.map((i) => [i.scope, i.stage, i.code, i.cause ?? null, i.http ?? null, i.count, i.detail ?? null]),
  ]);
  const data = JSON.stringify([report.startedAt, report.finishedAt, rows, null]);
  return { json: Buffer.byteLength(data), encoded: 2 + deflateRawSync(data).toString("base64url").length };
}

const httpIssues: FeedIssue[] = Array.from({ length: 500 }, (_, i) => ({
  scope: "integration", stage: "loading", code: "http_error", http: 100 + i, count: 1 + ((i * 7919) % 937),
}));

test("o último relatório de 3072 bytes chega intacto e o primeiro acima do limite é abreviado", (t) => {
  const found = new Set<number>();
  for (let n = 1; n <= httpIssues.length && found.size < 2; n++) {
    const report = largeReport(httpIssues.slice(0, n));
    const size = rawSize(report).encoded;
    if (size < MAX_FEED_REPORT_BYTES - 32 || size > MAX_FEED_REPORT_BYTES + 32) continue;
    for (let extra = 0; extra < 100 && found.size < 2; extra++) {
      report.sources[0].finishedAt = report.finishedAt - extra;
      const length = rawSize(report).encoded;
      if (found.has(length) || (length !== 3072 && length !== 3073)) continue;
      const encoded = encodeFeedReport(report);
      const roundTrip = decodeFeedReport(encoded);
      assert.ok(roundTrip);
      if (length === 3072) assert.deepEqual(roundTrip, report);
      else assert.equal(roundTrip.compact, "reasons");
      assert.deepEqual(feedTotals(roundTrip), feedTotals(report));
      t.diagnostic(`${length} bytes → ${encoded.length} bytes.`);
      found.add(length);
    }
  }
  assert.equal(found.size, 2);
});

test("limite do relatório comprimido e agrupamento por motivo sem perda de contagens", (t) => {
  const report = largeReport(httpIssues);
  const size = rawSize(report);
  assert.ok(size.encoded > MAX_FEED_REPORT_BYTES);
  const encoded = encodeFeedReport(report);
  const decoded = decodeFeedReport(encoded);
  assert.ok(decoded);
  assert.equal(decoded.compact, "reasons");
  assert.deepEqual(feedTotals(decoded), feedTotals(report));
  assert.deepEqual(decoded.sources.map(feedCounts), report.sources.map(feedCounts));
  assert.deepEqual(decoded.sources.map(sourceStatus), report.sources.map(sourceStatus));
  assert.equal(decoded.sources[0].issues[0].code, "http_error");
  assert.equal(decoded.sources[0].issues[0].http, undefined);
  assert.ok(encoded.length <= MAX_FEED_REPORT_BYTES);
  t.diagnostic(`HTTP 100–599 nas duas fontes: ${size.encoded} bytes → ${encoded.length} bytes.`);
});

test("vários milhares de grupos excedem também o limite descomprimido e preservam as etapas", (t) => {
  const issues: FeedIssue[] = [];
  for (const stage of Object.keys(reportStages) as FeedIssue["stage"][]) {
    for (const code of Object.keys(reportReasons) as FeedIssue["code"][]) {
      if (code === "grouped") continue;
      for (const cause of Object.keys(reportReasons) as FeedIssue["code"][]) {
        if (cause === "grouped") continue;
        issues.push({ scope: stage === "discovery" ? "collection" : "integration", stage, code, cause, count: 1 });
      }
    }
  }
  const report = largeReport(issues);
  const size = rawSize(report);
  assert.ok(size.json > 256 * 1024);
  const encoded = encodeFeedReport(report);
  const decoded = decodeFeedReport(encoded);
  assert.ok(decoded);
  assert.equal(decoded.compact, "stages");
  assert.deepEqual(feedTotals(decoded), feedTotals(report));
  assert.deepEqual(decoded.sources.map(sourceStatus), report.sources.map(sourceStatus));
  assert.deepEqual(decoded.sources.map(listingStatus), report.sources.map(listingStatus));
  assert.equal(decoded.sources[0].issues.length, Object.keys(reportStages).length);
  t.diagnostic(`Carga extrema: ${size.json} bytes JSON, ${size.encoded} bytes comprimidos e codificados → ${encoded.length} bytes.`);
});

test("o Location aceita o último byte disponível e reduz filtros acima do limite", () => {
  const report = largeReport(httpIssues.slice(0, 5));
  const base = "https://jornada.local/admin/editorial/redacao-automatica/mesa?tab=novas&feed_failed=9&query=";
  const budget = MAX_FEED_LOCATION_BYTES - Buffer.byteLength(feedRedirectLocation(new URL(base), report));
  for (const [extra, expected] of [[-1, 4095], [0, 4096], [1, null]] as const) {
    const url = new URL(base + "a".repeat(budget + extra));
    const location = feedRedirectLocation(url, report);
    const query = new URL(location, url).searchParams;
    if (expected !== null) assert.equal(Buffer.byteLength(location), expected);
    else assert.equal(query.has("query"), false);
    assert.ok(Buffer.byteLength(location) <= MAX_FEED_LOCATION_BYTES);
    assert.equal(query.get("tab"), "novas");
    assert.equal(query.get("feed_failed"), "9");
    assert.deepEqual(decodeFeedReport(query.get("feed_report")), report);
  }
});
