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

test("O início de um direto muda a fase, sem substituir o dia por uma jornada inteira", () => {
  const match=english("e",2,"arsenal","chelsea");
  const matches = [game("p","scheduled",60),match,{...english("f",-5,"manchester-city","leeds"),status:"finished"}];
  assert.deepEqual(coverBoard(matches,local,now).cards.map(m=>m.id),["f","e"]);
  Object.assign(match,{status:"live",kickoff_at:game("e","live",-1).kickoff_at});
  const board = coverBoard(matches,local,now);
  assert.deepEqual(board.cards.map(m=>m.id),["f","e"]);
  assert.equal(board.live[0].href,abroad.href+"#jogo-e");
  Object.assign(match,{status:"finished"});
  assert.equal(coverBoard(matches,local,now).before,2);
});

test("A lista do dia mantém todos os jogos e privilegia os diretos no carrossel", () => {
  const matches=[game("p","live",-1),game("e","halftime",-1,true),
    ...[1,2,3,4,5].flatMap(h=>[game("f"+h,"finished",-h-1),english("s"+h,h,"arsenal","chelsea")])];
  const board=coverBoard(matches,local,now);
  assert.deepEqual([board.before,board.live.length,board.after],[5,2,5]);
  assert.deepEqual(board.cards.map(m=>m.id),["f5","f4","f3","f2","f1","p","e","s1","s2","s3","s4","s5"]);
  const crowded=coverBoard([...matches,...Array.from({length:8},(_,i)=>game("live"+i,"live",-1))],local,now);
  assert.equal(crowded.cards.length,20);
  assert.equal(crowded.after+crowded.before,10);
});

