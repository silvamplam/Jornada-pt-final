import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Provider from "../components/public/PublicMatchStripProvider";
import { LiveHeadline } from "../components/public/PublicLiveCopy";
import { chronicleHeadlineColor, resultHeadlineColor } from "./public-opening-score";

Object.assign(globalThis, { React });
const derby = {
  id: "luz", matchdayNumber: 16, scheduled_date: "2026-12-29",
  homeTeam: { public_name: "Benfica" }, awayTeam: { public_name: "Sporting" },
  status: "live", home_score: 0, away_score: 1
};
const other = { ...derby, id: "dragao", awayTeam: { name: "FC Porto" }, status: "finished" };
const neutral = "#10151B";

test("o título segue a vantagem mesmo sem nova redação, incluindo empate, VAR e intervalo", () => {
  for (const align of [true, false]) {
    const color = (home: number, away: number, status = "live", label = "DIRETO | Benfica-Sporting") =>
      renderToStaticMarkup(<Provider matches={[other, { ...derby, home_score: home, away_score: away, status }]}>
        <LiveHeadline label={label} color="#abcdef" title="Na Luz" tag="h2" align={align} />
      </Provider>).match(/color:(#[a-f0-9]{6})/i)?.[1];
    assert.equal(color(0, 0, "scheduled", "ONZES | Benfica-Sporting"), "#abcdef");
    assert.equal(color(0, 1), "#146B3A");
    assert.equal(color(1, 1), neutral);
    assert.equal(color(2, 1, "halftime"), "#B4232C");
    assert.equal(color(2, 2), neutral);
    assert.equal(color(2, 1), "#B4232C");
    assert.equal(color(3, 1, "finished"), "#B4232C");
    assert.equal(color(3, 1, "finished", "REAÇÕES | Benfica-Sporting"), "#abcdef");
  }
});

test("a crónica herda o resultado apenas pelo destino publicado e inequívoco", () => {
  const end = { ...derby, status: "finished", home_score: 3 };
  const links = { luz: "/noticias/antes", dragao: "/noticias/porto" };
  assert.equal(chronicleHeadlineColor(links.luz, [other, end], links), "#B4232C");
  assert.equal(chronicleHeadlineColor(links.dragao, [other, end], links), "#1E4F91");
  assert.equal(chronicleHeadlineColor(links.luz, [derby], links), null);
  assert.equal(chronicleHeadlineColor("/noticias/benfica", [end], links), null);
  assert.equal(chronicleHeadlineColor(links.luz, [end, other], { ...links, dragao: links.luz }), null);
  assert.equal(chronicleHeadlineColor(links.luz, [{ ...end, home_score: 1 }], links), neutral);
});

test("sem resultado mantém a classificação, sem clube na paleta regressa à cor neutra", () => {
  assert.equal(resultHeadlineColor({ ...derby, home_score: null }), null);
  assert.equal(resultHeadlineColor({ ...derby, status: "postponed" }), null);
  assert.equal(resultHeadlineColor({ ...derby, awayTeam: { name: "Sporting de Braga" } }), neutral);
  assert.equal(resultHeadlineColor({ ...derby, awayTeam: { name: "FC Porto B", code: "FCP" } }), neutral);
});
