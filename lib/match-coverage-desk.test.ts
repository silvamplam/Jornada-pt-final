import assert from "node:assert/strict";
import test from "node:test";
import { coverageSelected } from "./match-coverage";
import {
  dayMatches, deskDate, gameCard, saveChoice,
} from "../app/admin/editorial/redacao-automatica/mesa/jogos/desk";

const match = {
  id: "fixture", status: "scheduled", scheduled_date: "2099-01-03", kickoff_at: null,
  coverage_override: null, competition: { id: "pl", slug: "premier-league" },
  round: { id: "matchday", number: 19 },
  home: { id: "home", slug: "brighton", name: "Brighton", public_name: null },
  away: { id: "away", slug: "manchester-united", name: "Manchester United", public_name: null },
};

test("a Mesa usa a data de Lisboa e mantém jogos sem hora editáveis", () => {
  const now = Date.parse("2027-07-31T23:15:00Z");
  assert.deepEqual(deskDate("2027-02-29", now), {
    day: "2027-08-01", today: "2027-08-01", tomorrow: "2027-08-02",
  });
  const game = gameCard(match,now);
  assert.equal(game.time, "");
  assert.equal(game.locked, "");
  assert.equal(game.auto, true);
});

test("a Roma é fixa na Serie A, em casa e fora, salvo decisão da redação", () => {
  const roma = { ...match.home, slug:"as-roma", name:"Roma" };
  const rival = { ...match.away, slug:"como", name:"Como" };
  for (const [home,away] of [[roma,rival],[rival,roma]]) {
    const row = {...match,home,away,competition:{id:"ita",slug:"serie-a"}};
    const card = gameCard(row, Date.parse("2027-01-02T12:00Z"));
    assert.equal(card.auto, true);
    assert.equal(card.rule, "Clube fixo");
    assert.equal(coverageSelected("serie-a",home.slug,away.slug,false,true),false);
    assert.equal(coverageSelected("serie-a",home.slug,away.slug,null,false),false);
    assert.equal(coverageSelected("la-liga",home.slug,away.slug),false);
  }
});

test("a decisão só altera o jogo visto e respeita a escolha de outro editor", async t => {
  const original = process.env;
  process.env = { ...original, NEXT_PUBLIC_SUPABASE_URL: "https://local.invalid", SUPABASE_SERVICE_ROLE_KEY: "test" };
  t.after(() => { process.env = original; });
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (input:string, init:RequestInit) => {
    const url = new URL(input);
    assert.equal(url.pathname, "/rest/v1/matches");
    const q = url.searchParams;
    assert.equal(q.get("scheduled_date"), "eq."+match.scheduled_date);
    calls++;
    if (calls === 1) {
      assert.ok(q.get("select")?.split(",").includes("coverage_auto"));
      assert.match(q.get("competition.slug")!, /premier-league/);
      return Response.json([match, {...match,competition:{slug:"other"}}]);
    }
    assert.equal(init.method, "PATCH");
    assert.equal(q.get("id"), "eq.fixture");
    assert.equal(q.get("competition_id"), "eq.pl");
    assert.equal(q.get("matchday_id"), "eq.matchday");
    assert.equal(q.get("status"), "eq.scheduled");
    assert.equal(q.get("home_team_id"), "eq.home");
    assert.equal(q.get("away_team_id"), "eq.away");
    assert.equal(q.get("kickoff_at"), "is.null");
    assert.equal(q.get("coverage_override"), calls === 4 ? "eq.false" : "is.null");
    const override = calls === 4 ? null : false;
    assert.deepEqual(JSON.parse(String(init.body)), {coverage_override:override});
    return Response.json(calls === 3 ? [] : [{id:"fixture",coverage_override:override}]);
  });
  const rows = await dayMatches(match.scheduled_date);
  assert.deepEqual(rows,[match]);
  for (const status of ["live", "finished", "halftime", "postponed"]) {
    assert.ok("error" in await saveChoice([{...match,status}],match.id,null,false));
  }
  assert.ok("error" in await saveChoice(rows,"outside",null,true));
  assert.ok("error" in await saveChoice(rows,match.id,true,false));
  assert.equal(calls,1);
  assert.deepEqual(await saveChoice(rows,match.id,null,false),{saved:false});
  assert.ok("error" in await saveChoice(rows,match.id,null,false));
  assert.deepEqual(await saveChoice([{...match,coverage_override:false}],match.id,false,null),{saved:null});
  assert.equal(calls,4);
});

test("a Mesa distingue fixos, classificação e escolha manual sem perder a regra original", () => {
  const away = {...match.away, slug:"fulham"};
  const ranked = {...match, away, coverage_auto:true};
  const now = Date.parse("2027-01-02T10:00Z");
  assert.equal(gameCard(match,now).rule,"Clube fixo");
  const auto = gameCard(ranked,now);
  assert.equal(auto.rule,"Classificação");
  assert.equal(auto.auto,true);
  const manual = gameCard({...ranked,coverage_override:false},now);
  assert.equal(manual.choice,false);
  assert.equal(manual.auto,true);
  const force = gameCard({...ranked,coverage_auto:false,coverage_override:true},now);
  assert.equal(force.auto,false);
  assert.equal(force.choice,true);
});
