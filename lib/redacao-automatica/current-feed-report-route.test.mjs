import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire, registerHooks } from "node:module";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

// Exercise the real POST, registry, adapters and article writer. Only HTTP I/O is simulated.
registerHooks({ resolve(specifier, context, next) {
  return specifier === "server-only" ? { url: "node:fs", shortCircuit: true } : next(specifier, context);
} });
const require = createRequire(import.meta.url);
globalThis.React = React;
require.extensions[".css"] = (module) => { module.exports = {}; };
const requests = [];
const rpc = [];
const pages = {};
const loader = require.resolve("./page-loaders/http-page-loader.ts");
require.cache[loader] = { exports: { createHttpPageLoader: () => ({ async load(request) {
  requests.push(request);
  const body = pages[request.url];
  if (!body) return { ok: false, error: {
    code: "http_error", stage: request.purpose, statusCode: 503,
    sourceCode: request.sourceCode, recoverable: true, url: request.url, detail: "SENSITIVE",
  } };
  return { ok: true, value: { requestedUrl: request.url, finalUrl: request.url, body,
    statusCode: 200, contentType: "text/html", loadedAt: new Date().toISOString(), redirectCount: 0, byteLength: Buffer.byteLength(body) } };
} }) } };
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://database.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "local-test";
globalThis.fetch = async (input, init) => {
  rpc.push([String(input), init?.method]);
  assert.equal(String(input), "https://database.invalid/rest/v1/rpc/newsroom_persist_article_snapshot");
  assert.equal(init?.method, "POST");
  return Response.json([{ article_id: "00000000-0000-4000-8000-000000000101", article_action: "updated",
    snapshot_id: "00000000-0000-4000-8000-000000000102", snapshot_action: "created" }]);
};

const { POST } = require("../../app/api/admin/editorial/redacao-automatica/current-feed/route.ts");
const { decodeFeedReport, encodeFeedReport, MAX_FEED_LOCATION_BYTES } = require("./current-feed-report-transport.ts");
const { formatFeedReport, default: Panel } = require("../../app/admin/editorial/redacao-automatica/_feedReport.tsx");
const mesa = "/admin/editorial/redacao-automatica/mesa";

function findReportPanel(element) {
  if (!React.isValidElement(element)) return null;
  if (element.type === Panel) return element;
  for (const child of React.Children.toArray(element.props.children)) {
    const result = findReportPanel(child);
    if (result) return result;
  }
  return null;
}

async function submit(source = "", returnTo = mesa + "?tab=publicadas&classification=sporting") {
  const response = await POST(new Request("http://local.invalid/api", { method: "POST",
    body: new URLSearchParams({ source, return_to: returnTo }) }));
  assert.equal(response.status, 303);
  assert.ok(Buffer.byteLength(response.headers.get("location")) <= MAX_FEED_LOCATION_BYTES);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const url = new URL(response.headers.get("location"), "http://local.invalid");
  const report = decodeFeedReport(url.searchParams.get("feed_report"));
  assert.ok(report);
  return { url, report };
}

test("POST → 303 → painel da Mesa: uma recolha, uma RPC por artigo gravado e zero leituras de diagnóstico", async () => {
  const record = "https://www.record.pt/futebol/futebol-nacional/liga-betclic/porto/detalhe/artigo-minimo";
  const abola = "https://www.abola.pt/noticias/artigo-minimo-9876543210987654321";
  const failing = "https://www.abola.pt/noticias/outro-artigo-1234567890123456789";
  const anchor = (url) => `<a href="${url}">Notícia</a>`;
  pages["https://www.record.pt/"] = anchor(record);
  pages["https://www.abola.pt/ultimas-noticias/"] = anchor(abola) + anchor(failing) + anchor(abola);
  for (const [source, url] of [["abola", abola], ["record", record]]) {
    pages[url] = readFileSync(new URL(`./__fixtures__/${source}/article-valid-minimal.html`, import.meta.url), "utf8");
  }
  const { url, report } = await submit();
  assert.equal(url.pathname, mesa);
  assert.equal(url.searchParams.get("tab"), "publicadas");
  assert.equal(url.searchParams.get("classification"), "sporting");
  assert.equal(url.searchParams.get("feed_existing"), "2");
  assert.equal(url.searchParams.get("feed_updated"), "2");
  assert.equal(url.searchParams.get("feed_failed"), "1");
  assert.deepEqual(report.sources.map((row) => [row.sourceCode, row.updated, row.reused, row.duplicates]),
    [["record", 1, 0, 0], ["abola", 1, 0, 1]]);
  const text = formatFeedReport(report);
  const mesaPage = require("../../app/admin/editorial/redacao-automatica/mesa/page.tsx").default;
  const tree = await mesaPage({ searchParams: Promise.resolve({ ...Object.fromEntries(url.searchParams), fixture: "visual" }) });
  const panel = findReportPanel(tree);
  assert.ok(panel, "A página de destino tem de apresentar o relatório recebido no redirecionamento.");
  const html = renderToStaticMarkup(panel);
  assert.match(html, /Relatório de recolha/);
  assert.match(html, /<details/);
  assert.match(text, /A Bola[\s\S]*1 × Integração.*HTTP 503/);
  assert.match(text, /Total global[\s\S]*Reutilizados sem alterações: 0/);
  assert.doesNotMatch(html + text, /SENSITIVE|database\.invalid|artigo-minimo|local-test/);
  assert.equal(requests.filter((r) => r.purpose === "listing").length, 2);
  assert.deepEqual(requests.filter((r) => r.purpose === "article").map((r) => r.url).sort(), [abola, record, failing].sort());
  assert.equal(rpc.length, 2);
});

