import test from "node:test";
import assert from "node:assert/strict";
import {confirmedPeriod} from "./liga-live-confirmation";
import {runLigaAutomation} from "./liga-match-runner";
import type {Fixture,Report} from "./liga-match-automation";

const m:Fixture={competition_slug:"liga-portugal",home:"FC Famalicão",away:"FC Porto",kickoff_at:"2026-12-21T20:45:00Z",
  season:"2026/27",round_no:15,status:"live",home_score:0,away_score:0,id:"fixture",matchday_id:"m",
  minute:17,live_started_at:"2026-12-21T20:50:24Z",live_base_minute:2,live_revision:1,is_clock_running:true};
const link="/jogos-em-direto/128/famalicao-vs-fc-porto";
const card='<article class="liveMatch"><h2><a href="'+link+'">Jogo</a></h2></article>';
const now=new Date("2026-12-21T21:05:10Z");
const goal={minute:15,added:0,player:"Samu Aghehowa",side:"away" as const,penalty:false};
const r:Report={home:0,away:1,phase:"live",date:"2026-12-21",minute:17,added:false,
  feed:{kickoff:Date.parse(m.kickoff_at),event:"100022",home:"44",away:"88",goals:[goal]}};
const game={matchId:128,date:"2026-12-21T20:45:00",tournament:{name:"Liga Portugal Betclic"},
  round:{name:"15"},season:{name:"2026/2027"},period:6,minutes:16,currentPeriodStart:"2026-12-21T20:48:42",
  homeTeam:{name:"Famalicão",id:12,goals:0},awayTeam:{name:"Porto",id:14,goals:1,startingEleven:[{id:47,name:"Samu"}],bench:[]},
  events:[{eventType:0,eventPeriod:6,minute:1,text:"Começo da primeira parte."},
    {eventType:1,eventPeriod:6,minute:15,teamId:14,playerId:47,goal:{playerId:47,playerName:"Samu",goalType:0}}]};
const sheet=(x:unknown)=>'<link rel="canonical" href="https://www.record.pt'+link+'/direto"><script>matchJson: '+
  JSON.stringify(x)+",\nmenu: 'direto'</script>";
const pages=(data:string,home=card)=>async(url:string)=>url.endsWith("/direto")?data:home;

test("um nome curto exige a ficha inequívoca, o ID do jogador, a equipa, o minuto e o resultado",async()=>{
  const s=sheet(game);
  assert.equal((await confirmedPeriod(m,r,now,pages(s)))?.at,Date.parse("2026-12-21T20:48:42Z"));
  for (const bad of [s+s,s.replace('"matchId":128','"matchId":127'),s.replace('20:45','20:46'),
    s.replace('2026/2027','2025/2026'),s.replace('Betclic','Taça'),s.replace('"name":"15"','"name":"16"'),
    s.replace('"playerId":47','"playerId":48'),s.replace('"teamId":14','"teamId":12'),s.replace('"goals":1','"goals":0'),
    s.replace('"bench":[]','"bench":[{"id":99,"name":"Samu"}]'),s.replace('"minute":15','"minute":14'),
    s.replace('Começo','Fim'),s.replace('20:48:42','20:55:42'),s.replace('Porto','Braga')])
    assert.equal(await confirmedPeriod(m,r,now,pages(bad)),null);
  assert.equal(await confirmedPeriod(m,r,now,pages(s,card+card.replace("/128/","/999/"))),null);
  assert.equal(await confirmedPeriod(m,{...r,away:0},now,pages(s)),null);
});

test("o início confirmado no relvado e um golo podem avançar com o catálogo ainda atrasado",async()=>{
  for (const kickoff of [true,false]) {
    const current=kickoff?{...m,status:"scheduled",home_score:null,away_score:null,is_clock_running:false}:m;
    const source=kickoff?{...game,minutes:1,awayTeam:{...game.awayTeam,goals:0},events:game.events.slice(0,1)}:game;
    const date=kickoff?new Date("2026-12-21T20:49:01Z"):now;
    const board=JSON.stringify({leagues:[{slug:"por.1"}],events:[{id:"100022",date:m.kickoff_at,season:{year:2026},
      status:{type:{name:"STATUS_FIRST_HALF"},period:1,displayClock:kickoff?"1'":"17'"},
      competitions:[{id:"100022",competitors:[{homeAway:"home",score:"0",team:{id:"44",displayName:m.home}},
        {homeAway:"away",score:kickoff?"0":"1",team:{id:"88",displayName:m.away}}],
      details:kickoff?[]:[{scoringPlay:true,scoreValue:1,team:{id:"88"},clock:{displayValue:"15'"},
        athletesInvolved:[{displayName:"Samu Aghehowa"}]}]}]}]});
    let change:Record<string,string>|null=null;
    const result=await runLigaAutomation(async<T>(path:string,init:RequestInit)=>{
      if(path.includes("fixtures")) return [current] as T[];
      change=JSON.parse(String(init.body));
      return [{live_revision:2}] as T[];
    },async url=>{
      if(url.includes("scoreboard"))return board;
      if(url.includes("record.pt"))return pages(sheet(source))(url);
      if(!kickoff && url==="https://vsports.pt/")return '<a href="/vsports/competicao/i-liga/31/">Liga</a>';
      if(url.endsWith("/31/"))return '<select><option value="/liga/competicao/i-liga/31/jornadas">2026/27</option></select>';
      if(url.endsWith("/jornadas"))return '<a href="/liga/competicao/i-liga/31/jornadas/4118">15</a>';
      if(url.endsWith("/4118"))return '<div class="gameDay"><a href="/liga/jogo/i-liga/famalicao-porto/21000"><div class="gameMatch"><div class="homeTeam"><p>Famalicão</p></div><div class="awayTeam"><p>Porto</p></div><div class="gameTime"><h4>0-0</h4></div><div class="gameInfo">LIVE</div></div></a></div>';
      return "";
    },date);
    assert.equal(result.clocks,1);
    assert.ok(change);
    assert.equal(Reflect.get(change,"away_score"),kickoff?0:1);
    if(kickoff)assert.equal(Reflect.get(change,"live_started_at"),"2026-12-21T20:48:42.000Z");
  }
});

