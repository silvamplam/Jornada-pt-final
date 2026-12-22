import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { load } from "cheerio";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { PublicMatchStripMatch } from "../components/public/PublicMatchStrip";
import { openingMatchForLabel, openingScore } from "./public-opening-score";
import { getPublicMatchStripPresentation } from "./public-match-strip-presentation";

Object.assign(globalThis, { React });
const require = createRequire(import.meta.url);
require.extensions[".css"] = (module) => { module.exports = {}; };
const Provider = require("../components/public/PublicMatchStripProvider").default;
const Board = require("../components/public/PublicOpeningScore").default;
const Strip = require("../components/public/PublicMatchStrip").default;
const now = new Date("2026-12-14T20:19:00Z");
const match: PublicMatchStripMatch = {
  id: "fixture", matchdayNumber: 14, scheduled_date: "2026-12-14",
  status: "scheduled", kickoff_at: "2026-12-14T20:15:00Z",
  homeTeam: { name: "SL Benfica", public_name: "Benfica", logo_url: "https://example.test/benfica.svg" },
  awayTeam: { name: "SC Braga", short_name: "Braga", logo_url: "https://example.test/braga.svg" }
};
const fixture = { id: match.id, lineups: true };
const live = { ...match, status: "live", home_score: 1, away_score: 0, minute: 4 };

test("Famalicão-Porto reconhece o nome editorial da equipa principal e exige a ordem certa", () => {
  const game = { ...match, homeTeam: { name: "Famalicão" },
    awayTeam: { name: "FC Porto", slug: "fc-porto", short_name: "FCP", public_name: null } };
  assert.deepEqual(openingMatchForLabel("ONZES | Famalicão-Porto", [game]), fixture);
  assert.deepEqual(openingMatchForLabel("DIRETO | Famalicão 0-1 Porto", [game]), { ...fixture, lineups:false });
  assert.equal(openingMatchForLabel("DIRETO | Porto-Famalicão", [game]), null);
  assert.equal(openingMatchForLabel("ONZES | Famalicão-Porto", [{ ...game, awayTeam:{ name: "FC Porto B" } }]), null);
});

test("só a confirmação editorial do par de equipas, na ordem certa e sem ambiguidades, ativa o placard", () => {
  const other = { ...live, id: "other", homeTeam: { name: "Sporting" } };
  assert.deepEqual(openingMatchForLabel("ONZES | Benfica-Braga", [other, match]), fixture);
  assert.deepEqual(openingMatchForLabel("SL Benfica – SC Braga | Onzes oficiais", [match]), fixture);
  assert.deepEqual(openingMatchForLabel("DIRETO | Benfica 1-0 Braga", [other, live]), { ...fixture, lineups: false });
  for (const label of [null, "Benfica-Braga | 1ª Liga Portugal", "Onzes prováveis | Benfica-Braga",
    "ONZES | Braga-Benfica", "REAÇÕES | Benfica 1-0 Braga", "DIRETO | Benfica"]) {
    assert.equal(openingMatchForLabel(label, [other, match]), null);
  }
  assert.equal(openingMatchForLabel("ONZES | Benfica-Braga", [match, { ...match, id: "other" }]), null);
});

test("hora de Lisboa e 0-0 só na fotografia até à confirmação do apito, incluindo atraso", () => {
  assert.deepEqual(openingScore(fixture, match, now), { phase: "scheduled", time: "20:15", home: 0, away: 0 });
  assert.equal(getPublicMatchStripPresentation(match, now).center.kind, "placeholder");
  assert.equal(openingScore(fixture, { ...match, kickoff_at: null }, now), null);
  assert.equal(openingScore({ ...fixture, lineups: false }, match, now), null);
  assert.equal(openingScore(fixture, { ...match, kickoff_at: "2026-08-03T19:15:00Z" }, now)?.time, "20:15");
});

test("o mesmo artigo transita para o minuto da barra, incluindo descontos, VAR e recomeço", () => {
  const running = { ...live, live_started_at: "2026-12-14T20:15Z", live_base_minute: 45, is_clock_running: true };
  for (const m of [live, running, { ...live, home_score: 0, minute: 3 }, { ...live, minute: 46 }]) {
    const strip = getPublicMatchStripPresentation(m, now);
    assert.ok(strip.status.kind === "live");
    assert.deepEqual(openingScore(fixture, m, now),
      { phase: "live", home: m.home_score, away: m.away_score, time: String(strip.status.minute) + "′" });
  }
  assert.equal(openingScore(fixture, running, now)?.time, "49′");
  assert.equal(openingScore(fixture, { ...live, minute: null, live_base_minute: 46 }, now)?.time, "");
});

