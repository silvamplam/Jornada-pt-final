import assert from "node:assert/strict";
import test from "node:test";
import { coverBoard, withAnnouncements, type CalendarMatch } from "./public-cover";

const local = { slug:"liga-portugal", number:16, href:"/portugal/16", dates:"" };
const england = { slug:"premier-league", number:19, href:"/inglaterra/19", dates:"" };
const now = Date.parse("2027-01-02T18:00Z");
function game(id:string, time:string, status="scheduled", extra:Partial<CalendarMatch>={}):CalendarMatch {
  return {
    id, kickoff_at:time, scheduled_date:time.slice(0,10), status, matchdayNumber:16,
    homeTeam:{name:"Arsenal",slug:"arsenal"}, awayTeam:{name:"Chelsea",slug:"chelsea"}, ...extra,
  };
}
const english = {otherRound:england,matchdayNumber:19};
const cup = {matchdayNumber:null,announcement:{competition:"Liga Europa",leagues:["liga-portugal-2","serie-a"],dayId:null}};
const ids = (games:readonly {id:string}[]) => games.map(g=>g.id);

function expectDay(matches:CalendarMatch[], before:string[], live:string[], after:string[], at=now) {
  const board = coverBoard(matches,local,at);
  assert.deepEqual(ids(board.cards),[...before,...live,...after]);
  assert.deepEqual([board.before,board.live.length,board.after],[before.length,live.length,after.length]);
  assert.deepEqual(ids(board.live).sort(),[...live].sort());
}

test("A Hoje separa dias mesmo dentro de uma jornada e reúne ligas, jogos antecipados e taças",()=>{
  const advanced = {otherRound:{...local,number:17,href:"/portugal/17"},matchdayNumber:17};
  const shared = game("taça","2027-01-02T20:45Z","scheduled",cup);
  const matches = [
    game("ontem","2027-01-01T22:00Z","finished"),
    game("amanhã","2027-01-03T11:00Z"),
    game("taça seguinte","2027-01-03T12:00Z","scheduled",cup),
    shared, game("J17","2027-01-02T20:30Z","scheduled",advanced),
    game("intervalo","2027-01-02T17:10Z","halftime",english),
    game("abertura","2027-01-02T11:00Z","finished",english),
    game("fim","2027-01-02T13:00Z","finished"), {...shared},
  ];
  expectDay(matches,["abertura","fim"],["intervalo"],["J17","taça"]);
});

test("27 jogos selecionados em sete ligas ficam acessíveis por ordem, sem cortar a lista à largura do carrossel",()=>{
  const others = ["liga-portugal-2","premier-league","la-liga","serie-a","bundesliga","ligue-1"];
  const matches = Array.from({length:27},(_,i)=>{
    const slug = others[Math.floor((i-9)/3)];
    const minutes = i<12 ? (i-28)*10 : i<17 ? (i-17)*10 : (i-16)*10;
    const at = now + minutes*60000;
    return game(String(i),new Date(at).toISOString(),i<12 ? "finished" : i<17 ? "live" : "scheduled",
      slug ? {otherRound:{...local,slug,href:"/"+slug},coverage_auto:true} : {});
  });
  const ordered = ids(matches);
  expectDay(matches.reverse(),ordered.slice(0,12),ordered.slice(12,17),ordered.slice(17));
});

test("Depois do último apito, os resultados de hoje ficam até à meia-noite de Lisboa",()=>{
  const matches = [
    game("amanhã","2027-01-03T12:30Z","scheduled",english),
    game("final","2027-01-02T11:00Z","finished",english),
    game("véspera","2027-01-01T20:30Z","finished"),
  ];
  expectDay(matches,["final"],[],[],Date.parse("2027-01-02T23:59:59Z"));
  expectDay(matches,[],[],["amanhã"],Date.parse("2027-01-03T00:00Z"));
});

test("Um direto da véspera atravessa a meia-noite, inclusive no intervalo, e sai ao terminar",()=>{
  const midnight = Date.parse("2027-01-03T00:05Z");
  const next = game("seguinte","2027-01-04T20:00Z");
  for (const phase of ["live","halftime"]) {
    const match = game("noite","2027-01-02T23:15Z",phase,english);
    expectDay([match,next],[],["noite"],[],midnight);
    expectDay([match,game("hoje","2027-01-03T19:00Z"),next],[],["noite"],["hoje"],midnight);
    expectDay([{...match,status:"finished"},next],[],[],["seguinte"],midnight);
  }
});

test("O primeiro dia seguinte com cobertura ignora vetos, cancelamentos e jogos só de calendário",()=>{
  const matches = [
    game("veto","2027-01-02T19:00Z","scheduled",{coverage_override:false}),
    game("anulado","2027-01-02T20:30Z","cancelled"),
    game("adiado","2027-01-03T10:00Z","postponed"),
    game("calendário","2027-01-03T11:00Z","scheduled",{...english,coverage_auto:false}),
    game("dia posterior","2027-01-05T14:00Z"),
    game("local","2027-01-04T19:30Z"),
    game("escolha","2027-01-04T18:30Z","scheduled",{...english,coverage_auto:false,coverage_override:true}),
  ];
  expectDay(matches,[],[],["escolha","local"]);
  expectDay(matches.slice(0,4),[],[],[]);
  expectDay([...matches,game("taça","2027-01-03T18:15Z","scheduled",cup)],[],[],["taça"]);
});

test("Um encontro local com hora a definir conserva a data, sem adivinhar o início de um jogo externo",()=>{
  const localTbd = game("por definir","2027-01-02","scheduled",{kickoff_at:null});
  const externalTbd = {...localTbd,...english,id:"externo"};
  const noDate = {...localTbd,scheduled_date:null,id:"sem data"};
  const next = game("seguinte","2027-01-03T13:00Z");
  expectDay([localTbd,externalTbd,noDate,next],[],[],["por definir"]);
  expectDay([externalTbd,noDate,next],[],[],["seguinte"]);
});

test("Na mudança de hora, os dias de Lisboa podem durar 23 ou 25 horas",()=>{
  for (const [at,start,end,following] of [
    ["2027-03-28T13:00Z","2027-03-28T00:00Z","2027-03-28T22:59Z","2027-03-28T23:00Z"],
    ["2027-10-31T13:00Z","2027-10-30T23:00Z","2027-10-31T23:59Z","2027-11-01T00:00Z"],
  ]) {
    const games = [game("primeiro",start,"finished",english),game("último",end),game("fora",following)];
    expectDay(games,["primeiro"],[],["último"],Date.parse(at));
  }
});

test("A filtragem da capa deixa a jornada da competição completa e os anúncios próprios intactos",()=>{
  const round = [game("ontem","2027-01-01T20:00Z","finished"),game("hoje","2027-01-02T18:30Z"),
    game("amanhã","2027-01-03T15:00Z","scheduled",{coverage_override:false})];
  const announcement = game("taça","2027-01-03T20:00Z","scheduled",
    {...cup,announcement:{...cup.announcement,leagues:[local.slug]}});
  expectDay([...round,announcement],[],[],["hoje"]);
  assert.deepEqual(ids(withAnnouncements(round,[announcement])),["ontem","hoje","amanhã","taça"]);
  assert.deepEqual(ids(withAnnouncements(round,[])),["ontem","hoje","amanhã"]);
});
