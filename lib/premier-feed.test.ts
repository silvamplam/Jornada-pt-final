import test from "node:test";
import assert from "node:assert/strict";
import { dailyReports } from "./liga-match-automation";
import { premierReports, type PremierFixture } from "./premier-feed";

const match:PremierFixture = {
  id:"a", season:"2026/27", round_no:19, kickoff_at:"2027-01-02T15:00:00Z",
  home:"Arsenal", away:"Ipswich", home_slug:"arsenal", away_slug:"ipswich-town",
  status:"scheduled", home_score:null, away_score:null, minute:null, is_clock_running:false, live_base_minute:null
};
const at = (age:number,m=match)=>new Date(Date.parse(m.kickoff_at)+age*60000);
const league = {slug:"eng.1"};
const goal = {team:{id:"11"}, clock:{displayValue:"23'"}, scoringPlay:true,scoreValue:1,
  athletesInvolved:[{displayName:"André Silva"}]};
function event(m=match, home="Arsenal", away="Ipswich Town", id="123456", state="STATUS_FIRST_HALF", clock="30'") {
  const status = {type:{name:state, completed:state==="STATUS_FULL_TIME"},displayClock:clock};
  return {id,season:{year:2026},status,date:m.kickoff_at,competitions:[{
    id,date:m.kickoff_at,status,details:[goal],competitors:[
      {homeAway:"away",score:"0",team:{id:"22",displayName:away}},
      {homeAway:"home",score:"1",team:{id:"11",displayName:home}}]
  }]};
}
const board = (...events:ReturnType<typeof event>[])=>JSON.stringify({leagues:[league],events});
const summary = (e=event())=>JSON.stringify({header:{...e,league}});
function zz(home="Arsenal",away="Ipswich Town",time="30'",score="1-0",date="2027-01-02",id=7) {
  const final=time==="FT";
  return '<title>Premier League 2026/27</title><div class="round"><h3>Jornada 19</h3></div>'
    + '<table><tr><td class="text"><a href="/equipa/casa">'+home+'</a></td><td class="result'+(final?"":"_live")+'" id="tdl_'+id+'">'
    + '<a href="/'+(final?"jogo":"live-ao-minuto")+'/'+date+'-match/'+id+'"><span class="live_ml">'+score+'</span></a></td>'
    + '<td class="zzlive_min">'+time+'</td><td class="text"><a href="/equipa/fora">'+away+'</a></td></tr></table>';
}
function read(scores=board(event()),round=zz(),centre="",calls:string[]=[]) {
  return async(url:string)=>{
    calls.push(url);
    return url.includes("/scoreboard?")?scores:url.includes("/summary?")?centre:round;
  };
}

test("A Premier League e a 1ª Liga reutilizam o leitor sem misturar competições", async ()=>{
  assert.equal(dailyReports(board(event()),match.season).size,0);
  const an = await premierReports([match],at(30),read());
  assert.equal(an.get("a")?.confirmation,"zerozero");
  assert.equal(an.get("a")?.goals?.[0].player,"André Silva");
  assert.equal(an.get("a")?.minute,30);
  assert.equal(an.get("a")?.phase,"live");
  assert.equal(an.get("a")?.feed?.event,"123456");
  for (const raw of [board(event()).replace("eng.1","por.1"),board(event()).replace("2026","2025"),
    board(event(match,"Ipswich Town","Arsenal")), board(event(),event()),board(event()).replace("15:00","14:59"),"err"]) {
    assert.equal((await premierReports([match],at(30),read(raw))).size,0);
  }
});

