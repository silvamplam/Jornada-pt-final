import assert from "node:assert/strict";
import test from "node:test";
import { parseTvDay } from "./coverage-tv-source";

const day = "2027-01-03";
const match = { league: "premier-league", home: "Chelsea", away: "Newcastle", time: "14:00", channels: ["DAZN 1"] };
const dia = `<link rel="canonical" href="https://diadejogo.pt/onde-da-a-bola">
  <input id="cal-data" type="date" value="${day}">
  <section class="ob-grupo"><h2 class="ob-comp-titulo"><a>Premier League</a><small>Jornada 19</small></h2>
  <ul><li class="ondebola-linha"><span class="ob-hora">14:00</span><span class="ob-jogo">
  <a class="ob-equipa"><strong>Chelsea</strong></a><a class="ob-equipa"><strong>Newcastle</strong></a></span>
  <span data-exato="true" title="DAZN 1"><img></span></li></ul></section>`;
const quem = `<link rel="canonical" href="https://quemjoga.pt/jogos/${day}">
  <section id="agenda"><a class="jogo" href="/jogo/chelsea-newcastle-${day}"
  aria-label="14:00, Chelsea contra Newcastle, Premier League, DAZN 1">
  <span class="jogo__canal"><span>DAZN 1</span></span><span class="jogo__equipa--casa">Chelsea</span>
  <time datetime="${day}T14:00:00+00:00">14:00</time><span class="jogo__equipa--fora">Newcastle</span>
  </a></section>`;

test("aceita o mesmo canal anunciado nas duas agendas para a data pedida", () => {
  for (const html of [dia, quem]) {
    assert.deepEqual(parseTvDay(html, day), [match]);
    assert.deepEqual(parseTvDay(html, "2027-01-02"), []);
    assert.deepEqual(parseTvDay(html.replace(/DAZN 1/g, "DAZN"), day), []);
    assert.deepEqual(parseTvDay(html.replace("Premier League", "Taça de Portugal"), day), []);
    assert.deepEqual(parseTvDay(html.replaceAll(day, "2027-02-29"), "2027-02-29"), []);
  }
});

test("Dia de Jogo exclui direitos sem confirmação, horas inválidas e prévias de outros dias", () => {
  assert.deepEqual(parseTvDay(dia.replace('data-exato="true"', 'data-exato="false"'), day), []);
  assert.deepEqual(parseTvDay(dia.replace("14:00", "24:01"), day), []);
  assert.deepEqual(parseTvDay(dia.replace(/h2/g, "h4"), day), []);
  assert.equal(parseTvDay(dia.replace("Premier League", "Liga Portugal 2"), day)[0].league, "liga-portugal-2");
});

test("QuemJoga verifica data, canal visível e hora de Lisboa também durante o horário de verão", () => {
  assert.deepEqual(parseTvDay(quem.replace("DAZN 1", "DAZN 2"), day), []);
  assert.deepEqual(parseTvDay(quem.replace("T14:00", "T13:00"), day), []);
  assert.deepEqual(parseTvDay(quem.replace(day + "T", "2027-01-04T"), day), []);
  const summer = quem.replaceAll(day, "2027-07-04").replace("+00:00", "+01:00");
  assert.deepEqual(parseTvDay(summer, "2027-07-04"), [match]);
});
