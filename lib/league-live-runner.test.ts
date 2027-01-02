import assert from "node:assert/strict";
import test from "node:test";
import { runLigaAutomation } from "./liga-match-runner";

const batch = "rpc/liga_desk_fixtures_v6";
const step = "rpc/league_live_step_v1";
const kickoff = "2027-01-02T15:00:00Z";
const at = (age:number) => new Date(Date.parse(kickoff)+age*60_000);
function fixture(id:string, competition_slug:string, home:string, home_slug:string, away:string, away_slug:string) {
  return {id, competition_slug, season:"2026/27", round_no:16, matchday_id:"j16", home, home_slug, away, away_slug,
    kickoff_at:kickoff, status:"scheduled", live_revision:7, coverage_override:null, coverage_auto:null,
    home_score:null, away_score:null, live_started_at:null, live_base_minute:null, is_clock_running:false};
}
const england = fixture("eng","premier-league","Arsenal","arsenal","Chelsea","chelsea");
const spain = fixture("esp","la-liga","Real Madrid","real-madrid","Barcelona","fc-barcelona");
const italy = fixture("ita","serie-a","Juventus","juventus","Fiorentina","fiorentina");
const germany = fixture("ger","bundesliga","Borussia Dortmund","borussia-dortmund","Bayern Munich","bayern-munchen");
const france = fixture("fra","ligue-1","Paris Saint-Germain","paris-saint-germain","Lille","lille");
const extra = fixture("ita2","serie-a","Lazio","lazio","Napoli","napoli");
const leagues = [england,spain,italy,germany,france];
const providers = ["eng.1","esp.1","ita.1","ger.1","fra.1"];

function database(rows:object[], fail?:string, stale?:string) {
  const paths:string[] = [];
  const posted:Record<string,unknown>[] = [];
  const write = async<T>(path:string,init:RequestInit) => {
    paths.push(path);
    if (path===batch) return rows as T[];
    const body = JSON.parse(String(init.body));
    posted.push(body);
    if (body.p_id===fail) throw new Error("Falha simulada");
    return (body.p_id===stale ? [] : [{live_revision:8}]) as T[];
  };
  return {write,paths,posted};
}

function event(match:typeof spain, id:string, finished:boolean) {
  const status = finished ? {type:{name:"STATUS_FULL_TIME",completed:true},displayClock:"FT"}
    : {type:{name:"STATUS_FIRST_HALF"},displayClock:"30'"};
  const details = [{team:{id:"22"},clock:{displayValue:"19'"},scoringPlay:true,scoreValue:1,
    athletesInvolved:[{displayName:"André Silva"}]}];
  return {id,date:kickoff,season:{year:2026},status,competitions:[{id,date:kickoff,status,details,competitors:[
    {homeAway:"home",score:"0",team:{id:"11",displayName:match.home}},
    {homeAway:"away",score:"1",team:{id:"22",displayName:match.away}},
  ]}]};
}

// Each provider has its own day board. All other documents are simulated too.
function sources(round="", finished=false) {
  const calls:string[] = [];
  const read = async(url:string) => {
    calls.push(url);
    const parsed = new URL(url);
    if (parsed.hostname==="www.zerozero.pt") return round;
    const slug = parsed.pathname.split("/").at(-2)!;
    const i = providers.indexOf(slug);
    if (i<0) return "";
    const events = [event(leagues[i],String(10000+i),finished)];
    if (slug==="ita.1") events.push(event(extra,"20000",finished));
    if (parsed.pathname.endsWith("/scoreboard")) return JSON.stringify({leagues:[{slug}],events});
    const game = events.find(e=>e.id===parsed.searchParams.get("event"));
    return JSON.stringify({header:{...game,league:{slug}}});
  };
  return {calls,read};
}

test("Cinco ligas no mesmo ciclo preservam a competição, o relógio e o autor do golo",async()=>{
  const db = database(leagues);
  const feed = sources();
  const result = await runLigaAutomation(db.write,feed.read,at(30));
  assert.equal(result.domesticCount,0);
  assert.equal(result.confirmed,5);
  assert.equal(result.clocks,5);
  assert.equal(result.failedCount,0);
  assert.deepEqual(db.paths,[batch,...leagues.map(()=>step)]);
  for (const [i,m] of leagues.entries()) {
    assert.ok(feed.calls.some(url=>url.endsWith("/"+providers[i]+"/scoreboard?dates=20270102")));
    assert.deepEqual(db.posted.find(p=>p.p_id===m.id),{
      p_id:m.id,p_league:m.competition_slug,p_version:7,p_kickoff:kickoff,p_home_slug:m.home_slug,p_away_slug:m.away_slug,
      p_phase:"live",p_minute:30,p_home:0,p_away:1,p_goals:[{name:"André Silva",minute:19,side:"away"}],
    });
  }
});