test("o intervalo confirmado mantém o marcador sem prolongar o relógio dos descontos", () => {
  const paused = { ...live, status: "halftime", minute: 48, is_clock_running: true, home_score: 0 };
  for (const lineups of [false, true]) {
    assert.deepEqual(openingScore({ ...fixture, lineups }, paused, now),
      { phase: "halftime", time: "", home: 0, away: 0 });
  }
  assert.equal(openingScore(fixture, { ...paused, away_score: null }, now), null);
  assert.equal(openingScore(fixture, { ...paused, home_score: -1 }, now), null);
  assert.equal(openingScore(fixture, { ...live, minute: 46 }, now)?.time, "46′");
});

test("oculta no fim e sem dados seguros", () => {
  for (const status of ["finished", "postponed", "cancelled", "interrupted", "unknown"]) {
    assert.equal(openingScore(fixture, { ...live, status }, now), null);
  }
  assert.equal(openingScore(fixture, { ...live, away_score: null }, now), null);
  assert.equal(openingScore(fixture, { ...live, id: "different" }, now), null);
});

test("a barra e a foto partilham a revisão e os emblemas sem alterar os dados originais", () => {
  const render = (game: PublicMatchStripMatch) => load(renderToStaticMarkup(
    <Provider matches={[game]}>
      <Strip variant="clean" />
      <div><img src="/photo.jpg" alt="" /><Board fixture={fixture} /></div>
      <figcaption>Legenda</figcaption>
    </Provider>
  ));
  const scheduled = render(match);
  const selector = '[data-match-score="fixture"]';
  assert.equal(scheduled("img + " + selector).length, 1);
  assert.equal(scheduled(selector + " img").length, 2);
  assert.match(scheduled(selector).text(), /Início20:15/);
  assert.equal(scheduled("[data-public-match-team-score]").length, 0);
  assert.equal(scheduled("figcaption " + selector).length, 0);
  const active = render(live);
  assert.match(active(selector).text(), /Direto4′/);
  assert.equal(active("[data-public-match-team-score]").text(), "10");
  const paused = render({ ...live, status: "halftime", minute: 45, home_score: 0, away_score: 1 });
  assert.equal(paused("img + " + selector).length, 1);
  assert.equal(paused(selector + " img").length, 2);
  assert.equal(paused(selector).attr("data-live"), "false");
  assert.match(paused(selector).text(), /^Intervalo/);
  assert.doesNotMatch(paused(selector).text(), /Direto|Início|′/);
  assert.equal(paused(selector).attr("aria-label"), "Intervalo Benfica 0 SC Braga 1");
  assert.equal(paused("[data-public-match-team-score]").text(), "01");
  assert.equal(render({ ...live, status: "finished" })(selector).length, 0);
});

test("a barra e a fotografia usam o instante da página até o navegador acertar o relógio", () => {
  const game = {...live,live_base_minute:1,live_started_at:match.kickoff_at,is_clock_running:true};
  for (const minute of [32,36]) {
    const instant = Date.parse(game.live_started_at!) + (minute-1)*60_000;
    const html = load(renderToStaticMarkup(
      <Provider initialNowMs={instant} matches={[game]}>
        <Strip variant="clean" /><Board fixture={fixture} />
      </Provider>
    ));
    assert.equal(html('[aria-label^="Minuto '+minute+'."]').length,1);
    assert.equal(html("[data-match-score]").attr("aria-label"),"Em direto "+minute+"′ Benfica 1 SC Braga 0");
    const strip = load(renderToStaticMarkup(<Strip variant="clean" initialNowMs={instant} matches={[game]} />));
    assert.equal(strip('[aria-label^="Minuto '+minute+'."]').length,1);
  }
});

test("três chamadas mostram em simultâneo o minuto ou o intervalo do respetivo jogo", () => {
  const games = [
    { ...live, id: "a", minute: 39 },
    { ...live, id: "b", status: "halftime", minute: 47, home_score: 0, away_score: 1 },
    { ...live, id: "c", minute: 70, home_score: 2, away_score: 2 }
  ];
  const html = load(renderToStaticMarkup(
    <Provider matches={games}>
      {games.map(({ id }) => <Board key={id} fixture={{ id, lineups: false }} />)}
    </Provider>
  ));
  const labels = html("[data-match-score]").map((_, el) => html(el).attr("aria-label")).get();
  assert.deepEqual(labels, [
    "Em direto 39′ Benfica 1 SC Braga 0",
    "Intervalo Benfica 0 SC Braga 1",
    "Em direto 70′ Benfica 2 SC Braga 2"
  ]);
});
