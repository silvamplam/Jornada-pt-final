import { strict as assert } from "node:assert";
import test from "node:test";
import { coverBoard, followFixture, isRoundGame, withAnnouncements, type CalendarMatch } from "./public-cover";
import { announcementCalls, fixtureForStory } from "./public-announcement-opening";
import { openingScore } from "./public-opening-score";
import { mergePublicMatchStripLiveUpdates, publicLiveMatchIds } from "./public-match-strip-live-refresh";

const now = Date.parse("2027-01-01T19:00Z");
const here = { slug:"liga-portugal", number:16, dates:"", href:"/jornadas/16" };
const domestic:CalendarMatch = {
  id:"10000000-0000-4000-8000-000000000001", matchdayNumber:16, status:"finished",
  scheduled_date:"2027-01-01", kickoff_at:"2027-01-01T15:00Z", homeTeam:{name:"Casa Pia"},awayTeam:{name:"Benfica"},
};
const cup:CalendarMatch = {
  id:"10000000-0000-4000-8000-000000000002", matchdayNumber:null, status:"live",
  scheduled_date:"2027-01-01", kickoff_at:"2027-01-01T18:35Z", homeTeam:{name:"Torreense"},awayTeam:{name:"Roma"},
  home_score:1, away_score:0, minute:25, live_revision:2, live_base_minute:null, is_clock_running:false, live_started_at:null,
  announcement:{competition:"Liga Europa",leagues:["liga-portugal-2","serie-a"],dayId:null},
};
const nations:CalendarMatch = {
  ...cup,id:"10000000-0000-4000-8000-000000000003",status:"scheduled",kickoff_at:"2027-01-01T21:00Z",
  homeTeam:{name:"Portugal"},awayTeam:{name:"França"},home_score:null,away_score:null,
  announcement:{competition:"Liga das Nações",leagues:["liga-portugal","ligue-1"],dayId:null},
};
const href = "/noticias/torreense-roma";
const story = {linkUrl:href, label:"Direto | Torreense–Roma", title:"Torreense adianta-se",imageUrl:"foto"};
const reports = {[cup.id]:href};

test("Dois países, um único direto e nenhum efeito nas rotinas da liga", () => {
  const games = [nations,cup,domestic];
  const board = coverBoard(games,here,now);
  assert.deepEqual(board.cards.map(g=>g.id), [domestic.id,cup.id,nations.id]);
  assert.deepEqual([board.before,board.live.length,board.after],[1,1,1]);
  assert.deepEqual(board.live[0].countries,["Portugal","Itália"]);
  assert.equal(board.live[0].league,"Liga Europa");
  assert.equal(board.live[0].href,"#jogo-"+cup.id);
  assert.deepEqual(games.filter(isRoundGame),[domestic]);
  assert.equal(publicLiveMatchIds(games,now),cup.id);
  assert.equal(followFixture({...cup,status:"scheduled"},now),false);
  assert.equal(withAnnouncements([domestic],[cup,cup]).length,2);
  assert.equal(coverBoard([domestic,nations],here,now).live.length,0);
});

test("As jornadas conservam todos os cartões, mesmo com mais de nove jogos", () => {
  const league = Array.from({length:10},(_,i)=>({...domestic,id:String(i)}));
  const {cards} = coverBoard([...league,cup,nations],here,now);
  assert.equal(cards.length,12);
  assert.deepEqual(cards.filter(isRoundGame),league);
  const alsoLive = {...domestic,status:"live",kickoff_at:cup.kickoff_at};
  assert.equal(coverBoard([cup,alsoLive],here,now).live.length,2);
});

test("Uma eliminatória e um jogo da liga entre os mesmos clubes exigem identificação inequívoca", () => {
  const same = {...domestic,homeTeam:cup.homeTeam,awayTeam:cup.awayTeam};
  const pool = [same,cup];
  assert.equal(fixtureForStory(story,pool,{}),null);
  assert.equal(fixtureForStory(story,pool,reports)?.id,cup.id);
  assert.equal(fixtureForStory({...story,label:"Europa"},pool,reports)?.id,cup.id);
  assert.equal(fixtureForStory({label:"Mercado | Torreense"},[cup],{}),null);
  assert.equal(fixtureForStory(story,pool,{...reports,[same.id]:href}),null);
  assert.equal(fixtureForStory({label:"Onzes | Portugal–França"},[nations],{})?.lineups,true);
});

test("A peça em fotografia não se repete. A outra liga pode promover a mesma ligação", () => {
  const [placed] = announcementCalls([cup],[cup],reports,[{item:story}],[]);
  assert.equal(placed.onPhoto,true);
  assert.equal(placed.title,undefined);
  assert.equal(placed.imageUrl,undefined);
  const [external] = announcementCalls([cup],[cup],reports,[],[{item:story}]);
  assert.equal(external.href,href);
  assert.equal(external.title,story.title);
  assert.equal(external.imageUrl,story.imageUrl);
  const [unlinked] = announcementCalls([cup],[cup],{},[],[{item:{...story,linkUrl:undefined}}]);
  assert.equal(unlinked.title,undefined);
  assert.equal(unlinked.imageUrl,undefined);
  const [unsafe] = announcementCalls([cup],[cup],{},[],[{item:{...story,linkUrl:"https://fora.invalid"}}]);
  assert.equal(unsafe.href,undefined);
  assert.equal(unsafe.title,undefined);
});

test("A escolha manual dos clubes limita o artigo e mantém o anúncio do jogo", () => {
  for (const clubIds of [[], ["roma"], ["torreense","roma"]]) {
    const [call] = announcementCalls([cup],[cup],reports,[],[{item:{...story,clubIds}}],new Set(["torreense"]));
    assert.equal(call.id,cup.id);
    assert.equal(call.imageUrl,clubIds.includes("torreense") ? story.imageUrl : undefined);
    assert.equal(call.title,clubIds.includes("torreense") ? story.title : undefined);
  }
});

test("Correção de golo, intervalo e final alteram simultaneamente a barra e o placard", () => {
  const fixture = fixtureForStory(story,[cup],reports)!;
  let games = [cup];
  for (const [i,status] of ["live","halftime","finished"].entries()) {
    games = mergePublicMatchStripLiveUpdates(games,[{...cup,status,live_revision:3+i,home_score:0}]);
    const board = coverBoard(games,here,now);
    assert.equal(board.cards[0].home_score,0);
    assert.equal(board.cards[0].announcement?.competition,"Liga Europa");
    const picture = openingScore(fixture,games[0],new Date(now));
    if (status==="finished") { assert.equal(picture,null); assert.equal(board.live.length,0); }
    else { assert.equal(picture?.home,0); assert.equal(picture?.phase,status); assert.equal(board.live.length,1); }
  }
});
