import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import { PublicEditorialLayout, PublicHighlightsBlock } from "../components/public/PublicEditorialLayout";

Object.assign(globalThis, { React });

const highlights = Array.from({ length: 3 }, (_, index) => ({
  id: `highlight-${index}`,
  title: `Título completo ${index}`,
  label: `Antetítulo ${index}`,
  subtitle: `Pós-título ${index}`,
  imageUrl: `/image-${index}.jpg`,
  linkUrl: `/noticias/${index}`,
}));

function render(scope: "home" | "matchday", count = 3) {
  return load(renderToStaticMarkup(<PublicEditorialLayout
    scope={scope}
    headline={{ title: "Manchete", author: "Autor principal", subtitle: "Pós-título principal", imageUrl: "/headline.jpg", fallbackTitle: "", fallbackSubtitle: "" }}
    sideBlock={{ isPublished: true, label: "Antetítulo lateral", title: "Título lateral", author: "Autor lateral", text: "Pós-título lateral", imageUrl: "/side.jpg" }}
    belowHeadline={{ highlightHeading: "", highlights: highlights.slice(0, count), roundupItems: [], showRoundupVideo: false, complementary: { isPublished: false } }}
    latestNews={[]}
  />));
}

test("a zona de vídeos não volta a aplicar as cores do Papel à manchete em Fusão", () => {
  for (const fusion of [true, false]) {
    const $ = load(renderToStaticMarkup(<main data-live-edition="">
      <PublicEditorialLayout
        scope="matchday" liveEdition
        headline={{ fusion, title: "Dérbi", titleColor: "#B4232C", author: "Redação", subtitle: "Entrada",
          imageUrl: "/jogo.jpg", linkUrl: "/jogo", fallbackTitle: "", fallbackSubtitle: "" }}
        sideBlock={{ isPublished: true, title: "Lateral" }}
        belowHeadline={{ highlightHeading: "", highlights, roundupItems: [], showRoundupVideo: false, complementary: { isPublished: false } }}
        latestNews={[{ id: "ultima", title: "Última" }]}
      />
      <PublicEditorialLayout
        scope="matchday" ariaLabel="Resumos" ownsSectionBoundary={false}
        showHeadline={false} showSideBlock={false} showLatestNews={false}
        headline={{ fallbackTitle: "", fallbackSubtitle: "" }}
        sideBlock={{ isPublished: false }}
        belowHeadline={{ highlightHeading: "", highlights: [], roundupItems: [], showRoundupVideo: false,
          complementary: { isPublished: true, title: "Vídeo" } }}
        latestNews={[]}
      />
    </main>));
    const sections = $(".public-editorial-layout-panel");
    assert.equal(sections.length, 2);
    assert.doesNotMatch(sections.last().find("style").text(), /--paper-strength|--fusion-wash/);
    const css = sections.first().find("style").text();
    assert.equal($('h2[data-headline-tone="benfica"]').length, 1);
    assert.equal($('[data-headline-format="fusion"]').length, Number(fusion));
    // A club colour changes the headline, never the blue highlights bar.
    const expected = Number(fusion);
    for (const [paint, pseudo] of [["background: rgb(5 35 64 / 85%);", ""], ["opacity: .12;", "::before"]]) {
      const rule = css.split("}").find(block => block.includes(paint));
      assert.ok(rule, paint);
      const selector = rule.split("{")[0].trim();
      assert.ok(selector.endsWith(pseudo || ".public-opening-highlights-title"));
      assert.equal($(selector.replace(/::before$/, "")).length, expected, selector);
    }
    // Test the emitted selectors against the rendered article, independent of style order.
    for (const declaration of ["--paper-strength:", "color: #34485b;", "color: #24394b;"]) {
      const rule = css.split("}").find(block => block.includes(declaration));
      assert.ok(rule, declaration);
      const selector = rule.split("{")[0].trim();
      assert.equal($(selector).length, Number(!fusion), selector);
    }
  }
});