test("Duas consultas por jornada e dia, mesmo com vários jogos e clubes promovidos", async ()=>{
  const pairs=[["brighton-hove-albion","manchester-united","Brighton & Hove Albion","Manchester United","Brighton","Man Utd"],
    ["manchester-city","tottenham-hotspur","Manchester City","Tottenham Hotspur","M. City","Tottenham"],
    ["newcastle-united","chelsea","Newcastle United","Chelsea","Newcastle","Chelsea"],
    ["hull-city","coventry-city","Hull City","Coventry City","Hull","Coventry"],
    ["nottingham-forest","bournemouth","Nottingham Forest","AFC Bournemouth","Nott'm Forest","Bournemouth"]];
  const games=pairs.map(([home_slug,away_slug],i)=>({...match,home_slug,away_slug,id:String(i)}));
  const calls:string[]=[];
  const data=board(...pairs.map((p,i)=>event(match,p[2],p[3],String(20000+i))));
  const html=pairs.map((p,i)=>zz(p[4],p[5],"29'","1-0","2027-01-02",i+100)).join("");
  assert.equal((await premierReports(games,at(30),read(data,html,"",calls))).size,pairs.length);
  assert.equal(calls.length,2);
  assert.match(calls[0],/eng\.1\/scoreboard\?dates=20270102$/);
  assert.match(calls[1],/liga-inglesa\?jornada_in=19$/);
});

test("Fora da janela ou com o relógio parado manualmente não consulta as fontes",async()=>{
  const calls:string[]=[];
  const reader=read(undefined,undefined,undefined,calls);
  for (const age of [-1,301]) assert.equal((await premierReports([match],at(age),reader)).size,0);
  for (const status of ["finished","live"] as const) {
    assert.equal((await premierReports([{...match,status}],at(30),reader)).size,0);
  }
  assert.equal(calls.length,0);
});

test("Não regride no marcador, não infere o apito e não desempata divergências com outra resposta da ESPN",async()=>{
  const calls:string[]=[];
  for(const other of [zz(undefined,undefined,"30'","1-1"),zz()+zz(),zz(undefined,undefined,"40'"),zz(undefined,undefined,"HT"),
    zz(undefined,undefined,"30'","1-0","2027-01-03")]){
    assert.equal((await premierReports([match],at(30),read(board(event()),other,summary(),calls))).size,0);
  }
  assert.equal(calls.filter(s=>s.includes("summary")).length,0);
  const live:PremierFixture={...match,status:"live",is_clock_running:true,home_score:2,away_score:0,minute:29};
  assert.equal((await premierReports([live],at(30),read())).size,0);
  assert.equal((await premierReports([match],at(4),read())).size,0);
  for(const state of ["STATUS_SCHEDULED","STATUS_POSTPONED","STATUS_DELAYED","STATUS_SUSPENDED","STATUS_CANCELED"]) {
    assert.equal((await premierReports([match],at(30),read(board(event(match,undefined,undefined,undefined,state))))).size,0);
  }
});

test("Confirma o intervalo, o recomeço e o apito final, mesmo quando faltam nomes",async()=>{
  const half=event(match,undefined,undefined,undefined,"STATUS_HALFTIME","HT");
  const second=event(match,undefined,undefined,undefined,"STATUS_SECOND_HALF","46'");
  const full=event(match,undefined,undefined,undefined,"STATUS_FULL_TIME","FT");
  full.competitions[0].details=[];
  const status=async(e:ReturnType<typeof event>,label:string,age:number,m=match)=>
    (await premierReports([m],at(age),read(board(e),zz(undefined,undefined,label)))).get("a");
  assert.equal((await status(half,"HT",46))?.phase,"halftime");
  assert.equal(await status(half,"HT",36),undefined);
  assert.equal(await status(event(),"30'",48,{...match,status:"halftime"}),undefined);
  assert.equal((await status(second,"46'",62,{...match,status:"halftime"}))?.phase,"live");
  assert.equal(await status(full,"FT",75),undefined);
  const end=await status(full,"FT",110);
  assert.equal(end?.phase,"finished");
  assert.equal(end?.goals,undefined);
});

test("Em falta do Zerozero a ficha de jogo da ESPN tem de coincidir nos dois IDs, data, estado e resultado",async()=>{
  const calls:string[]=[];
  const check=async(raw:string)=>(await premierReports([match],at(30),read(board(event()),"",raw,calls))).get("a");
  assert.equal((await check(summary()))?.confirmation,"espn-summary");
  assert.match(calls[2],/summary\?event=123456$/);
  for(const raw of ["",summary().replace("123456","123455"),summary().replaceAll("22","44"),
    summary().replace("eng.1","esp.1"),summary().replaceAll("15:00","19:00"),summary().replace('"score":"0"','"score":"1"')]) {
    assert.equal(await check(raw),undefined);
  }
});