test("a bicicleta exige o relato do golo certo e a confirmação do marcador na ficha",async()=>{
  const {bicycleGoals}=await import("./liga-live-confirmation");
  const source=sheet({...game,events:[game.events[0],{...game.events[1],text:"Samu marca de bicicleta!"}]});
  const proof=(html:string)=>bicycleGoals(m,r,[0],pages(html));
  assert.deepEqual([...(await proof(source))],[0]);
  const expanded=source.replace('"playerName":"Samu"','"playerName":"Samu Aghehowa"');
  assert.deepEqual([...(await proof(expanded))],[0]);
  assert.ok(await confirmedPeriod(m,r,now,pages(expanded)));
  for (const bad of [expanded.replace("Samu Aghehowa","Samu Outro"),
    expanded.replace('"id":47','"id":49'),source.replace("marca","não marca"),source.replace("Samu marca","Outro marca"),
    source.replace("de bicicleta","de primeira"),source.replace('"minute":15','"minute":14'),
    source.replace('"playerId":47','"playerId":99'),source.replace('"teamId":14','"teamId":12'),
    source.replace('"goals":1','"goals":0'),source.replace('20:45','20:46'),source.replace("Porto","Benfica")])
    assert.equal((await proof(bad)).size,0);
});

test("confirma os descontos e o apito para o intervalo quando a lista de resultados se atrasa",async()=>{
  const at=new Date("2026-12-21T21:35:40Z");
  const incident={...game.events[1],minute:45,extraTimeMinute:2};
  const source={...game,minutes:45,extraTimeMinutes:2,events:[game.events[0],incident]};
  const added={...r,minute:45,added:true,feed:{...r.feed!,goals:[{...goal,minute:45,added:2}]}};
  assert.ok(await confirmedPeriod(m,added,at,pages(sheet(source))));
  assert.equal(await confirmedPeriod(m,added,at,pages(sheet({...source,extraTimeMinutes:0}))),null);
  assert.equal(await confirmedPeriod(m,added,at,pages(sheet({...source,events:[game.events[0],{...incident,extraTimeMinute:1}]}))),null);
  const half={...added,added:false,phase:"halftime" as const};
  const end={eventType:5,eventPeriod:31,minute:45,text:"Final primeira parte, Famalicão 0, FC Porto 1."};
  const pause={...source,extraTimeMinutes:null,period:31,currentPeriodStart:"2026-12-21T21:36:38",events:[...source.events,end]};
  const later=new Date("2026-12-21T21:37:05Z");
  assert.ok(await confirmedPeriod(m,half,later,pages(sheet(pause))));
  assert.equal(await confirmedPeriod(m,half,at,pages(sheet(pause))),null);
  for (const wrong of [source,{...pause,events:source.events},{...pause,period:7},{...pause,minutes:44},
    {...pause,events:[...source.events,{...end,text:"Final primeira parte, Famalicão 1, FC Porto 1."}]}])
    assert.equal(await confirmedPeriod(m,half,later,pages(sheet(wrong))),null);
});

test("o VSPORTS pode adiantar-se à lista diária com confirmação do lance completo e sem uma revisão em curso",async()=>{
  const {confirmedAdvance}=await import("./liga-live-confirmation");
  const {clockChange,key}=await import("./liga-match-automation");
  const {firstGoalCopy}=await import("./liga-match-report");
  const early={...r,away:0,feed:{...r.feed!,goals:[]}};
  const b={home:0,away:1,live:true,url:null};
  const source=sheet(game);
  const ahead=await confirmedAdvance(m,early,b,now,pages(source));
  assert.ok(ahead);
  assert.equal(ahead.feed,undefined);
  assert.match(firstGoalCopy(m,ahead)!.title!,/Samu põe o Porto em vantagem/);
  const id=key(m.home,m.away);
  const change=clockChange(m,new Map([[id,ahead]]),new Map([[id,b]]),now);
  assert.equal(change?.away_score,1);
  for (const bad of [source.replace('"minute":15','"minute":9'),source.replace('"period":6','"period":7'),
    source.replace('"goals":1','"goals":0'),source.replace('"teamId":14','"teamId":12'),
    sheet({...game,events:[...game.events,game.events[1]]}),
    sheet({...game,events:[...game.events,{eventType:7,eventPeriod:6,minute:16,text:"VAR em análise"}]}),
    sheet({...game,events:[game.events[0],{...game.events[1],text:"Golo anulado por fora de jogo"}]})]) {
    assert.equal(await confirmedAdvance(m,early,b,now,pages(bad)),null);
  }
  for(const board of [{...b,live:false},{...b,away:0},{...b,away:2},{...b,home:1,away:0}])
    assert.equal(await confirmedAdvance(m,early,board,now,pages(source)),null);
  assert.equal(await confirmedAdvance({...m,is_clock_running:false},early,b,now,pages(source)),null);
});
