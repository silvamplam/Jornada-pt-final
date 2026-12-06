import assert from "node:assert/strict";
import test from "node:test";

import { isPublishedMatchSummaryHighlight } from "./public-match-summary-highlight.server";

test("resolve apenas o artigo publicado apontado pelo slug local da notícia", async () => {
  const paths: string[] = [];
  const read = async (path: string) => { paths.push(path); return [{ id: "article" }]; };
  assert.equal(await isPublishedMatchSummaryHighlight("/noticias/edi%C3%A7%C3%A3o-do-jogo", read), true);
  assert.equal(await isPublishedMatchSummaryHighlight("https://www.jornada.pt/noticias/edi%C3%A7%C3%A3o-do-jogo/?ref=capa#texto", read), true);
  assert.equal(paths[0], paths[1]);
  const url = new URL(paths[0], "https://api.invalid");
  assert.equal(url.pathname, "/editorial_articles");
  assert.equal(url.searchParams.get("slug"), "eq.edição-do-jogo");
  assert.equal(url.searchParams.get("status"), "eq.published");
  assert.equal(url.searchParams.get("select"), "id");
  assert.equal(url.searchParams.get("limit"), "2");
});

test("o leitor de conteúdos só aceita peças editoriais publicadas com texto", async () => {
  const read = async (path: string) => {
    const url = new URL(path, "https://api.invalid");
    assert.equal(url.pathname, "/editorial_contents");
    assert.equal(url.searchParams.get("slug"), "eq.entrevista");
    assert.equal(url.searchParams.get("status"), "eq.published");
    assert.equal(url.searchParams.get("content_type"), "in.(reportagem,entrevista,especial)");
    assert.equal(url.searchParams.get("or"), "(body.neq.,summary.neq.)");
    return [{ id: "content" }];
  };
  assert.equal(await isPublishedMatchSummaryHighlight("/conteudos/entrevista", read), true);
});

test("apontadores inválidos ou externos não consultam o catálogo", async () => {
  let reads = 0;
  for (const href of [null, "", "https://example.com/noticias/titulo", "//example.com/noticias/titulo",
    "https://editor@jornada.pt/noticias/titulo", "https://jornada.pt:8443/noticias/titulo",
    "/noticias/", "/noticias/uma/outra", "/noticias/barra%2Fextra", "/noticias/%ZZ", "/admin/editorial"]) {
    assert.equal(await isPublishedMatchSummaryHighlight(href, async () => { reads++; return [{ id: "x" }]; }), false);
  }
  assert.equal(reads, 0);
});

test("artigos inexistentes, não publicados, ambíguos ou com falha de leitura fecham a porta ao resumo", async () => {
  const href = "/noticias/destaque";
  assert.equal(await isPublishedMatchSummaryHighlight(href, async () => []), false);
  assert.equal(await isPublishedMatchSummaryHighlight(href, async () => [{ id: "a" }, { id: "b" }]), false);
  assert.equal(await isPublishedMatchSummaryHighlight(href, async () => { throw new Error("indisponível"); }), false);
});
