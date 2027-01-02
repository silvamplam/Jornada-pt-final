import { test } from "node:test";
import assert from "node:assert/strict";
import { agendaGames, agendaGroups } from "./public-cover-agenda";
import { fixtureInfo, type CoverFixture } from "./public-cover";
import { coverHour, coverSignal } from "./public-cover-signal";

function fixture(id: string, country: string, league: string, hour: string): CoverFixture {
  return {
    id, country, league, slug: league, home: "A", away: "B", href: "#jogo-" + id,
    status: "scheduled", home_score: null, away_score: null,
    kickoff_at: "2027-01-02T" + hour + ":00Z", scheduled_date: "2027-01-02",
  };
}

test("Em Portugal, a 1ª e a 2ª Liga mantêm horários próprios", () => {
  const games = [
    fixture("a","Portugal","1ª Liga","20:30"), fixture("b","Portugal","2ª Liga","11:00"),
    fixture("c","Inglaterra","Premier League","12:30"), fixture("d","Portugal","1ª Liga","15:00"),
    fixture("e","Portugal","2ª Liga","15:00"),
  ];
  const pt = agendaGames(games, {label:"Portugal"}, []);
  assert.deepEqual(pt.map(m => m.id), ["b","d","e","a"]);
  assert.deepEqual(agendaGroups(pt)[0].leagues.map(([name, matches]) => [name, matches.map(m => m.id)]),
    [["1ª Liga",["d","a"]],["2ª Liga",["b","e"]]]);
  const all = agendaGames(games, "all", []);
  assert.deepEqual(all.map(coverHour), ["11:00","12:30","15:00","15:00","20:30"]);
  assert.deepEqual(agendaGroups(all).map(g => g.label), ["Portugal","Inglaterra"]);
});

test("O anúncio europeu mantém as ligas de destino, com uma só entrada na agenda", () => {
  const shown = ["Portugal", "Inglaterra"];
  const cup = fixtureInfo({
    id:"cup", kickoff_at:"2027-01-02T20:00Z", scheduled_date:"2027-01-02", matchdayNumber:null,
    status:"live", minute:52, home_score:1, away_score:0,
    homeTeam:{name:"Torreense"}, awayTeam:{name:"Roma"},
    announcement:{ competition:"Liga Europa", leagues:["liga-portugal-2","serie-a"], dayId:null },
  }, {slug:"liga-portugal", number:16, dates:"", href:"/jornadas/16"});
  const games = [fixture("p","Portugal","2ª Liga","11:00"), cup,
    fixture("s","Espanha","La Liga","14:00"), fixture("e","Inglaterra","Premier League","15:00")];
  const more = agendaGames(games, "more", shown);
  assert.deepEqual(agendaGroups(more).map(g => g.label), ["Espanha","Liga Europa"]);
  assert.deepEqual(agendaGames(games, {label:"Portugal"}, shown).map(m => m.id), ["p"]);
  assert.equal(agendaGames(games, {label:"Liga Europa"}, shown)[0].href, "#jogo-cup");
  assert.equal(agendaGames([...games, cup], "all", shown).length, 4);
  assert.deepEqual(cup.countries, ["Portugal","Itália"]);
  assert.deepEqual(cup.leagues, ["liga-portugal-2","serie-a"]);
  assert.equal(cup.minute,52);
});

test("As taças portuguesas têm grupos próprios com os jogos por hora", () => {
  const cup = (id:string, name:string, hour:string) => ({
    ...fixture(id,"Portugal",name,hour), leagues:["liga-portugal"], countries:["Portugal"],
  });
  const games = [cup("1","Taça de Portugal","21:00"),cup("2","Taça da Liga","20:00"),
    cup("3","Taça de Portugal","17:00")];
  const all = agendaGames(games, "all", []);
  assert.deepEqual(agendaGroups(all).map(group => group.label),["Taça de Portugal","Taça da Liga"]);
  assert.deepEqual(agendaGames(games, {label:"Taça de Portugal"}, []).map(g => g.id), ["3","1"]);
  assert.deepEqual(all.map(g => g.id),["3","2","1"]);
});

test("Os diretos e o intervalo mantêm a prioridade e a hora em falta fica no fim", () => {
  const a = fixture("a","Portugal","1ª Liga","11:00");
  const b = fixture("b","Portugal","2ª Liga","11:30");
  const {games} = coverSignal([{...a,id:"c",status:"live",kickoff_at:null}, {...b,status:"live"},
    {...a,status:"halftime"}, fixture("d","França","Ligue 1","14:00")],Date.parse("2027-01-02T11:50Z"));
  assert.deepEqual(agendaGames(games, "all", []).map(m => m.id), ["a","b","c"]);
});
