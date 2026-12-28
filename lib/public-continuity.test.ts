import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import * as React from "react";
import { nextDataCacheFixture } from "./__fixtures__/public-matchday-structure/next-cache";
import { pageFixture, interceptPhysicalRead, loadPageAtBaseOrHead } from "./__fixtures__/public-matchday-structure/page";
import { withArticleContextTransport } from "./__fixtures__/public-article-matchday-context/transport";
import { makeEdition, saveEdition, savedEdition, forgetEdition, type PublicEdition } from "./public-edition.server";
import { GET as recovery } from "../app/indisponivel/route";
import { publicReadGuard } from "./public-read-guard";
import { currentPublicReader } from "./public-read-context";

const localRequire = createRequire(import.meta.url);
const css = localRequire.extensions[".css"];
localRequire.extensions[".css"] = module => { module.exports = {}; };
Object.assign(globalThis, { React });
const { withPublicContinuity, PublicReadFailure, publicMissing } =
  localRequire("../components/public/PublicContinuity") as typeof import("../components/public/PublicContinuity");
const home = localRequire("../app/page").default;
const season = localRequire("../app/competicoes/[competitionSlug]/[seasonLabel]/page").default;
const news = localRequire("../app/noticias/[slug]/page").default;
const page = loadPageAtBaseOrHead(false);
if (css) localRequire.extensions[".css"] = css;
else delete localRequire.extensions[".css"];

const path = "/competicoes/liga-portugal/2026-27/jornadas/4";
const params = Promise.resolve({ competitionSlug: "liga-portugal", seasonLabel: "2026-27", matchdayNumber: "4" });
const editionOf = (view: unknown) => (view as React.ReactElement<{ edition: PublicEdition }>).props.edition;

test("jornada, época e capa sobrevivem ao 522 sem expor o erro nem recuperar outra jornada", async () => {
  const data = pageFixture(false);
  data.competitions[0].slug = "liga-portugal";
  data.matchday_editorial_desk_control[0].is_managed = true;
  data.matchday_reference_compositions = [];
  data.matchday_reference_composition_items = [];
  data.matchday_editorials[0].headline_link_url = "/noticias/publica";
  const cache = nextDataCacheFixture();
  let outage = false;
  await withArticleContextTransport(data, async calls => {
    const current = await cache.request(() => page({ params }));
    assert.ok(current);
    const copy = await savedEdition(path);
    assert.ok(copy, calls.map(c => c.table).join(" "));
    assert.ok(copy.stories.some(s => s.title === "Editorial fixture"));
    assert.ok(copy.matches.some(m => m.score === "2–1"));
    assert.doesNotMatch(JSON.stringify(copy), /Unused venue|\.jpg|fixture-only-key|service_role/);
    await saveEdition(makeEdition(path.replace("jornadas/4", "jornadas/3"), Date.now(),
      "Arquivo", [{ title: "Anterior" }]), true);
    assert.deepEqual(await savedEdition("/"), copy);
    outage = true;
    for (const render of [() => page({ params }), home, () => season({ params })]) {
      const result = await cache.request<unknown>(render);
      assert.deepEqual(editionOf(result), copy);
      assert.doesNotMatch(JSON.stringify(result), /secret-522|cloudflare/i);
    }
    const n = calls.length;
    await cache.request(() => page({ params }));
    assert.equal(calls.length, n);
    assert.equal(await savedEdition(path + "0"), null);
    await forgetEdition("/noticias/publica");
    assert.equal(await savedEdition("/"), null);
    assert.equal(await savedEdition(path), null);
  }, async ({ table }) => {
    if (outage) return new Response("<html>secret-522</html>", { status: 522 });
    return interceptPhysicalRead(table) ?? (!(table in data) ? Response.json([]) : undefined);
  });
});