test("a abertura Viva renderiza somente imagem e título nos três inferiores, preservando artigos e ligações", () => {
  const $ = render("matchday");
  const cards = $(".public-below-headline-highlights .public-cover-story");
  assert.equal(cards.length, 3);
  cards.each((index, element) => {
    const card = $(element);
    assert.deepEqual(card.children().map((_, child) => child.tagName).get(), ["div", "strong"]);
    assert.equal(card.find("img").attr("src"), highlights[index].imageUrl);
    assert.equal(card.find("strong").text(), highlights[index].title);
    assert.equal(card.attr("href"), highlights[index].linkUrl);
    assert.equal(card.text(), highlights[index].title);
  });
  assert.equal($(".public-cover-headline-copy").text(), "MancheteAutor principalPós-título principal");
  assert.equal($(".public-side-editorial-copy").text(), "Antetítulo lateralTítulo lateralAutor lateralPós-título lateral");
  assert.equal($(".public-side-editorial-image img").attr("src"), "/side.jpg");
});

test("Home e consumidores partilhados mantêm antetítulos e pós-títulos", () => {
  for (const $ of [render("home"), load(renderToStaticMarkup(<PublicHighlightsBlock highlights={highlights} />))]) {
    assert.equal($("[data-live-opening]").length, 0);
    $(".public-cover-story").each((index, element) => {
      assert.equal($(element).children("span").text(), highlights[index].label);
      assert.equal($(element).children("small").text(), highlights[index].subtitle);
    });
  }
});

test("a apresentação compacta mantém a ocupação editorial sem criar peças ou campos extra", () => {
  for (const count of [0, 1, 2, 3]) {
    const $ = render("matchday", count);
    assert.equal($(".public-cover-story").length, count);
    assert.equal($(".public-below-headline-highlights").length, count ? 1 : 0);
    assert.equal($(".public-cover-story span, .public-cover-story small, .public-cover-story p").length, 0);
  }
});

test("na Viva a três colunas, a manchete em papel e as Últimas mantêm a posição com e sem placar", () => {
  const title = "Jardim vê o Sporting a dez pontos e lembra como foi campeão no Brasil";
  const opening = (score?: React.ReactNode) => load(renderToStaticMarkup(<PublicEditorialLayout
    scope="matchday"
    headline={{
      title, titleTag: "h1", titleColor: "#146b3a", author: "Redação Jornada",
      score, liveLabel: "Direto | Sporting-Estoril",
      subtitle: "Entrada", imageUrl: "/jardim.jpg", linkUrl: "/jardim", fallbackTitle: "", fallbackSubtitle: "",
    }}
    sideBlock={{ isPublished: true, title: "Lateral" }}
    belowHeadline={{ highlightHeading: "", highlights, roundupItems: [], showRoundupVideo: false, complementary: { isPublished: false } }}
    latestNews={[{ id: "ultima", title: "Última" }]}
  />));
  const regular = opening();
  const live = opening(<div data-match-score="j16">Direto 25′</div>);
  assert.equal(live(".public-editorial-main-image > img + [data-match-score]").text(), "Direto 25′");
  for (const $ of [regular, live]) {
    const headline = $('[data-live-opening="true"][data-top-columns="3"] a.public-cover-headline');
    const copy = headline.children(".public-cover-headline-copy");
    assert.equal(headline.attr("href"), "/jardim");
    assert.equal(headline.find(".public-editorial-main-image > img").attr("src"), "/jardim.jpg");
    assert.equal(copy.children("h1").attr("style"), "color:#146b3a");
    assert.deepEqual(copy.children().map((_, el) => $(el).text()).get(), [title, "Redação Jornada", "Entrada"]);
  }
  const desktop = live("style").text().split("@media (min-width: 1051px)").slice(1).join("");
  const rules = desktop.split("}");
  const copyRule = rules.find(block => block.includes("--opening-title-top:"));
  assert.ok(copyRule?.includes("[data-live-edition]"));
  assert.ok(copyRule?.includes(".public-editorial-main-image > img) > .public-cover-headline-copy"));
  assert.ok(copyRule?.includes("padding-inline-start: min(3.6cqw, calc(32px / 1.25))"));
  assert.ok(copyRule?.includes("translate: none"));
  const latestRule = rules.find(block => block.includes(".public-matchday-news:has(> .public-opening-latest-title)"));
  assert.ok(latestRule?.includes("position: relative"));
  assert.ok(latestRule?.includes("top: calc(10px / 1.25)"));
  assert.doesNotMatch(render("home")("style").text(), /--opening-title-top/);
});
