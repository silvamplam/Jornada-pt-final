import assert from "node:assert/strict";
import test from "node:test";
import { readLigaPage, runLigaAutomation } from "./liga-match-runner";

const fixture = {
  id:"ars-ip", competition_slug:"premier-league", season:"2026/27", round_no:19, matchday_id:"j19",
  home:"Arsenal", home_slug:"arsenal", away:"Ipswich", away_slug:"ipswich-town",
  kickoff_at:"2027-01-02T15:00:00Z", status:"scheduled", live_revision:7, coverage_override:null,
  home_score:null, away_score:null, live_started_at:null, live_base_minute:null, is_clock_running:false,
};
const at = (age:number) => new Date(Date.parse(fixture.kickoff_at)+age*60000);
const batch = "rpc/liga_desk_fixtures_v6";
const step = "rpc/league_live_step_v1";
const scorer = {name:"André Silva", minute:23, side:"home"};
function pages(team=fixture.home, state="STATUS_FIRST_HALF", clock="30'", named=true) {
  const league = {slug:"eng.1"};
  const status = {type:{name:state, completed:state==="STATUS_FULL_TIME"},displayClock:clock};
  const id="123456", date=fixture.kickoff_at;
  const goal = {team:{id:"11"}, clock:{displayValue:"23'"}, scoringPlay:true,scoreValue:1,
    athletesInvolved:[{displayName:scorer.name}]};
  const game = {id,season:{year:2026},status,date,competitions:[{
    id,date,status,details:named ? [goal] : [],competitors:[
      {homeAway:"away",score:"0",team:{id:"22",displayName:"Ipswich Town"}},
      {homeAway:"home",score:"1",team:{id:"11",displayName:team}}]
  }]};
  return async (url:string) => url.includes("/scoreboard?") ? JSON.stringify({leagues:[league],events:[game]})
    : url.includes("/summary?") ? JSON.stringify({header:{...game,league}}) : "";
}
function database(rows:object[], reply:object[]=[{live_revision:8}]) {
  const paths:string[] = [];
  const posted:Record<string,unknown>[] = [];
  const write = async<T>(path:string,init:RequestInit) => {
    paths.push(path);
    if (path===batch) return rows as T[];
    posted.push(JSON.parse(String(init.body)));
    return reply as T[];
  };
  return {paths,posted,write};
}

test("O lote v6 respeita as escolhas da Mesa antes de consultar as fontes",async()=>{
  const other = {...fixture, home:"Hull", home_slug:"hull-city"};
  const db = database([other, {...fixture,coverage_override:false},
    {...fixture,competition_slug:"liga-portugal",coverage_override:false},
    {...fixture,competition_slug:"liga-3",coverage_override:true},
    {...fixture,home_slug:null,coverage_override:true}, {...fixture,competition_slug:null}]);
  let reads = 0;
  const skipped = await runLigaAutomation(db.write,async()=>{reads++; return "";},at(30));
  assert.equal(skipped.consideredCount,0);
  assert.deepEqual(db.paths,[batch]);
  assert.equal(reads,0);
  const selected = database([{...other,coverage_override:true}]);
  await runLigaAutomation(selected.write,pages("Hull City"),at(30));
  assert.deepEqual(selected.paths,[batch,step]);
  assert.equal(selected.posted[0].p_home_slug,"hull-city");
});

test("A entrada do Brighton nos dois primeiros lugares ativa o direto salvo exclusão na Mesa",async()=>{
  const game = {...fixture,id:"bha-ip",home:"Brighton",home_slug:"brighton-hove-albion",coverage_auto:true};
  const db = database([game]);
  const result = await runLigaAutomation(db.write,pages("Brighton"),at(30));
  assert.equal(result.confirmed,1);
  assert.equal(result.domesticCount,0);
  assert.deepEqual(db.paths,[batch,step]);
  assert.equal(db.posted[0].p_id,game.id);
  const excluded = database([{...game,coverage_override:false}, {...game,id:"next",coverage_auto:false},
    {...game,id:"other",competition_slug:"liga-3"}]);
  let reads = 0;
  const skipped = await runLigaAutomation(excluded.write,async()=>{reads++; return "";},at(30));
  assert.equal(skipped.consideredCount,0);
  assert.equal(reads,0);
  assert.deepEqual(excluded.paths,[batch]);
});