test("notícia publicada, falha, retoma, retirada e segunda falha", async t => {
  const rows = [{ id: "fixture", slug: "futebol", title: "Notícia", body: "Texto confirmado",
    status: "published", author: "Redação", secret: "invisível" }];
  const articlePath = "/noticias/futebol";
  const render = () => news({ params: Promise.resolve({ slug: "futebol" }) });
  let outage = false;
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  await withArticleContextTransport({ editorial_articles: rows }, async () => {
    await render();
    outage = true;
    const saved = editionOf(await render());
    assert.match(JSON.stringify(saved), /Texto confirmado/);
    assert.doesNotMatch(JSON.stringify(saved), /invisível/);
    outage = false;
    now += 16_000;
    rows[0].title = "Correção";
    await render();
    assert.equal((await savedEdition(articlePath))?.stories[0].title, "Correção");
    rows[0].status = "draft";
    await assert.rejects(render, { digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
    outage = true;
    await assert.rejects(render, /NEXT_REDIRECT/);
    assert.equal(await savedEdition(articlePath), null);
  }, async ({table}) => outage ? new Response("erro", {status: 522}) :
    table !== "editorial_articles" ? Response.json([]) : undefined);
});

test("sem cópia válida há 503, sem diagnóstico, sem redirecionamento externo", async () => {
  const slug = "/noticias/expirada";
  await saveEdition(makeEdition(slug, Date.now() - 7 * 3600_000, "Teste", [{ title: "Expirada" }]));
  assert.equal(await savedEdition(slug), null);
  await assert.rejects(withPublicContinuity(slug, async () => { throw new PublicReadFailure(); }),
    { digest: "NEXT_REDIRECT;replace;/indisponivel?voltar=%2Fnoticias%2Fexpirada;307;" });
  const result = recovery(new Request("http://localhost/indisponivel?voltar=%2F%2Fexterno.invalid%22%3E"));
  assert.equal(result.status, 503);
  assert.equal(result.headers.get("Retry-After"), "60");
  assert.match(result.headers.get("Cache-Control")!, /no-store/);
  assert.doesNotMatch(await result.text(), /externo|diagnóstico|Supabase|\b522\b/i);
  await assert.rejects(withPublicContinuity("/noticias/ausente", () => publicMissing("/noticias/ausente")),
    { digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
});

test("não partilha dados com pedidos administrativos e não troca uma edição válida por erro ou resposta antiga", async () => {
  const slug = "/noticias/segura";
  const story = { title: "Teste", linkUrl: "https://external.invalid", workspace: "draft" };
  const good = makeEdition(slug, Date.now(), "Pública", [story]);
  const read = withPublicContinuity(slug, async () => {
    assert.ok(currentPublicReader());
    await saveEdition(good);
    await saveEdition(makeEdition(slug, good.at - 1, "Antiga", [story]));
    await saveEdition(makeEdition(slug, good.at, "Vazia", []));
    return React.createElement("main");
  });
  assert.equal(currentPublicReader(), undefined);
  await read;
  assert.deepEqual(await savedEdition(slug), good);
  assert.doesNotMatch(JSON.stringify(good), /external|draft/);
  await assert.rejects(withPublicContinuity(slug, async () => {
    currentPublicReader()!.denied = true;
    throw new PublicReadFailure();
  }), /NEXT_REDIRECT/);
});

test("só uma leitura pendente mesmo depois do TTL, prazo efetivo, pausa e recuperação", async t => {
  let starts = 0;
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  let aborted = false;
  const read = publicReadGuard<string>("test", 1800, 25);
  const load = (signal: AbortSignal) => {
    starts++;
    signal.addEventListener("abort", () => { aborted = true; });
    return new Promise<string>(() => {});
  };
  const first = read("a,b", load);
  now += 3000;
  for (let i = 0; i < 100; i++) assert.equal(read("a,b", load), first);
  await assert.rejects(first.read, /timeout/);
  assert.ok(aborted);
  assert.equal(starts, 1);
  assert.throws(() => read("b", load), /paused/);
  now += 15_001;
  assert.equal(await read("a,b", async () => "ok").read, "ok");
});