test("uma fonte suspensa regressa à página legada com relatório vazio sem I/O", async () => {
  const before = [requests.length, rpc.length];
  const { url, report } = await submit("ojogo", "");
  assert.equal(url.pathname, "/admin/editorial/redacao-automatica");
  assert.equal(url.searchParams.get("feed_error"), "source_unavailable");
  assert.deepEqual(report.sources, []);
  assert.match(formatFeedReport(report), /Nenhuma fonte disponível/);
  assert.deepEqual([requests.length, rpc.length], before);
});

test("o detalhe seguro identificado pelo extrator sobrevive até ao relatório de falha total", async () => {
  const restricted = "https://www.record.pt/futebol/futebol-nacional/liga-betclic/sporting/detalhe/artigo-restrito";
  pages["https://www.record.pt/"] = `<a href="${restricted}">Artigo</a>`;
  pages[restricted] = readFileSync(new URL("./__fixtures__/record/article-restricted.html", import.meta.url), "utf8");
  const before = rpc.length;
  const { report } = await submit("record");
  assert.match(formatFeedReport(report), /^Relatório de recolha · Falha/);
  assert.match(formatFeedReport(report), /O artigo está restrito ou apresenta sinais de truncagem/);
  assert.equal(report.sources[0].issues[0].scope, "integration");
  assert.equal(rpc.length, before);
});

test("redirecionamento com filtros excessivos preserva a Mesa e descarta resultados antigos", async () => {
  const before = [requests.length, rpc.length];
  const { url, report } = await submit("indisponivel", mesa + "?tab=publicadas&feed_state=updated&feed_report=old&query=" + "á".repeat(2000));
  assert.equal(url.pathname, mesa);
  assert.equal(url.searchParams.get("feed_error"), "source_unavailable");
  assert.equal(url.searchParams.get("feed_state"), null);
  assert.equal(url.searchParams.get("tab"), "publicadas");
  assert.equal(url.searchParams.get("query"), null);
  assert.deepEqual(report.sources, []);
  assert.deepEqual([requests.length, rpc.length], before);
});

test("a versão abreviada assinala a limitação no painel e no texto para copiar", () => {
  const issues = Array.from({ length: 500 }, (_, i) => ({
    scope: "integration", stage: "loading", code: "http_error", http: i + 100, count: 1 + (i * 193) % 991,
  }));
  const candidates = issues.reduce((sum, i) => sum + i.count, 0);
  const sources = ["abola", "record"].map((sourceCode) => ({
    sourceCode, startedAt: 0, finishedAt: 1000, planned: 1, loaded: 1, discovered: candidates,
    rejected: 0, duplicates: 0, candidates, created: 0, updated: 0, reused: 0, issues,
  }));
  const report = decodeFeedReport(encodeFeedReport({ startedAt: 0, finishedAt: 1000, sources }));
  assert.ok(report?.compact);
  const text = formatFeedReport(report);
  assert.match(text, /Relatório abreviado/);
  assert.match(renderToStaticMarkup(React.createElement(Panel, { report })), /Relatório abreviado/);
  assert.ok(text.includes("Falhas de integração: " + 2 * candidates));
});
