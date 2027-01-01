import { strict as assert } from "node:assert";
import test from "node:test";
import type { CoverFixture } from "./public-cover";
import { coverSignal } from "./public-cover-signal";

const now = Date.parse("2027-01-01T17:00Z");
function game(id: string, kickoff_at: string | null, status = "scheduled"): CoverFixture {
  return {
    id, slug: "liga-portugal", league: "1ª Liga", country: "Portugal",
    href: "#jogo-" + id, home: "A", away: "B", home_score: null, away_score: null,
    kickoff_at, status, scheduled_date: kickoff_at?.slice(0, 10) ?? null,
  };
}

test("Hoje distingue vários horários de jogos simultâneos e não anuncia o dia seguinte", () => {
  const match = game("1", "2027-01-01T19:45Z");
  const together = coverSignal([match, game("2", match.kickoff_at), game("3", "2027-01-02T11:00Z")], now);
  assert.equal(together.caption, "Hoje");
  assert.equal(together.firstHour, "19:45");
  assert.equal(together.games.length, 2);
  assert.equal(together.severalHours, false);
  const later = coverSignal([game("2", "2027-01-01T21:15Z"), match], now);
  assert.deepEqual(later.games.map(m => m.id), ["1", "2"]);
  assert.equal(later.severalHours, true);
});

test("Direto inclui o intervalo e prevalece sobre a agenda até à confirmação do final", () => {
  const fixtures = [game("1", "2027-01-01T16:00Z", "halftime"), game("2", "2027-01-01T16:30Z", "live"),
    game("3", "2027-01-01T21:00Z")];
  const direct = coverSignal(fixtures, now);
  assert.equal(direct.caption, "Em direto");
  assert.deepEqual(direct.games.map(m => m.id), ["1", "2"]);
  assert.equal(direct.firstHour, "");
  const finished = fixtures.map(m => m.id === "3" ? m : { ...m, status: "finished" });
  assert.equal(coverSignal(finished, now).caption, "Hoje");
});

test("Sem agenda omite jogos antigos, adiados, cancelados e sem hora confirmada", () => {
  const signal = coverSignal([game("1", null), game("2", "2027-01-01T16:00Z"),
    game("3", "2026-12-30T18:00Z", "live"), game("4", "2027-01-01T20:00Z", "postponed"),
    game("5", "2027-01-01T21:00Z", "cancelled"), game("6", "inválido")], now);
  assert.equal(signal.period, "editorial");
  assert.equal(signal.caption, "Nesta edição");
  assert.equal(signal.games.length, 0);
});

test("Amanhã e a data por extenso seguem o calendário de Lisboa na passagem de ano e na mudança da hora", () => {
  const tomorrow = coverSignal([game("1", "2027-01-01T11:00Z")], Date.parse("2026-12-31T23:59Z"));
  assert.equal(tomorrow.caption, "Amanhã");
  assert.equal(tomorrow.date.iso, "2026-12-31");
  const dated = coverSignal([game("1", "2027-01-03T15:30Z")], now);
  assert.equal(dated.caption, "3 jan.");
  assert.equal(dated.weekday, "domingo");
  const summer = coverSignal([game("1", "2027-03-28T23:15Z")], Date.parse("2027-03-28T00:01Z"));
  assert.equal(summer.caption, "Amanhã");
  assert.equal(summer.firstHour, "00:15");
  const autumn = coverSignal([game("1", "2027-11-01T20:00Z")], Date.parse("2027-10-30T23:30Z"));
  assert.equal(autumn.date.iso, "2027-10-31");
  assert.equal(autumn.caption, "Amanhã");
});
