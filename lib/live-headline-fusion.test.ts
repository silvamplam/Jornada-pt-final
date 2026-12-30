import { strict as assert } from "node:assert";
import test from "node:test";
import { headlineTitleColorForClassification as classification } from "./editorial-classifications";
import { headlineFormat, headlineTone, isHeadlineFormat, type HeadlineChoice } from "./live-headline-fusion";
import { chronicleHeadlineColor, resultHeadlineColor } from "./public-opening-score";

test("a Mesa só aceita Papel e Fusão e a escolha fica na própria peça da viva", () => {
  for (const value of ["paper", "fusion"]) assert.ok(isHeadlineFormat(value));
  for (const value of ["black", "benfica", "sporting", "porto", null, {}, ["paper"]]) {
    assert.equal(isHeadlineFormat(value), false);
  }
  const saved: HeadlineChoice[] = [
    { article_id: "a", format: "fusion" }, { article_id: "b", format: "paper" },
    { article_id: "c", format: "fusion" },
  ];
  assert.equal(headlineFormat(undefined, "a", true), "paper");
  assert.equal(headlineFormat(saved, "a", false), "paper");
  assert.equal(headlineFormat(saved, undefined, true), "paper");
  for (const [id, format] of [["a", "fusion"], ["d", "paper"], ["c", "fusion"], ["b", "paper"], ["a", "fusion"]]) {
    assert.equal(headlineFormat(saved, id, true), format);
  }
});

test("a Fusão usa o mesmo sinal editorial do título no Papel", () => {
  assert.equal(headlineTone(classification("benfica")), "benfica");
  assert.equal(headlineTone(classification("sporting")), "sporting");
  assert.equal(headlineTone(classification("fc_porto")), "porto");
  for (const key of ["other_liga_clubs", "outside_liga_other", null] as const) {
    assert.equal(headlineTone(classification(key)), "black");
  }
  assert.equal(headlineTone("#abcdef"), "black");
  assert.equal(headlineTone(null), "black");
});

test("golo, anulação, empate e crónica usam a cor da mesma revisão do marcador", () => {
  const match = {
    id: "derbi", homeTeam: { public_name: "Benfica" }, awayTeam: { public_name: "Sporting" },
    home_score: 3, away_score: 1, status: "finished",
  };
  const labels = [[0, 1], [1, 1], [2, 1], [1, 1], [3, 1]].map(([home_score, away_score]) =>
    headlineTone(resultHeadlineColor({ ...match, status: "live", home_score, away_score })));
  assert.deepEqual(labels, ["sporting", "black", "benfica", "black", "benfica"]);
  const link = "/noticias/cronica";
  assert.equal(headlineTone(chronicleHeadlineColor(link, [match], { derbi: link })), "benfica");
});