test("O leitor da Liga aceita as fontes inglesas sem lhes atribuir o catálogo português",async t=>{
  const db = database([fixture]);
  const read = pages();
  const urls:string[]=[];
  t.mock.method(globalThis,"fetch",async (target:URL,init:RequestInit)=>{
    urls.push(target.href);
    assert.equal(init.redirect,"manual");
    assert.equal(init.cache,"no-store");
    return new Response(await read(target.href));
  });
  const result = await runLigaAutomation(db.write,readLigaPage,at(30),undefined,async()=>null);
  assert.deepEqual(urls,[
    "https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard?dates=20270102",
    "https://www.zerozero.pt/competicao/liga-inglesa?jornada_in=19",
    "https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/summary?event=123456",
  ]);
  assert.equal(result.confirmed,1);
  assert.equal(result.clocks,1);
  assert.deepEqual(db.paths,[batch,step]);
  assert.deepEqual(db.posted,[{
    p_id:fixture.id,p_league:"premier-league",p_kickoff:fixture.kickoff_at,p_version:7,p_home_slug:"arsenal",p_away_slug:"ipswich-town",
    p_phase:"live",p_minute:30,p_home:1,p_away:0,p_goals:[scorer],
  }]);
});

test("O segundo passo conserva a revisão e evita repetir uma escrita ou insistir após conflito",async()=>{
  for (const reply of [[],[{live_revision:8}]]) {
    const db = database([fixture],reply);
    const result = await runLigaAutomation(db.write,pages(),at(30),undefined,async()=>at(30.25));
    assert.deepEqual(db.paths,[batch,step]);
    assert.equal(result.clocks,reply.length);
    assert.equal(result.confirmed,reply.length+1);
  }
  const db = database([fixture]);
  let pass = 0;
  await runLigaAutomation(db.write,url=>pages("Arsenal",pass?"STATUS_HALFTIME":"STATUS_FIRST_HALF")(url),
    at(46),undefined,async()=>{pass++;return at(46.25);});
  assert.deepEqual(db.posted.map(p=>[p.p_phase,p.p_version]),[["live",7],["halftime",8]]);
});

test("Só envia alterações de fase, resultado, desvio de relógio ou marcadores validados em falta",async()=>{
  const current = {...fixture,status:"live",is_clock_running:true,live_base_minute:27,live_started_at:at(27).toISOString(),
    home_score:1,away_score:0,premier_goals:[scorer]};
  for (const named of [true,false]) {
    const db = database([current]);
    await runLigaAutomation(db.write,pages("Arsenal",undefined,"31'",named),at(30));
    assert.deepEqual(db.paths,[batch]);
  }
  const drift = database([current]);
  await runLigaAutomation(drift.write,pages("Arsenal",undefined,"32'"),at(30));
  assert.equal(drift.posted[0].p_minute,32);
  const late = database([{...current,premier_goals:[]}]);
  await runLigaAutomation(late.write,pages(),at(30));
  assert.deepEqual(late.posted[0].p_goals,[scorer]);
  const end = database([current]);
  await runLigaAutomation(end.write,pages("Arsenal","STATUS_FULL_TIME","FT",false),at(115));
  assert.equal(end.posted[0].p_phase,"finished");
  assert.deepEqual(end.posted[0].p_goals,[]);
});

test("Uma falha de escrita inglesa não impede a atualização portuguesa no mesmo ciclo",async()=>{
  const pt = {...fixture,id:"sc-vsc",competition_slug:"liga-portugal",home:"Santa Clara",away:"Vitória SC",
    home_slug:"santa-clara", away_slug:"vitoria-sc"};
  const paths:string[]=[];
  const data = [
    '<a href="/vsports/competicao/i-liga/31/">Liga</a>',
    '<select><option value="/liga/competicao/i-liga/31/jornadas">2026/27</option></select>',
    '<a href="/liga/competicao/i-liga/31/jornadas/4118">19</a>',
    '<div class="gameDay"><a href="/liga/jogo/i-liga/santa-clara-vitoria-sc/30480"><div class="gameMatch"><div class="homeTeam"><p>Santa Clara</p></div><div class="awayTeam"><p>Vitória SC</p></div><div class="gameTime"><h4>0-0</h4></div><div class="gameInfo">LIVE</div></div></a></div>',
  ];
  const ptBoard = JSON.stringify({leagues:[{slug:"por.1"}],events:[{season:{year:2026},date:pt.kickoff_at,
    status:{type:{name:"STATUS_FIRST_HALF"},displayClock:"30'"},
    competitions:[{competitors:[{homeAway:"home",team:{displayName:pt.home},score:"0"},
      {homeAway:"away",team:{displayName:pt.away},score:"0"}]}]}]});
  const result = await runLigaAutomation(async<T>(path:string)=>{
    paths.push(path);
    if (path===batch) return [fixture,pt] as T[];
    if (path===step) throw new Error("Conflito de teste");
    return [{live_revision:8}] as T[];
  }, async url=>url.startsWith("https://vsports.pt/") ? data.shift()! : url.includes("/por.1/") ? ptBoard : pages()(url),at(30));
  assert.equal(paths.length,3);
  assert.ok(paths.includes(step));
  assert.ok(paths.some(p=>p.includes("id=eq.sc-vsc")));
  assert.equal(result.failedCount,1);
  assert.equal(result.clocks,1);
  assert.equal(result.confirmed,2);
});
