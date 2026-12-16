import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import {
  createPublicFlexibleZone,
  PublicFlexibleZoneContent,
  type PublicFlexibleZoneItem,
} from "../components/public/PublicFlexibleZoneRenderers";
import { normalizeMatchdayEditorialProfileThematicZoneLayouts } from "./editorial-matchday-profile-workspace";

Object.assign(globalThis, { React });

function item(position: number): PublicFlexibleZoneItem {
  return {
    id: `item-${position}`, sourceId: `source-${position}`, sortOrder: position,
    title: `Título completo da notícia ${position}`, subtitle: `Subtítulo ${position}`,
    label: "JORNADA", imageUrl: `/editorial-${position}.jpg`,
    linkUrl: `/noticias/${position}`, publishedAt: null,
  };
}

function render(items = Array.from({ length: 6 }, (_, index) => item(index + 1)), family = "six_news_1_2_3" as "six_news_1_2_3" | "six_news") {
  return load(renderToStaticMarkup(<PublicFlexibleZoneContent matchdayNumber={7}
    zone={createPublicFlexibleZone({ key: "teste", publicTitle: "Atualidade", visualFamily: family, items })} />));
}

test("1 + 2 + 3 mantém as seis notícias e reserva o pós-título ao destaque", () => {
  const $ = render();
  assert.deepEqual($("[data-editorial-tier]").map((_, row) => $(row).find("article").length).get(), [1, 2, 3]);
  assert.equal($("article img").length, 6);
  for (let position = 1; position <= 6; position += 1) {
    const card = $(`article[data-public-slot-position="${position}"]`);
    assert.equal(card.find("img").attr("src"), `/editorial-${position}.jpg`);
    assert.equal(card.find(".public-six-news-tiered-label").text(), item(position).label);
    assert.equal(card.find("h3").text(), item(position).title);
    assert.equal(card.find("h3 a").attr("href"), `/noticias/${position}`);
    assert.equal(card.find("p").length, position === 1 ? 1 : 0);
  }
  assert.equal($("[data-editorial-tier=lead] p").text(), item(1).subtitle);
});

test("um destaque sem pós-título não deixa um parágrafo vazio nem exibe o das peças seguintes", () => {
  const $ = render([{ ...item(1), subtitle: "   " }, item(2), item(4)]);
  assert.equal($("article").length, 3);
  assert.equal($("article p").length, 0);
});

test("imagem editorial ausente usa o fallback Jornada sem perder nenhuma das seis imagens", () => {
  const items = Array.from({ length: 6 }, (_, index) => ({ ...item(index + 1), imageUrl: index % 2 ? "   " : "" }));
  const $ = render(items);
  assert.equal($("article img[data-editorial-image-fallback=true]").length, 6);
  assert.equal($("article img[src='/assets/jornada-logo-original.png']").length, 6);
});

test("lugares vagos não promovem artigos nem mudam o seu nível editorial", () => {
  const $ = render([item(3), item(6)]);
  assert.equal($("[data-editorial-tier=lead]").length, 0);
  assert.equal($("[data-editorial-tier=middle] article").attr("data-public-slot-position"), "3");
  assert.equal($("[data-editorial-tier=final] article").attr("data-public-slot-position"), "6");
  assert.equal($("article p").length, 0);
  assert.equal($(".public-six-news-tiered-vacancy").length, 3);
});

test("six_news continua a usar o renderer anterior", () => {
  const $ = render(undefined, "six_news");
  assert.equal($(".public-six-news-tiered").length, 0);
  assert.equal($("[data-public-visual-family=six_news]").length, 1);
});

test("normalização Viva aceita a nova família sem alterar a configuração das restantes zonas", () => {
  const defaults = normalizeMatchdayEditorialProfileThematicZoneLayouts(null);
  const edited = { ...defaults, benfica: "six_news_1_2_3" };
  assert.deepEqual(normalizeMatchdayEditorialProfileThematicZoneLayouts(edited), edited);
});
