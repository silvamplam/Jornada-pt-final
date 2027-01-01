import assert from "node:assert/strict";
import test from "node:test";
import { otherGames } from "./public-other-games.server";
import type { SupabaseCompetition, SupabaseSeason } from "./supabase";

const now = Date.parse("2027-01-01T18:00:00Z");
const id = (n: number) => "10000000-0000-4000-8000-" + String(n).padStart(12, "0");
const names = ["liga-portugal", "liga-portugal-2", "premier-league", "ligue-1", "liga-europa", "taça", "inativa"];
const competitions: SupabaseCompetition[] = names.map((slug, index) => ({
  id: id(index), name: index === 4 ? "Liga Europa" : slug, slug, country: null, logo_url: null, is_active: index !== 6,
}));
const seasons: SupabaseSeason[] = competitions.map((c, i) => ({
  id: id(10 + i), competition_id: c.id, label: "2026/27", starts_on: "2026-07-01", ends_on: "2027-06-30", is_current: true,
}));
const menu = { competitions: async () => competitions, seasons: async () => seasons };
const team = (n: number, name: string, ...members: number[]) => ({
  id: id(n), name, members: members.map(i => ({ season_id: id(i), status: "active" })),
});
const torreense = team(30, "Torreense", 11);
const opponent = team(31, "Adversário");
const cup = {
  id: id(100), competition_id: id(4), season_id: id(14), matchday_id: null as string | null,
  scheduled_date: "2027-01-01", kickoff_at: "2027-01-01T19:00:00Z", status: "scheduled",
  homeTeam: torreense, awayTeam: opponent,
};

test("Uma leitura limitada para todas as provas ativas, incluindo jogos sem jornada", async () => {
  const paths: string[] = [];
  const games = await otherGames(menu, now, async path => {
    paths.push(path);
    return [cup, cup];
  });
  assert.equal(paths.length, 1);
  const query = new URLSearchParams(paths[0].split("?")[1]);
  assert.equal(query.get("competition_id"), "in.(" + [id(4), id(5)].join(",") + ")");
  assert.equal(query.has("matchday_id"), false);
  assert.equal(query.get("limit"), "100");
  assert.equal(query.getAll("kickoff_at").length, 2);
  for (const team of ["homeTeam", "awayTeam"]) {
    assert.equal(query.get(team + ".members.season_id"), "in.(" + [10, 11, 12, 13].map(id).join(",") + ")");
  }
  assert.equal(games.length, 1);
  assert.equal(games[0].id, cup.id);
  assert.equal(games[0].matchdayNumber, null);
  assert.equal(games[0].otherRound, undefined);
  assert.deepEqual(games[0].announcement, { competition: "Liga Europa", leagues: ["liga-portugal-2"], dayId: null });
  assert.ok(!JSON.stringify(games).includes("members"));
});

test("A inscrição da época distingue equipas B e não duplica o separador de dois clubes da mesma liga", async () => {
  const benfica = team(33, "Benfica", 10);
  const dayId = id(201);
  const games = await otherGames(menu, now, async () => [
    { ...cup, homeTeam: benfica, awayTeam: team(34, "Arsenal", 12), matchday_id: dayId },
    { ...cup, id: id(101), homeTeam: benfica, awayTeam: team(35, "Porto", 10) },
    { ...cup, id: id(102), homeTeam: team(36, "Benfica B", 11), awayTeam: team(37, "Sporting B", 11) },
  ]);
  assert.equal(games[0].announcement?.dayId, dayId);
  assert.deepEqual(games.map(game => game.announcement?.leagues), [
    ["liga-portugal", "premier-league"], ["liga-portugal"], ["liga-portugal-2"],
  ]);
});

