import assert from "node:assert/strict";
import test from "node:test";
import { load } from "cheerio";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PublicEditorialLayout } from "../components/public/PublicEditorialLayout";
import { articleContextFixture, withArticleContextTransport } from "./__fixtures__/public-article-matchday-context/transport";
import { resolvePublicFourNewsLatestLayoutItems } from "./public-four-news-latest-dedup";
import { getPublicMatchdayDiagnostic } from "./public-matchday";

Object.assign(globalThis, { React });

function story(rank: number) {
  return { id: String(rank), title: `Notícia ${rank}`, linkUrl: `/noticias/${rank}` };
}

function openingLinks(latestNews: ReturnType<typeof story>[], start: number) {
  const $ = load(renderToStaticMarkup(
    <PublicEditorialLayout
      scope="matchday"
      headline={{ ...story(start), fallbackTitle: "", fallbackSubtitle: "" }}
      belowHeadline={{
        highlights: [1, 2, 3].map(offset => story(start + offset)),
        highlightHeading: "", showRoundupVideo: false, roundupItems: [], complementary: { isPublished: false },
      }}
      sideBlock={{ ...story(start + 4), isPublished: true }}
      latestNews={latestNews}
    />,
  ));
  return $(".public-news-title").map((_, el) => $(el).attr("href")).get();
}

test("a leitura pública reserva cinco lugares e entrega as 20 primeiras notícias elegíveis", async () => {
  const data = articleContextFixture(false);
  const rows = Array.from({ length: 1000 }, (_, i) => {
    const rank = 1000 - i;
    const { id, title, linkUrl } = story(rank);
    return { id, title, link_url: linkUrl, sort_order: rank, status: "published", matchday_id: "day-4" };
  });
  data.matchday_latest_news = [
    { ...rows[0], sort_order: 0, status: "draft" },
    { ...rows[0], sort_order: 0, matchday_id: "day-3" },
    ...rows,
  ];

  await withArticleContextTransport(data, async calls => {
    const { context } = await getPublicMatchdayDiagnostic({
      competitionSlug: "liga-fixture", seasonLabel: "2026-27", matchdayNumber: 4,
    });
    assert.ok(context);
    const reads = calls.filter(call => call.table === "matchday_latest_news");
    assert.equal(reads.length, 1);
    assert.equal(reads[0].query.get("limit"), "25");
    assert.equal(context.latestNews.length, 25);
    const latest = context.latestNews.map(row => ({ id: row.id, title: row.title!, linkUrl: row.link_url! }));
    const expected = (first: number) => Array.from({ length: 20 }, (_, i) => story(first + i).linkUrl);
    assert.deepEqual(openingLinks(latest, 1), expected(6));
    assert.deepEqual(openingLinks(latest, 100), expected(1));
    const four = resolvePublicFourNewsLatestLayoutItems({ items: latest.slice(0, 4), latestNews: latest });
    assert.deepEqual(four.visibleLatestNews.map(item => item.linkUrl), expected(5));
    assert.equal(data.matchday_latest_news.length, 1002);
  });
});

test("listas longas já em memória também são limitadas e uma lista curta não é preenchida artificialmente", () => {
  const latest = Array.from({ length: 995 }, (_, index) => story(index + 1));
  assert.deepEqual(openingLinks(latest, 18), [...latest.slice(0, 17), ...latest.slice(22, 25)].map(item => item.linkUrl));
  assert.deepEqual(openingLinks(latest.slice(0, 7), 1), ["/noticias/6", "/noticias/7"]);
});
