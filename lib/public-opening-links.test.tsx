import assert from "node:assert/strict";
import test from "node:test";
import { load } from "cheerio";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PublicEditorialLayout } from "../components/public/PublicEditorialLayout";
import PublicLatestNewsBlock, {
  type PublicLatestNewsItem, withLiveGoals,
} from "../components/public/PublicLatestNewsBlock";

Object.assign(globalThis, { React });

test("a peça lateral da viva tem uma só ligação para retrato e título", () => {
  function render(liveEdition: boolean, linkUrl?: string) {
    return load(renderToStaticMarkup(<PublicEditorialLayout
      scope="matchday" liveEdition={liveEdition}
      headline={{ fallbackTitle: "", fallbackSubtitle: "" }}
      belowHeadline={{ highlightHeading: "", highlights: [], roundupItems: [], showRoundupVideo: false, complementary: { isPublished: false } }}
      latestNews={[]}
      sideBlock={{ isPublished: true, title: "Lateral", imageUrl: "/jogo.jpg", author: "Redação", linkUrl }}
    />));
  }
  const $ = render(true, "/noticias/lateral");
  const links = $(".public-side-editorial-block a");
  assert.equal(links.length, 1);
  assert.equal(links.attr("href"), "/noticias/lateral");
  assert.equal(links.attr("aria-label"), "Lateral");
  assert.equal(links.find(".public-side-editorial-copy strong").text(), "Lateral");
  assert.equal(links.find(".public-side-editorial-image > img:only-child").attr("src"), "/jogo.jpg");
  assert.equal(render(true)(".public-side-editorial-block a").length, 0);
  assert.equal(render(false, "/noticias/lateral")(".public-side-editorial-title-link").length, 1);
});

test("o golo ocupa um dos cinco lugares e abre pelo cabeçalho ou pelo título sem carregar o vídeo", () => {
  const kickoff = Date.parse("2026-12-30T20:15:00Z");
  const goal = {
    id: "g1", home: 1, away: 0, side: "home", kickoff, published: kickoff + 600000,
    title: "Golo de Begraoui aos 3′", pair: "Estoril 1-0 Alverca", embedUrl: "/video",
  } as NonNullable<PublicLatestNewsItem["goal"]>;
  const news = Array.from({ length: 5 }, (_, i) => ({
    id: String(i), title: "Notícia " + i, timeLabel: "20:37 · Porto", linkUrl: "/n/" + i,
  }));
  const items = withLiveGoals(news, {
    currentMatches: [{ id: "jogo", status: "live", scheduled_date: "2026-12-30", matchdayNumber: 16,
      kickoff_at: new Date(kickoff).toISOString(), home_score: 1, away_score: 0 }],
    goalClips: { jogo: [goal] }, nowMs: kickoff + 960000, watchPhoto: () => () => {},
  });
  const $ = load(renderToStaticMarkup(<PublicLatestNewsBlock curatedOpening fitLiveOpening items={items} />));
  const rows = $(".public-news-item");
  assert.equal(rows.length, 5);
  const trigger = rows.first().find("button");
  assert.equal(trigger.length, 1);
  assert.equal(trigger.attr("aria-haspopup"), "dialog");
  assert.equal(trigger.find(".public-news-label").text(), "Vídeo Estoril 1-0 Alverca");
  assert.equal(trigger.find(".public-news-title").text(), goal.title);
  assert.match(trigger.attr("aria-label") ?? "", /20:25/);
  assert.equal(rows.first().find("time").length, 0);
  assert.equal(rows.eq(1).find("time").text(), "20:37");
  assert.equal(rows.last().find("a").attr("href"), "/n/3");
  assert.equal($("iframe").length, 0);
});
