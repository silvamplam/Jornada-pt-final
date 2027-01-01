import assert from "node:assert/strict";
import test from "node:test";
import { buildAccumulatedClassification, totalClassificationStats } from "./classification";

const participants = ["olympique-de-marseille", "lens", "a", "b"].map(slug => ({
  team_id: slug, team: { slug, name: slug }
}));
const matchdays = Array.from({ length: 16 }, (_, i) => ({
  id: String(i + 1), number: i + 1, season_id: "season"
}));
const matches = matchdays.slice(0, 14).flatMap(({ id, number }) =>
  ["olympique-de-marseille", "lens"].map((team, index) => {
    const opponent = index ? "b" : "a";
    const home = number % 2 === 1;
    const scored = number <= 9 ? (index ? 1 : 2) : 0;
    const conceded = number <= 9 ? 0 : 1;
    return {
      season_id: "season", matchday_id: id, status: "finished", kickoff_at: null,
      home_team_id: home ? team : opponent, away_team_id: home ? opponent : team,
      home_score: home ? scored : conceded, away_score: home ? conceded : scored
    };
  })
);

function table(round: number, competitionSlug = "ligue-1", seasonLabel = "2026/27") {
  return buildAccumulatedClassification({
    competitionSlug, seasonLabel, participants, matches, matchdays, selectedMatchday: matchdays[round - 1]
  });
}

test("Ligue 1 • decisão da DNCG após a J14 altera apenas os pontos da geral e a posição", () => {
  const before = table(14)[0];
  assert.equal(before.teamId, "olympique-de-marseille");
  assert.equal(before.points, 27);
  assert.equal(before.pointsDecision, undefined);
  const [leader, after] = table(15);
  assert.equal(leader.teamId, "lens");
  assert.equal(leader.points, 27);
  assert.equal(leader.pointsDecision, undefined);
  assert.equal(after.teamId, before.teamId);
  assert.match(after.pointsDecision?.note ?? "", /17 de dezembro de 2026/);
  assert.deepEqual(totalClassificationStats(after), { ...totalClassificationStats(before), points: 26 });
  assert.deepEqual(after.home, before.home);
  assert.deepEqual(after.away, before.away);
  assert.deepEqual(after.recentForm, before.recentForm);
  assert.equal(table(16)[1].points, 26);
});

test("O desconto só vigora na Ligue 1 de 2026/27", () => {
  assert.deepEqual(table(15, "ligue-1", "2027/28"), table(14));
  assert.deepEqual(table(15, "liga-portugal"), table(14));
});
