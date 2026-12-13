import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import { PublicEditorialLayout } from "../components/public/PublicEditorialLayout";

(globalThis as typeof globalThis & { React: typeof React }).React = React;

function opening(scope: "matchday" | "home", showSideBlock = true, showLatestNews = true) {
  return load(renderToStaticMarkup(
    <PublicEditorialLayout
      scope={scope}
      showLatestNews={showLatestNews}
      showSideBlock={showSideBlock}
      headline={{ fallbackTitle: "Manchete", fallbackSubtitle: "Entrada" }}
      sideBlock={{ isPublished: true, title: "Lateral", author: "Redação", text: "Pós-título" }}
      latestNewsTitle="Últimas"
      belowHeadline={{
        highlightHeading: "", highlights: [{ id: "1", title: "Um", linkUrl: "/um" }],
        showRoundupVideo: false, roundupItems: [], complementary: { isPublished: false },
      }}
      latestNews={[
        { id: "1", title: "Um", linkUrl: "/um", timeLabel: "23:12 · REAÇÕES | Clube A 0-4 Clube B", subtitle: "Entrada na lista", imageUrl: "/um.jpg" },
        { id: "2", title: "Dois", linkUrl: "/dois", timeLabel: "22:47" },
        { id: "3", title: "Três", timeLabel: "Atualização" },
      ]}
    />,
  ));
}

test("a abertura com Últimas conserva o fluxo, a hora e o antetítulo completo, sem entradas nem miniaturas", () => {
  const $ = opening("matchday");
  assert.equal($(".public-news-meta time").first().attr("datetime"), "23:12");
  assert.equal($(".public-news-meta span").text(), "Clube A 0-4 Clube B");
  assert.match($(".public-news-meta").first().text(), /23:12 · REAÇÕES/);
  assert.equal($(".public-news-meta time").length, 2);
  assert.equal($(".public-news-meta").last().text(), "Atualização");
  assert.equal($(".public-news-subtitle, .public-news-thumb").length, 0);
  assert.deepEqual($(".public-news-title").map((_, el) => $(el).text()).get(), ["Um", "Dois", "Três"]);
  assert.deepEqual($(".public-news-title[href]").map((_, el) => $(el).attr("href")).get(), ["/um", "/dois"]);
  assert.equal($(".public-side-editorial-copy small").text(), "Redação");
  assert.equal($(".public-side-editorial-copy p").text(), "Pós-título");
});

test("os outros enquadramentos preservam os campos e a visibilidade anteriores", () => {
  for (const $ of [opening("home"), opening("matchday", false)]) {
    assert.equal($(".public-news-meta").length, 0);
    assert.equal($(".public-news-subtitle").text(), "Entrada na lista");
    assert.equal($(".public-news-thumb").length, 1);
  }
  assert.equal(opening("matchday", true, false)(".public-matchday-news").length, 0);
});
