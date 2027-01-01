import { strict as assert } from "node:assert";
import test from "node:test";
import { competitionEdition, coverBoard, followFixture, type CalendarMatch } from "./public-cover";
import { calendarWindow, nearbyCalendar } from "./public-cover-calendar.server";

const now = Date.parse("2027-01-01T18:00Z");
const base = "/competicoes/liga-portugal/2026-27";
const local = {slug:"liga-portugal", number:16, href:base+"/jornadas/16?edicao=liga", dates:""};
const abroad = {slug:"premier-league", number:19, href:"/competicoes/premier-league/2026-27/jornadas/19", dates:""};

function game(id:string, status:string, hours:number, foreign=false):CalendarMatch {
  const kickoff_at = new Date(now + hours * 3600000).toISOString();
  return {id,status,kickoff_at,scheduled_date:kickoff_at.slice(0,10),matchdayNumber:foreign ? 19 : 16,
    otherRound:foreign ? abroad : undefined, homeTeam:{name:"A"},awayTeam:{name:"B"}};
}

test("O seletor mantém a edição na época, nas jornadas e nos atalhos para um jogo", () => {
  assert.equal(competitionEdition(base), base+"?edicao=liga");
  assert.equal(competitionEdition(local.href),local.href);
  assert.equal(competitionEdition(base+"/jornadas/16#jogo-a"),local.href+"#jogo-a");
  assert.equal(competitionEdition(abroad.href),abroad.href);
});

test("Sem diretos a capa mantém a jornada portuguesa. Com uma só liga em direto mostra a jornada dessa liga", () => {
  const matches = [game("p","scheduled",1),game("e","scheduled",2,true),game("f","finished",-5,true)];
  assert.deepEqual(coverBoard(matches,local,now).cards.map(m=>m.id),["p"]);
  matches[1] = game("e","live",-1,true);
  const board = coverBoard(matches,local,now);
  assert.equal(board.round.slug,"premier-league");
  assert.equal(board.mixed,false);
  assert.deepEqual(board.cards.map(m=>m.id),["e","f"]);
  assert.equal(board.live[0].href,abroad.href+"#jogo-e");
  matches[1].status="finished";
  assert.equal(coverBoard(matches,local,now).round.slug,"liga-portugal");
});

test("Na barra mista ficam os últimos resultados, todos os diretos e os próximos jogos sem repetições", () => {
  const matches=[game("p","live",-1),game("e","halftime",-1,true),
    ...[1,2,3,4,5].flatMap(h=>[game("f"+h,"finished",-h-1),game("s"+h,"scheduled",h)])];
  const board=coverBoard(matches,local,now);
  assert.ok(board.mixed);
  assert.deepEqual([board.before,board.live.length,board.after],[3,2,3]);
  assert.deepEqual(board.cards.map(m=>m.id),["f3","f2","f1","p","e","s1","s2","s3"]);
  const crowded=coverBoard([...matches,...Array.from({length:8},(_,i)=>game("live"+i,"live",-1))],local,now);
  assert.equal(crowded.cards.length,10);
  assert.equal(crowded.after+crowded.before,0);
});

test("A agenda partilhada dispensa leituras sem épocas e filtra linhas incompletas e jogos repetidos", async () => {
  const ref = {id:"season",base:"/competicoes/premier-league/2026-27",slug:"premier-league"};
  const row = {...game("e","live",-1,true),season_id:"season",round:{number:19},homeTeam:{name:"A"},awayTeam:{name:"B"}};
  let calls=0;
  const read=async (path:string) => {
    calls++;
    assert.match(path,/live_started_at,live_base_minute,is_clock_running/);
    assert.match(path,/limit=100$/);
    return [row,{...row,round:null},{...row,season_id:"disabled"}];
  };
  assert.deepEqual(await calendarWindow([],"2027-01-01",read),[]);
  const games=await calendarWindow([ref],"2027-01-01",read);
  assert.equal(calls,1);
  assert.equal(games.length,1);
  assert.equal(games[0].otherRound?.href,abroad.href);
  assert.equal(nearbyCalendar(games,new Set(["e"]),now).length,0);
  assert.deepEqual(nearbyCalendar([game("e","scheduled",12,true),game("f","scheduled",44,true)],new Set(),now).map(m=>m.id),["e"]);
});

test("Um jogo externo sem cobertura não mantém o pedido de resultados durante horas", () => {
  assert.equal(followFixture(game("p","scheduled",-1),now),true);
  assert.equal(followFixture(game("e","scheduled",-1,true),now),false);
  assert.equal(followFixture(game("e","live",-1,true),now),true);
  assert.equal(followFixture(game("e","scheduled",-0.1,true),now),true);
});
