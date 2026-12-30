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
    { ...game, id: "pausa-aos-45", status: "halftime", minute: 45, live_base_minute: 1, is_clock_running: false },
    { ...game, id: "fim", status: "finished" }
  ];
  const $ = load(renderToStaticMarkup(<PublicMatchStrip matches={games} />));
  const cards = $("[data-public-match-card]");
  const labels = cards.find("[data-public-match-schedule]");
  assert.deepEqual(labels.map((_, el) => $(el).text()).get(),
    ["22'1.ª PARTE", "2.ª PARTE", "EM DIRETO", "INTERVALO", "INTERVALO", "FINAL"]);
  assert.equal(labels.eq(0).children().attr("aria-label"), "Minuto 22. 1.ª parte");
  assert.equal(labels.eq(1).children().attr("aria-label"), "2.ª parte");
  assert.equal(labels.eq(2).children().attr("aria-label"), "Em direto");
  assert.equal(labels.eq(4).children().attr("aria-label"), "Intervalo");
  assert.equal(cards.filter(".public-matchday-mini-card-live").length, 3);
  assert.equal(cards.find("[data-public-match-team-score]").length, 12);
});

test("as conferências mantêm-se nos onzes, direto, intervalo e compensação de cada jogo até ao estado final", () => {
  const match: PublicMatchStripMatch = {
    id: "casa-fora", scheduled_date: null, matchdayNumber: 16,
    homeTeam: { name: "Santa Clara" }, awayTeam: { name: "Estrela da Amadora" },
    match_press_links: [{ slug: "casa", home: "Petit" }, { slug: "fora", away: "Pepa" }],
    broadcastChannel: { name: "Sport TV 1" },
  };
  const phases = ["scheduled","live","halftime","live","finished","postponed","cancelled"];
  const games = phases.map((status,i) => ({...match, id: String(i), status,
    minute: [null,12,45,98,98,null,null][i],
  }));
  const $ = load(renderToStaticMarkup(<PublicMatchStrip matches={games} />));
  const cards = $("[data-public-match-card]");
  assert.equal(cards.length,7);
  for (let i=0;i<4;i++) {
    assert.equal(cards.eq(i).find('[data-public-conference="choice"]').length,1);
    assert.deepEqual(cards.eq(i).find("dialog a").map((_,a)=>$(a).attr("href")).get(),["/noticias/casa","/noticias/fora"]);
    assert.equal(cards.eq(i).find("[data-public-match-broadcast]").length,1);
  }
  for (let i=4;i<7;i++) assert.equal(cards.eq(i).find("[data-public-conference],dialog").length,0);
});

test("numa página aberta o apito final substitui o microfone por Resumo e Crónica sem afetar jogos simultâneos", async () => {
  const { mergeVisibleMatches } = await import("../components/public/PublicMatchStripProvider");
  const game: PublicMatchStripMatch = {
    id:"10000000-0000-4000-8000-000000000001",scheduled_date:null,matchdayNumber:16,
    homeTeam:{name:"Casa"},awayTeam:{name:"Fora"},status:"scheduled",live_revision:1,
    match_press_links:[{slug:"antevisao",home:"Treinador"}],
  };
  const other = { ...game,id:"10000000-0000-4000-8000-000000000002",status:"halftime" };
  const update = { id:game.id,live_revision:2,status:"live",minute:96,home_score:1,away_score:0,
    live_started_at:null,live_base_minute:46,is_clock_running:false };
  const live = mergeVisibleMatches([game,other],[update]);
  const final = mergeVisibleMatches(live,[{...update,status:"finished",live_revision:3}]);
  const read = (matches:PublicMatchStripMatch[]) => load(renderToStaticMarkup(
    <PublicMatchStrip matches={matches} chronicleLinks={{[game.id]:"/noticias/cronica"}} />
  ));
  const during = read(live);
  assert.equal(during('a[data-public-conference="single"]').length,2);
  assert.equal(during('a[href="/noticias/cronica"]').length,0);
  const end = read([{...final[0],summary:{title:"Resumo",embedUrl:"https://example.test/clip"}}, final[1]]);
  const cards = end("[data-public-match-card]");
  assert.equal(cards.eq(0).find("[data-public-conference]").length,0);
  assert.equal(cards.eq(0).find("button").text(),"Resumo");
  assert.equal(cards.eq(0).find("a").text(),"Crónica");
  assert.equal(cards.eq(1).find("[data-public-conference]").attr("href"),"/noticias/antevisao");
});

test("o cancelamento não anuncia uma transmissão nem liga a notícias ultrapassadas", () => {
  const match = {
    id: "adiado", status: "cancelled", matchdayNumber: 16,
    scheduled_date: "2026-12-30", kickoff_at: "2026-12-30T20:15:00Z",
    homeTeam: { name: "Estoril" }, awayTeam: { name: "Alverca" },
    broadcastChannel: { name: "Sport TV 1" },
    match_press_links: [{ slug: "casa", home: "Treinador" }],
  };
  const $ = load(renderToStaticMarkup(<PublicMatchStrip matches={[match]}
    coverageLinks={{ adiado: "/noticias/direto" }} chronicleLinks={{ adiado: "/noticias/antiga" }} />));
  assert.equal($("[data-public-match-schedule]").text(), "CANCELADO");
  assert.equal($("[data-public-match-card]").find("time, a, button, [data-public-match-meta]").length, 0);
});

test("o acesso ao direto é independente da conferência e dá lugar à crónica no final", () => {
  const matches = ["live", "halftime", "finished", "live"].map((status,i)=>({
    id: "j"+i, status, matchdayNumber: 16, scheduled_date: null,
    homeTeam: {name: "Estoril"}, awayTeam: {name: "Alverca"},
    match_press_links: [{slug: "antevisao",home: "Treinador"}],
  }));
  const $ = load(renderToStaticMarkup(<PublicMatchStrip currentMatchday matches={matches}
    coverageLinks={{j0:"/noticias/j0", j1:"/noticias/j1", j2:"/noticias/j2"}}
    chronicleLinks={{j2:"/noticias/cronica"}} />));
  const cards = $("[data-public-match-card]");
  assert.deepEqual(cards.find("[data-coverage-link]").map((_,a)=>$(a).attr("href")).get(), ["/noticias/j0","/noticias/j1"]);
  assert.equal(cards.eq(0).find("[data-public-conference]").text(),"Pré-jogo");
  assert.equal(cards.eq(2).find("a").attr("href"),"/noticias/cronica");
  assert.equal(cards.eq(3).find("[data-coverage-link]").length,0);
});

test("a abertura liga o par exato e não escolhe entre diretos concorrentes", async () => {
  const { openingCoverageLinks } = await import("./public-opening-score");
  const matches=[{id:"j",homeTeam:{name:"Estoril"},awayTeam:{name:"Alverca"}}];
  const direct={item:{label:"Direto | Estoril-Alverca",linkUrl:"/noticias/cobertura"}};
  const others=["ONZES | Estoril-Alverca","Reações | Estoril-Alverca","Direto | Alverca-Estoril"]
    .map(label=>({item:{label,linkUrl:"/noticias/outra"}}));
  assert.deepEqual(openingCoverageLinks([direct,...others],matches),{j:"/noticias/cobertura"});
  assert.deepEqual(openingCoverageLinks([direct,{item:{...direct.item,linkUrl:"/noticias/segunda"}}],matches),{});
  assert.deepEqual(openingCoverageLinks(others,matches),{});
});
