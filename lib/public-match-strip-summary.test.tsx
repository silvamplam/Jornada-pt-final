import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { load } from "cheerio";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { PublicMatchStripMatch } from "../components/public/PublicMatchStrip";

Object.assign(globalThis, { React });
const require = createRequire(import.meta.url);
require.extensions[".css"] = (module) => { module.exports = {}; };
const { default: PublicMatchStrip } = require("../components/public/PublicMatchStrip") as typeof import("../components/public/PublicMatchStrip");

test("só o jogo com resumo tem um botão que abre o diálogo e o leitor não carrega ao renderizar a barra", () => {
  const match: PublicMatchStripMatch = {
    id: "braga-arouca",
    scheduled_date: "2026-12-05",
    matchdayNumber: 13,
    status: "finished",
    home_score: 3,
    away_score: 2,
    homeTeam: { name: "Braga" },
    awayTeam: { name: "Arouca" },
    summary: { title: "Braga 3–2 Arouca", embedUrl: "https://www.youtube.com/embed/12345678901" },
  };
  const otherMatch = { ...match, id: "outro-jogo", summary: null };
  const $ = load(renderToStaticMarkup(<PublicMatchStrip matches={[match, otherMatch]} />));
  const cards = $("[data-public-match-card]");
  assert.equal(cards.length, 2);
  const button = cards.eq(0).find('button[type="button"][aria-haspopup="dialog"]');
  assert.equal(button.text(), "Resumo");
  assert.equal(button.attr("aria-label"), "Ver resumo de Braga – Arouca");
  assert.equal(cards.eq(1).find("button, a").length, 0);
  assert.equal(cards.eq(0).find("a").length, 0);
  assert.equal($("dialog, iframe").length, 0);
  assert.deepEqual(cards.eq(0).find("[data-public-match-team-score]").map((_, score) => $(score).text()).get(), ["3", "2"]);
});

test("Crónica abre o artigo do jogo e pode coexistir com o resumo ou aparecer sozinha", () => {
  const match: PublicMatchStripMatch = {
    id: "casa-fora",
    scheduled_date: null,
    matchdayNumber: 1,
    homeTeam: { name: "Casa" },
    awayTeam: { name: "Fora" },
  };
  const summary = { title: "Resumo", embedUrl: "https://www.youtube.com/embed/12345678901" };
  const matches = [{ ...match, summary }, { ...match, id: "sem-video" }, { ...match, id: "por-disputar" }];
  const chronicleLinks = { "casa-fora": "/noticias/primeiro", "sem-video": "/noticias/segundo" };
  const $ = load(renderToStaticMarkup(<PublicMatchStrip matches={matches} chronicleLinks={chronicleLinks} />));
  const cards = $("[data-public-match-card]");
  assert.equal(cards.eq(0).find("button").text(), "Resumo");
  assert.equal(cards.eq(0).find("a").attr("href"), "/noticias/primeiro");
  assert.equal(cards.eq(0).find("a").attr("aria-label"), "Ler crónica de Casa – Fora");
  assert.equal(cards.eq(1).find("a").attr("href"), "/noticias/segundo");
  assert.equal(cards.eq(1).find("a").text(), "Crónica");
  assert.equal(cards.eq(1).find("button").length, 0);
  assert.equal(cards.eq(2).find("a, button").length, 0);
});

test("cada jogo tem a sua fase, sem confundir uma base parada com o minuto atual", () => {
  const game: PublicMatchStripMatch = {
    id: "primeiro", status: "live", matchdayNumber: 14, scheduled_date: null,
    home_score: 1, away_score: 1, homeTeam: { name: "Casa" }, awayTeam: { name: "Fora" }
  };
  const games = [
    { ...game, minute: 22 },
    { ...game, id: "segundo", live_base_minute: 63, is_clock_running: false },
    { ...game, id: "sem-fase" },
    { ...game, id: "pausa", status: "halftime", live_base_minute: 1 },
    { ...game, id: "fim", status: "finished" }
  ];
  const $ = load(renderToStaticMarkup(<PublicMatchStrip matches={games} />));
  const cards = $("[data-public-match-card]");
  const labels = cards.find("[data-public-match-schedule]");
  assert.deepEqual(labels.map((_, el) => $(el).text()).get(),
    ["22'1.ª PARTE", "2.ª PARTE", "EM DIRETO", "INTERVALO", "FINAL"]);
  assert.equal(labels.eq(0).children().attr("aria-label"), "Minuto 22. 1.ª parte");
  assert.equal(labels.eq(1).children().attr("aria-label"), "2.ª parte");
  assert.equal(labels.eq(2).children().attr("aria-label"), "Em direto");
  assert.equal(cards.filter(".public-matchday-mini-card-live").length, 3);
  assert.equal(cards.find("[data-public-match-team-score]").length, 10);
});
