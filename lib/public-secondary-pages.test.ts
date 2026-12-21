import { nextDataCacheFixture } from "./__fixtures__/public-matchday-structure/next-cache";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { load } from "cheerio";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { articleContextFixture, fixtureArticle, withArticleContextTransport } from "./__fixtures__/public-article-matchday-context/transport";

Object.assign(globalThis, { React });
const require = createRequire(import.meta.url);
require.extensions[".css"] = (module) => { module.exports = {}; };
const { default: NewsArticlePage } = require("../app/noticias/[slug]/page") as typeof import("../app/noticias/[slug]/page");
const { default: GamesPage } = require("../app/competicoes/[competitionSlug]/[seasonLabel]/jornadas/[matchdayNumber]/jogos/page") as typeof import("../app/competicoes/[competitionSlug]/[seasonLabel]/jornadas/[matchdayNumber]/jogos/page");

for (const activeAd of [false, true]) {
  test(`notícia sem sugestões e com a barra de jogos intacta (publicidade ${activeAd ? "ativa" : "inativa"})`, async () => {
    const data = articleContextFixture(false);
    data.editorial_articles = [
      { ...fixtureArticle, id: "current", slug: "principal", status: "published", title: "Notícia principal",
        body: "Primeiro parágrafo.\n\nSegundo parágrafo.", image_url: "/foto.jpg", image_caption: "Legenda" },
      { ...fixtureArticle, id: "other", slug: "outra", status: "published", title: "Outra notícia" },
    ];
    data.site_advertising_slots = [
      { slot_key: "lateral_primary", is_active: activeAd, target_url: "/campanha", image_url: "/campanha.jpg" },
    ];
    await withArticleContextTransport(data, async (calls) => {
      const page = await nextDataCacheFixture().request(() => NewsArticlePage({ params: Promise.resolve({ slug: "principal" }) }));
      const $ = load(renderToStaticMarkup(page));
      assert.equal($("main h1").text(), "Notícia principal");
      assert.equal($("main figure figcaption").text(), "Legenda");
      assert.equal($(".news-article-body p").length, 2);
      assert.equal($("main a[href^='/noticias/'], .news-article-side-panel").length, 0);
      assert.equal($("main aside").length, Number(activeAd));
      assert.equal($("main aside a[href='/campanha']").length, Number(activeAd));
      assert.equal($("[data-public-match-card]").length, 3);
      assert.equal($("[data-public-match-card] a[href='/noticias/cronica']").text(), "Crónica");
      assert.equal(calls.filter(({ table }) => table === "editorial_articles").length, 1);
    }, async ({ table, query }) => {
      if (table === "match_chronicles") return Response.json([{ match_id: "match-a", article: { slug: "cronica" } }]);
      if (table === "matchdays" && query.has("roundup.status")) return Response.json([]);
    });
  });
}

test("a página de jogos mostra os cartões sem pedir nem apresentar as últimas notícias", async () => {
  const data = articleContextFixture(false);
  data.matchday_latest_news = [
    { id: "item", status: "published", matchday_id: "day-4", title: "Outra notícia", link_url: "/noticias/outra", sort_order: 1 },
  ];
  await withArticleContextTransport(data, async (calls) => {
    const params = Promise.resolve({ competitionSlug: "liga-fixture", seasonLabel: "2026-27", matchdayNumber: "4" });
    const $ = load(renderToStaticMarkup(await GamesPage({ params })));
    assert.equal($(".public-games-list article").length, 3);
    assert.equal($(".public-games-layout aside, .public-games-layout a[href^='/noticias/']").length, 0);
    assert.ok(!calls.some(({ table }) => table === "matchday_latest_news"));
    assert.equal(calls.filter(({ table }) => table === "matches").length, 1);
  });
});