test("Portugal e França usam as ligas principais. Nomes parciais e país do clube não bastam", async () => {
  const games = await otherGames(menu, now, async () => [
    { ...cup, homeTeam: team(40, "Portugal"), awayTeam: team(41, "França") },
    { ...cup, id: id(101), homeTeam: { ...team(42, "Equipa nacional"), slug: "selecao-de-portugal" } },
    { ...cup, id: id(102), homeTeam: { ...team(43, "Clube de Portugal"), country: "Portugal" } },
    { ...cup, id: id(103), homeTeam: team(44, "França FC") },
  ]);
  assert.deepEqual(games.map(game => game.announcement?.leagues), [["liga-portugal", "ligue-1"], ["liga-portugal"]]);
});

test("Os dias civis de Lisboa incluem a meia-noite de verão e um direto da véspera", async () => {
  const midnight = Date.parse("2027-03-28T23:30:00Z"); // 00h30 em Lisboa
  const row = (n: number, status: string, kickoff_at: string) => ({ ...cup, id: id(n), status, kickoff_at });
  const games = await otherGames(menu, midnight, async () => [
    row(40, "halftime", "2027-03-28T22:40:00Z"),
    row(41, "live", "2027-03-28T17:00:00Z"),
    row(42, "finished", "2027-03-28T22:15:00Z"),
    row(43, "finished", "2027-03-28T23:00:00Z"),
    row(44, "scheduled", "2027-03-29T23:30:00Z"),
    row(45, "scheduled", "2027-03-30T23:00:00Z"),
    row(46, "live", "2027-03-28T23:05:00Z"),
    row(47, "finished", "2027-03-29T23:30:00Z"),
  ]);
  assert.deepEqual(games.map(g => [g.id, g.scheduled_date]), [
    [id(40), "2027-03-28"], [id(43), "2027-03-29"], [id(44), "2027-03-30"], [id(46), "2027-03-29"],
  ]);
});

test("Uma mudança de época usa a inscrição válida no dia do jogo", async () => {
  const changing = {
    ...menu, seasons: async () => [
      ...seasons, { ...seasons[0], id: id(17), is_current: false, starts_on: "2027-07-01", ends_on: "2028-06-30" },
      { ...seasons[4], id: id(18), is_current: false, starts_on: "2027-07-01", ends_on: "2028-06-30" },
    ],
  };
  const homeTeam = team(49, "Clube", 11, 17);
  const games = await otherGames(changing, Date.parse("2027-06-30T17:00Z"), async () => [
    { ...cup, homeTeam, kickoff_at: "2027-06-30T18:00Z" },
    { ...cup, homeTeam, season_id: id(18), id: id(101), kickoff_at: "2027-06-30T23:30Z" },
  ]);
  assert.deepEqual(games.map(g => g.announcement?.leagues), [["liga-portugal-2"], ["liga-portugal"]]);
});

test("Ignora liga, prova inativa, inscrição ambígua, fichas sem hora e identificadores inválidos", async () => {
  const games = await otherGames(menu, now, async () => [
    { ...cup, competition_id: id(0), season_id: id(10) }, { ...cup, competition_id: id(6), season_id: id(16) },
    { ...cup, season_id: id(15) }, { ...cup, homeTeam: team(50, "Equipa", 10, 11) },
    { ...cup, homeTeam: { ...torreense, members: [{ season_id: id(11), status: "inactive" }] } },
    { ...cup, id: "x" }, { ...cup, homeTeam: null }, { ...cup, awayTeam: torreense },
    { ...cup, matchday_id: "x" }, { ...cup, status: "postponed" }, { ...cup, status: "cancelled" },
    { ...cup, kickoff_at: "2027-01-01" }, { ...cup, kickoff_at: null },
  ]);
  assert.deepEqual(games, []);
});

test("Sem outra prova não faz pedidos. Uma indisponibilidade deixa o suplemento vazio", async () => {
  let requests = 0;
  const read = async () => { requests++; throw new Error("offline"); };
  assert.deepEqual(await otherGames({ ...menu, competitions: async () => competitions.slice(0, 4) }, now, read), []);
  assert.deepEqual(await otherGames({ ...menu, seasons: async () => [] }, now, read), []);
  assert.equal(requests, 0);
  assert.deepEqual(await otherGames(menu, now, read), []);
  assert.equal(requests, 1);
});