test("A agenda partilhada dispensa leituras sem épocas e filtra linhas incompletas e jogos repetidos", async () => {
  const ref = {id:"season",base:"/competicoes/premier-league/2026-27",slug:"premier-league"};
  const row = {...game("e","live",-1,true),coverage_auto:true,season_id:"season",round:{number:19},homeTeam:{name:"A"},awayTeam:{name:"B"}};
  let calls=0;
  const read=async (path:string) => {
    calls++;
    assert.match(path,/live_started_at,live_base_minute,is_clock_running/);
    assert.match(path,/coverage_override,coverage_auto,/);
    assert.match(path,/limit=100$/);
    return [row,{...row,round:null},{...row,season_id:"disabled"}];
  };
  assert.deepEqual(await calendarWindow([],"2027-01-01",read),[]);
  const games=await calendarWindow([ref],"2027-01-01",read);
  assert.equal(calls,1);
  assert.equal(games.length,1);
  assert.equal(games[0].coverage_auto,true);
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

function english(id:string, hours:number, home:string, away:string) {
  return {...game(id,"scheduled",hours,true),homeTeam:{slug:home},awayTeam:{slug:away}};
}

test("Um dia vazio mostra apenas a primeira data com cobertura, incluindo jogos antecipados", () => {
  const advanced = {...game("sporting","scheduled",26.5),otherRound:{...local,number:17,href:base+"/jornadas/17?edicao=liga"}};
  const cards = [game("portugal","finished",-24), game("domingo","scheduled",45),
    english("united",18.5,"brighton-hove-albion","manchester-united"),
    english("outro",21,"sunderland","hull-city"),english("arsenal",21,"arsenal","ipswich-town"),
    english("city",46.5,"manchester-city","tottenham-hotspur"),english("chelsea",44,"chelsea","newcastle-united"),
    advanced];
  const board = coverBoard(cards,local,now);
  assert.equal(board.day,"2027-01-02");
  assert.deepEqual(board.cards.map(m=>m.id),["united","arsenal","sporting"]);
  assert.deepEqual([board.before,board.live.length,board.after],[0,0,3]);
  assert.equal(board.fixtures.length,cards.length);
  assert.deepEqual([...board.upcoming],["united","arsenal","sporting"]);
  const tomorrow=coverBoard(cards,local,now+6*3600000);
  assert.deepEqual(tomorrow.cards.map(m=>m.id),["united","arsenal","sporting"]);
});

test("Sem data confirmada, depois do início sem atualização ou com adiamento não há anúncio externo",()=>{
  const gameA=english("a",3,"arsenal","chelsea");
  for (const match of [{...gameA,kickoff_at:null},{...gameA,status:"postponed"},
    {...gameA,status:"finished"},english("b",-1,"club","manchester-city")]){
    assert.equal(coverBoard([match],local,now).cards.length,0);
  }
  assert.equal(coverBoard([gameA],local,now).live.length,0);
});

test("O horário de verão respeita a meia-noite de Lisboa",()=>{
  const gameA={...english("a",1,"arsenal","chelsea"),kickoff_at:"2027-03-28T23:15Z"};
  assert.equal(coverBoard([gameA],local,Date.parse("2027-03-27T23:45Z")).day,"2027-03-29");
  assert.equal(coverBoard([gameA],local,Date.parse("2027-03-28T00:00Z")).cards.length,1);
});

test("Mantém todos os diretos, as taças e os anúncios sem repetir equipas ou jogos",()=>{
  const cup={...game("cup","scheduled",4),announcement:{competition:"Taça",leagues:[local.slug],dayId:null}};
  const match=english("two",3,"arsenal","manchester-city");
  const board=coverBoard([game("pt","live",-1),game("en","halftime",-1,true),match,cup],local,now);
  assert.equal(board.live.length,2);
  assert.deepEqual(board.cards.map(m=>m.id),["pt","en","two","cup"]);
  const foreign=coverBoard([game("pt","scheduled",1),game("en","live",-1,true),match],local,now);
  assert.deepEqual(foreign.cards.map(m=>m.id),["en","pt","two"]);
});

test("Uma escolha na Mesa substitui a regra só nesse encontro, sem alterar a jornada", () => {
  const games = [
    {...english("pick",2,"leeds-united","everton"),coverage_override:true},
    {...english("out",3,"arsenal","chelsea"),coverage_override:false},
    english("next",4,"arsenal","fulham"),
    {...game("pt","scheduled",1),coverage_override:false},
    {...english("italia",2,"torino","roma"),otherRound:{...abroad,slug:"serie-a",href:"/italia"},coverage_override:true},
  ];
  const board = coverBoard(games,local,now);
  assert.deepEqual(board.cards.map(m=>m.id),["pick","italia","next"]);
  assert.deepEqual([...board.upcoming],["pick","italia","next"]);
  assert.equal(games.length,5);
  assert.equal(followFixture(games[1],now),false);
  assert.equal(followFixture(games[3],now),false);
  const resumed = games.map(m=>({...m,coverage_override:null}));
  assert.deepEqual(coverBoard(resumed,local,now).cards.map(m=>m.id),["pt","out","next"]);
});

test("A classificação e os clubes fixos alargam a barra sem restringir o calendário dos países", () => {
  const leader = {...english("leader",1,"brighton","fulham"),coverage_auto:true};
  const league = {...abroad,slug:"serie-a",href:"/italia"};
  const fixed = {...english("fixed",2,"milan","juventus"),otherRound:league};
  const calendarOnly = {...english("rest",3,"torino","roma"),otherRound:league,coverage_auto:false};
  const excluded = {...leader,id:"excluded",coverage_override:false};
  const board = coverBoard([leader,fixed,calendarOnly,excluded,{...leader}],local,now);
  assert.deepEqual(board.fixtures.map(m=>m.id),["leader","fixed","rest"]);
  assert.deepEqual(board.cards.map(m=>m.id),["leader","fixed"]);
  assert.deepEqual([...board.upcoming],["leader","fixed"]);
  assert.equal(followFixture(leader,now),true);
  assert.equal(followFixture(calendarOnly,now),false);
  assert.equal(followFixture(excluded,now),false);
  const playing = {...leader,status:"live",kickoff_at:new Date(now-15*60000).toISOString()};
  const live = coverBoard([playing,{...playing},calendarOnly],local,now);
  assert.deepEqual(live.live.map(m=>m.id),["leader"]);
  assert.deepEqual(live.cards.map(m=>m.id),["leader"]);
  const final = {...leader,status:"finished",kickoff_at:new Date(now-2*3600000).toISOString()};
  assert.deepEqual(coverBoard(nearbyCalendar([final],new Set(),now),local,now).cards,[final]);
});

test("Um direto inglês não anuncia jogos sem cobertura da mesma jornada", () => {
  const games = [
    {...english("pick",-1,"leeds-united","everton"),coverage_override:true,status:"live"},
    english("out",3,"hull-city","fulham"),
    english("auto",4,"arsenal","chelsea"),
  ];
  assert.deepEqual(coverBoard(games,local,now).cards.map(m=>m.id),["pick","auto"]);
  assert.equal(followFixture(games[1],now),false);
  assert.equal(followFixture(games[2],now),true);
});

test("O último final inglês continua na Hoje mesmo depois de recarregar a página",()=>{
  const final = {...english("pick",-2,"leeds-united","everton"),coverage_override:true,status:"finished"};
  const remaining = english("rest",25,"ipswich-town","hull-city");
  const boardAt = (at:number) => coverBoard(nearbyCalendar([final,remaining],new Set(),at),local,at);
  assert.deepEqual(boardAt(now).cards.map(m=>m.id),["pick"]);
  assert.deepEqual(boardAt(now+2*3600000+1).cards.map(m=>m.id),["pick"]);
  assert.deepEqual(boardAt(now+6*3600000).cards,[]);
});

test("Uma data só com jogos de calendário não esconde o próximo dia selecionado",()=>{
  const agenda=nearbyCalendar([
    english("próximo",46,"chelsea","leeds"),english("mais tarde",72,"chelsea","leeds"),
    english("sem cobertura",20,"leeds","fulham"),
    {...english("veto",16,"arsenal","chelsea"),coverage_override:false},
  ],new Set(),now);
  const board=coverBoard(agenda,local,now);
  assert.deepEqual(board.cards.map(m=>m.id),["próximo"]);
  assert.deepEqual(board.fixtures.map(m=>m.id),["próximo","sem cobertura"]);
  assert.equal(board.day,"2027-01-03");
});

test("O calendário partilhado retém finais da manhã e a barra ignora diretos futuros ou caducados",()=>{
  const day=nearbyCalendar([
    {...english("almoço",-6,"chelsea","leeds"),status:"finished"},
    {...english("ontem",-22,"arsenal","chelsea"),status:"finished"},
    {...english("caducado",-7,"arsenal","chelsea"),status:"live"},
    {...english("futuro",2,"arsenal","chelsea"),status:"live"},
  ],new Set(),now);
  assert.deepEqual(day.map(m=>m.id),["almoço"]);
  assert.deepEqual(coverBoard(day,local,now).cards,day);
});