test("A Mesa pode excluir qualquer liga ou incluir um jogo fora das escolhas automáticas",async()=>{
  const excluded = database([...leagues.map(m=>({...m,coverage_auto:true,coverage_override:false})),
    extra,{...spain,id:"invalid",home_slug:null,coverage_override:true},
    {...france,id:"unknown",competition_slug:"outra-liga",coverage_override:true}]);
  const feed = sources();
  const result = await runLigaAutomation(excluded.write,feed.read,at(30));
  assert.equal(result.consideredCount,0);
  assert.deepEqual(feed.calls,[]);
  assert.deepEqual(excluded.paths,[batch]);
  for (const selection of [{coverage_auto:true},{coverage_auto:false,coverage_override:true}]) {
    const db = database([italy,{...extra,...selection}]);
    const source = sources();
    const selected = await runLigaAutomation(db.write,source.read,at(30));
    assert.equal(selected.clocks,2);
    assert.deepEqual(db.posted.map(p=>p.p_id).sort(),[italy.id,extra.id]);
    assert.equal(source.calls.filter(url=>url.includes("/scoreboard?")).length,1);
    assert.equal(source.calls.filter(url=>url.includes("zerozero.pt/")).length,1);
  }
});

test("Uma divergência no resultado espanhol bloqueia esse jogo sem desempate da mesma fonte",async()=>{
  const feed = sources(`<title>La Liga 2026/27</title><div class="round"><h3>Jornada 16</h3></div>
    <table><tr><td class="text"><a href="/equipa/casa">Real Madrid</a></td>
    <td class="result_live" id="tdl_77"><a href="/live-ao-minuto/2027-01-02-jogo/77"><span class="live_ml">1-1</span></a></td>
    <td class="zzlive_min">30'</td><td class="text"><a href="/equipa/fora">Barcelona</a></td></tr></table>`);
  const db = database([spain,germany]);
  const result = await runLigaAutomation(db.write,feed.read,at(30));
  assert.ok(feed.calls.some(url=>url.includes("/esp.1/scoreboard?")));
  assert.ok(!feed.calls.some(url=>url.includes("/esp.1/summary?")));
  assert.equal(result.confirmed,1);
  assert.deepEqual(db.posted.map(p=>p.p_id),[germany.id]);
});

test("Uma falha de escrita e uma revisão desatualizada não bloqueiam as restantes ligas",async()=>{
  const db = database([spain,france,italy],spain.id,france.id);
  const result = await runLigaAutomation(db.write,sources().read,at(30),undefined,async()=>at(30.25));
  assert.equal(result.failedCount,1);
  assert.equal(result.clocks,1);
  assert.equal(result.confirmed,4);
  assert.deepEqual(db.posted.map(p=>p.p_id).sort(),[spain.id,france.id,italy.id]);
});

test("Uma fonte indisponível e documentos de outra competição não contaminam o direto francês",async()=>{
  const db = database([spain,germany,italy,france]);
  const feed = sources();
  const result = await runLigaAutomation(db.write,async url=>{
    if (url.includes("/ita.1/")) throw new Error("Fonte indisponível");
    const raw = await feed.read(url);
    if (url.includes("/esp.1/scoreboard?")) return raw.replace("esp.1","eng.1");
    if (url.includes("/ger.1/summary?")) return raw.replace("ger.1","eng.1");
    return raw;
  },at(30));
  assert.equal(result.confirmed,1);
  assert.deepEqual(db.posted.map(p=>p.p_id),[france.id]);
});

test("Um final confirmado fecha só o direto, sem iniciar a rotina editorial portuguesa",async()=>{
  const db = database([france,germany]);
  const feed = sources("",true);
  const result = await runLigaAutomation(db.write,async url=>{
    const raw = await feed.read(url);
    if (!url.includes("/fra.1/scoreboard?")) return raw;
    const board = JSON.parse(raw);
    board.events[0].competitions[0].details = [];
    return JSON.stringify(board);
  },at(110));
  assert.equal(result.clocks,2);
  assert.deepEqual(db.paths,[batch,step,step]);
  for (const posted of db.posted) {
    assert.equal(posted.p_phase,"finished");
    assert.equal(posted.p_minute,90);
    assert.equal(posted.p_away,1);
    if (posted.p_id===france.id) assert.deepEqual(posted.p_goals,[]);
  }
});

test("Uma jornada lenta não atrasa a gravação já confirmada de outro campeonato",async()=>{
  const db = database([spain,france]);
  const feed = sources();
  let unblock!:()=>void;
  const waiting = new Promise<void>(resolve=>{unblock=resolve;});
  let first = "";
  const result = runLigaAutomation(async<T>(path:string,init:RequestInit)=>{
    if (path===step && !first) {
      first=JSON.parse(String(init.body)).p_league;
      unblock();
    }
    return db.write<T>(path,init);
  },async url=>{
    if (url.includes("/esp.1/scoreboard")) await waiting;
    return feed.read(url);
  },at(30));
  const timeout = setTimeout(()=>unblock(),2000);
  try {
    assert.equal((await result).clocks,2);
    assert.equal(first,"ligue-1");
  } finally { clearTimeout(timeout); }
});
