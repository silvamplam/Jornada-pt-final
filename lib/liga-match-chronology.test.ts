import test from "node:test";
import assert from "node:assert/strict";
import {corroboratedGoal,key,type Fixture,type Report} from "./liga-match-automation";
import {confirmedReversal} from "./liga-live-confirmation";
import {matchBody} from "./liga-match-body";
import {agreesGoal,disputedGoal,goalStillReported,reportedCancellation,reportedGoal} from "./liga-match-sources";
import {reading,openingShape,cancelledHeader} from "./liga-match-reading";
import {intervalSummary} from "./liga-match-interval";
import {runLigaAutomation} from "./liga-match-runner";
import {originalTime} from "./liga-photo-time";

const m:Fixture={competition_slug:"liga-portugal",home:"Braga",away:"Académico de Viseu",kickoff_at:"2026-12-22T18:45Z",round_no:15,
  id:"m",matchday_id:"round",season:"2026/27",status:"live",home_score:1,away_score:0,live_revision:4,
  minute:69,live_base_minute:69,is_clock_running:true,live_started_at:"2026-12-22T20:11Z"};
const feed={event:"100022",home:"10",away:"20",kickoff:Date.parse(m.kickoff_at)};
const r:Report={date:"2026-12-22",phase:"live",minute:69,added:false,home:1,away:1,feed:{...feed,goals:[
  {minute:44,added:0,player:"Gabriel Silva",side:"home",penalty:false},
  {minute:69,added:0,player:"Nils Mortimer",side:"away",penalty:false}]}};
test("Braga: distingue os clubes e valida o autor no próprio lance, mesmo depois da descrição da jogada",()=>{
  assert.equal(key("Sporting Braga","Viseu"),key("Sp. Braga","Ac. Viseu"));
  assert.notEqual(key("Sporting Braga","Viseu"),key("Sporting","Viseu"));
  const html=`<title>SC Braga 1-1 Académico</title><div><div class="game-report__time">69'</div>
    <div class="game-report__content"><div class="game-report__title">Nils Mortimer</div>
    <div class="game-report__subtitle">Golo! Braga 1, Viseu 1. Contra-ataque do Académico.</div></div></div>`;
  assert.ok(corroboratedGoal(html,m,r));
  for (const bad of [html.replace("69'","70'"),html.replace("Nils Mortimer","Outro"),html.replace("Contra-ataque","Golo anulado"),
    html.replace("1-1","1-0"),html.replace("Viseu","Porto")]) assert.ok(!corroboratedGoal(bad,m,r));
});
test("zerozero só desbloqueia o golo da mesma jornada, partida, resultado, minuto e jogador",()=>{
  const url="https://www.zerozero.pt/live-ao-minuto/2026-12-22-sc-braga-academico/12278343";
  const html=`<link rel="canonical" href="${url}"><title>SC Braga 1-1 Académico ao Vivo :: Liga Portugal Betclic 2026/27</title>
  <h1>SC Braga 1-1 Académico</h1>Jornada 15 <table><tr><td class="col_minuto">69'<div class="result">1-1</div></td>
  <td class="col_evento"><b>GOLO Académico!<br>Nils Mortimer marca</b></td></tr></table>`;
  assert.ok(agreesGoal(m,r,url,html));
  for(const other of [html.replace("69'","68'"),html.replace("Nils Mortimer","Outro"),html.replace("Jornada 15","Jornada 13"),
    html.replace("GOLO Académico","GOLO Braga"),html.replace("1-1","0-1"),html.replace("12278343","999")])
    assert.equal(agreesGoal(m,r,url,other),false);
});
test("as substituições não fazem desaparecer as primeiras defesas ou os remates do relato",()=>{
  const a={id:"10",displayName:"Braga"},b={id:"20",displayName:"Académico de Viseu"};
  const player=(displayName:string)=>({athlete:{displayName}});
  const report:Report={...r,home:0,away:0,feed,minute:38};
  const data={header:{id:feed.event,season:{year:2026},league:{slug:"por.1"},
    competitions:[{id:feed.event,date:m.kickoff_at,commentaryAvailable:true,
      status:{type:{name:"STATUS_FIRST_HALF"},displayClock:"38'",period:1},
      competitors:[{team:a,homeAway:"home",score:"0"},{team:b,homeAway:"away",score:"0"}]}]},
    rosters:[{team:a,roster:[player("Pedro"),player("José")]},{team:b,roster:[player("João")]}],
    commentary:Array.from({length:26},(_,i)=>{
      const time={displayValue:(i+2)+"'"},text=i===25?"Substitution, Sporting Braga. José replaces Pedro.":
        i?"Attempt missed. Pedro (Braga) right footed shot from outside the box.":"Attempt saved. Pedro (Braga) header is saved by João (Académico de Viseu).";
      return {time,text,play:{clock:time,text,id:String(i+1),period:{number:1},team:a,
        type:{type:i===25?"substitution":i?"shot-off-target":"shot-on-target"},participants:i===25?[player("José"),player("Pedro")]:[player("Pedro")]}}
    })};
  const body=matchBody({...m,home_score:0},report,JSON.stringify(data),new Date("2026-12-22T19:24Z"))!;
  assert.match(body.text,/João defendeu/);assert.match(body.text,/trocou Pedro por José/);
  assert.equal(body.sources.length,26);
});
test("uma reação rápida exige a ordem, os minutos e adversários diferentes",()=>{
  const stats=[{shots:null,on:null,possession:0},{shots:null,on:null,possession:0}];
  const actions=[{sort:26900,goal:true,player:"Mortimer",side:1},{sort:27600,goal:true,player:"Pau Víctor",side:0}];
  assert.match(reading(["Braga","Académico"],stats,actions,[2,1],false),/sete minutos.*vantagem/);
  assert.equal(openingShape(["A","B"],[{formation:"4-3-3",roster:[]}]),"");
  assert.equal(originalTime(Buffer.alloc(100)),undefined);
});

import {kickoffMessage} from "./liga-kickoff";
import {reasonForDelay} from "./liga-match-sources";
import {missedCrosses} from "./liga-match-reading";
import {pendingPublicationIds} from "./public-match-strip-live-refresh";
test("o aviso exige pré-jogo recente, expira e desaparece ao apito",()=>{
  const kickoff="2026-12-22T20:45:00Z", checked="2026-12-22T20:49:45Z", now=Date.parse(checked);
  const notice={kickoff,checked,reason:"waiting" as const};
  const id="c13bb389-a66b-4527-bfc4-d5f1c8e890fc";
  const match={id,kickoff_at:kickoff,status:"scheduled"};
  assert.equal(pendingPublicationIds([match],now,undefined,undefined,id),id);
  assert.equal(pendingPublicationIds([match],now),"");
  assert.equal(kickoffMessage("scheduled",kickoff,Date.parse(kickoff),notice),null);
  assert.equal(kickoffMessage("scheduled",kickoff,now,notice),"O jogo ainda não começou.");
  assert.match(kickoffMessage("scheduled",kickoff,now,{...notice,reason:"fog"})!,/nevoeiro/);
  assert.match(kickoffMessage("scheduled",kickoff,now+90000,notice)!,/confirmação/);
  assert.equal(kickoffMessage("live",kickoff,now,notice),null);
  assert.equal(kickoffMessage("postponed",kickoff,now,notice),null);
});
test("uma homenagem antes do jogo não prova por si que tenha causado o atraso",()=>{
  const one="O jogo vai começar mais tarde devido ao nevoeiro.";
  assert.equal(reasonForDelay([one,one],[]),"waiting");
  assert.equal(reasonForDelay(["Após a homenagem, o jogo está prestes a começar."],["Homenagem ao capitão."]),"waiting");
  assert.equal(reasonForDelay([one],["O nevoeiro não atrasou o início da partida."]),"waiting");
  assert.equal(reasonForDelay([one],["A homenagem atrasou o pontapé de saída."]),"waiting");
  assert.equal(reasonForDelay([one],["O nevoeiro atrasou o pontapé de saída."]),"fog");
  assert.equal(reasonForDelay(["A homenagem atrasou o início do jogo."],["O início do jogo está atrasado devido à homenagem."]),"tribute");
});
test("posse sem remate, cruzamento sem finalização e homónimos",()=>{
  const stats=[{shots:0,on:0,possession:88.2,passes:45,accurate:42},{shots:0,on:0,possession:11.8,passes:6,accurate:4}];
  assert.match(reading(["Sporting","Estoril"],stats,[],[0,0],false,5),/88%.*42 dos 45.*não rematou/);
  assert.equal(reading(["Sporting","Estoril"],stats,[],[0,0],false,1),"");
  const notes=[{source:"zerozero" as const,minute:7,added:0,text:"suarez muito perto de chegar ao cruzamento de blopa"}];
  const home=["Luis Suárez","Salvador Blopa"];
  assert.equal(missedCrosses(notes,[home,[]],6).length,0);
  assert.equal(missedCrosses(notes,[home,["Outro Suárez"]],7).length,0);
  assert.equal(missedCrosses(notes,[[home[0]],[home[1]]],7).length,0);
  assert.match(missedCrosses([...notes,...notes],[home,[]],7)[0].text,/Blopa cruzou, mas Luis Suárez/);
});
test("anulação em Alvalade: exige confirmação explícita, mesmo com 1-0 no cabeçalho",async()=>{
  const game={...m,home:"Sporting",away:"Estoril",minute:1,live_base_minute:1,live_started_at:m.kickoff_at};
  const report:Report={...r,home:0,away:0,minute:18,feed:{...feed,goals:[]}};
  const a={id:"10",displayName:"Sporting CP"},b={id:"20",displayName:"Estoril"};
  const scorer={athlete:{displayName:"Silas Andersen"}},now=new Date("2026-12-22T19:02:25Z");
  const incident=(id:string,min:number,type:string,stamp:string,text:string)=>{
    const time={displayValue:min+"'"};
    return {text,time,play:{id,team:a,period:{number:1},type:{type},clock:time,participants:[scorer],
      text:min===17?"Silas Andersen (Sporting CP) VAR - Referee decision cancelled at 17'":text,wallclock:"2026-12-22T"+stamp+"Z"}};
  };
  const data={header:{id:feed.event,season:{year:2026},league:{slug:"por.1"},
    competitions:[{id:feed.event,date:m.kickoff_at,commentaryAvailable:true,
      status:{type:{name:"STATUS_FIRST_HALF"},displayClock:"18'",period:1},
      competitors:[{team:a,homeAway:"home",score:"0"},{team:b,homeAway:"away",score:"0"}]}]},
    rosters:[{team:a,roster:[scorer]},{team:b,roster:[{athlete:{displayName:"Martin Turk"}}]}],
    commentary:[incident("11",14,"handball","18:58:33","Handball by Silas Andersen (Sporting Lisbon)."),
      incident("12",14,"deleted-after-review","18:58:34","GOAL OVERTURNED BY VAR: Silas Andersen (Sporting Lisbon) scores but the goal is ruled out after a VAR review."),
      incident("13",17,"var---referee-decision-cancelled","19:01:36","VAR Decision: No Goal Sporting Lisbon 0-0 Estoril.")]};
  const read=()=>matchBody({...game,home_score:0},report,JSON.stringify(data),now);
  const decision=read()?.reversal;
  assert.ok(decision);
  assert.match(decision.subtitle,/mão de Silas Andersen.*14 minutos.*Aos 17 minutos.*anulou o golo do Sporting/);
  assert.doesNotMatch(decision.subtitle,/marcou|recarga/);
  const url="https://vsports.pt/liga/jogo/i-liga/sporting-cp-estoril-praia/30482";
  const html='<title>Sporting CP 1-0 Estoril</title><div class="game-report"><div class="game-report__time">17\x27</div><div class="game-report__title">Decisão do VAR: Não Há Golo Sporting 0-0 Estoril.</div></div>';
  const confirm=(page:string,at=now)=>confirmedReversal(game,report,at,decision,url,async u=>u===url?page:"");
  assert.ok(await confirm(html));
  for (const other of ["",html.replace("17'","14'"),html.replace("0-0","1-0"),html.replaceAll("Estoril","Porto"),html.replace("Não Há","Há")])
    assert.equal(await confirm(other),null);
  assert.equal(await confirm(html,new Date("2026-12-22T19:11:25Z")),null);
  data.commentary.shift();
  assert.doesNotMatch(read()?.reversal?.subtitle??"",/mão/);
  data.commentary.shift();
  assert.equal(read()?.reversal,undefined);
});

test("Sporting–Estoril: dois relatos com o 0-1 adiantam-se aos placares, sem inventar o autor ou ignorar o VAR",async()=>{
  const url="https://www.zerozero.pt/live-ao-minuto/2026-12-22-sporting-estoril-praia/12278353";
  const game="https://vsports.pt/liga/jogo/i-liga/sporting-cp-estoril-praia/30482";
  const board={home:0,away:0,url:game,live:true};
  const round='<title>Liga Portugal Betclic 2026/27</title><div class="round"><h3>Jornada 15</h3></div>'+
    '<table><tr><td class="text"><a href="/equipa/1">Sporting</a></td><td class="result_live" id="tdl_12278353">'+
    '<a href="'+url.slice("https://www.zerozero.pt".length)+'">0-1</a></td><td class="text"><a href="/equipa/2">Estoril</a></td></tr></table>';
  const report=`<link rel="canonical" href="${url}"><title>Sporting 0-1 Estoril Praia ao Vivo :: Liga Portugal Betclic 2026/27</title>
  <h1>Sporting 0-1 Estoril Praia</h1>Jornada 15 <table><tr><td class="col_minuto">36'<div class="result">0-1</div></td>
  <td class="col_evento"><b>GOLO Estoril Praia!<br>Yanis Begraoui marca</b></td></tr></table>`;
  const page=`<title>Sporting CP 0-0 Estoril Praia</title><div class="game-report"><div class="game-report__time">36'</div>
    <div class="game-report__content"><div class="game-report__title">Begraoui</div>
    <div class="game-report__subtitle">Golo! Sporting 0, Estoril 1. Yanis Begraoui remate com o pé esquerdo no coração da área.</div></div></div>`;
  const players="1. João, 2. José, 3. Pedro, 4. Simão, 5. André, 6. Bruno, 7. Diogo, 8. Rui, 9. Leo, 10. Artur, 14. ";
  const squad=["Sporting",players+"Manuel.","Suplentes","Por confirmar.","Estoril",players+"Begraoui.","Suplentes","Por confirmar.",
    "Onzes confirmados pela Liga Portugal."].join("\n\n");
  const fixture={...m,id:"scp15",kickoff_at:"2026-12-22T20:45Z",home:"Sporting",away:"Estoril",coverage:{squad,ready:true},
    home_score:0,away_score:0,minute:1,live_base_minute:1,live_started_at:"2026-12-22T20:50:09Z"};
  const stale={...r,home:0,away:0,minute:36,feed:{...feed,goals:[],kickoff:Date.parse(fixture.kickoff_at)}};
  const check=(vs=page,zz=report,match=fixture)=>reportedGoal(match,stale,board,new Date("2026-12-22T21:26:13Z"),
    async path=>path===game?vs:path===url?zz:path.includes("?jornada_in=15")?round:"");
  const result=await check();
  assert.equal(result?.away,1);
  assert.equal(result?.feed,undefined);
  assert.deepEqual(result?.advance?.goals,[{player:"Yanis Begraoui",shirt:14,minute:36,added:0,side:"away",penalty:false}]);
  for(const vs of ["",page.replace("36'","32'"),page.replace("Yanis Begraoui","Outro Jogador"),page.replace("Estoril 1","Estoril 2"),
    page.replace("Sporting 0","Porto 0"),'<div class="game-report">Decisão do VAR. Não há golo</div>'+page])
    assert.equal(await check(vs),null);
  for(const zz of ["",report.replace("36'","35'"),report.replace("Yanis Begraoui","João Carvalho"),report.replace("0-1","1-0"),
    report.replace("<tr>",'<tr><td class="col_evento">Golo anulado</td></tr><tr>'),
    report.replace("<tr>",'<tr><td class="col_evento">Lance em verificação</td></tr><tr>'),
    report.replace("<tr>",'<tr><td class="col_evento">VAR verifica o lance</td></tr><tr>')])
    assert.equal(await check(page,zz),null);
  assert.equal(await check(page,report,{...fixture,is_clock_running:false}),null);
  assert.equal(await check(page,report,{...fixture,coverage:{ready:true,squad:squad.replace("14. Begraoui","14. Alberto")}}),null);

  const now=new Date("2026-12-22T21:26:13Z");
  const held=(vs:string,zz:string)=>goalStillReported({...fixture,away_score:1},stale,board,now,
    async path=>path===game?vs:path===url?zz:path.includes("?jornada_in=15")?round:"");
  assert.equal(await held(page,""),true);
  assert.equal(await held("",report),true);
  assert.equal(await held("",""),false);
  assert.equal(await held("",report.replace("36'","16'")),false);
  assert.equal(await held("",report.replace("GOLO Estoril Praia","GOLO Sporting")),false);
  assert.equal(await held("",report.replace("<tr>",'<tr><td class="col_evento">Golo anulado</td></tr><tr>')),false);

  // Both reports go offline immediately after the first write. The
  // intermediate poll still sees the same two old 0-0 scoreboards.
  const day=JSON.stringify({leagues:[{slug:"por.1"}],events:[{id:feed.event,season:{year:2026},date:fixture.kickoff_at,
    status:{type:{name:"STATUS_FIRST_HALF"},displayClock:"36'"},
    competitions:[{id:feed.event,details:[],competitors:[{homeAway:"home",team:{id:"10",displayName:"Sporting"},score:"0"},
      {homeAway:"away",team:{id:"20",displayName:"Estoril"},score:"0"}]}]}]});
  const card='<div class="gameDay"><a href="'+game.slice("https://vsports.pt".length)+'"><div class="gameMatch">'+
    '<div class="homeTeam"><p>Sporting</p></div><div class="awayTeam"><p>Estoril</p></div>'+
    '<div class="gameTime"><h4>0-0</h4></div><div class="gameInfo">LIVE</div></div></a></div>';
  const desk={...fixture,stories:[{id:"story",label:"DIRETO | Sporting-Estoril",version:"a"}],
    coverage:{...fixture.coverage,article:"story"}};
  let outage=false;
  const writes:string[]=[];
  const result2=await runLigaAutomation(async<T>(path:string,init:RequestInit)=>{
    if (path.includes("fixtures")) return [desk] as T[];
    const data=JSON.parse(String(init.body));
    writes.push(path+" "+data.p_change?.home_score+"-"+data.p_change?.away_score);
    return [{live_revision:5,edited:"b"}] as T[];
  },async path=>{
    if (path.includes("scoreboard")) return day;
    if (path==="https://vsports.pt/") return '<a href="/vsports/competicao/i-liga/31/">Liga</a>';
    if (path.endsWith("/31/")) return '<select><option value="/liga/competicao/i-liga/31/jornadas">2026/27</option></select>';
    if (path.endsWith("/jornadas")) return '<a href="/liga/competicao/i-liga/31/jornadas/4118">15</a>';
    if (path.endsWith("/4118")) return card;
    if (outage) return "";
    return path===game?page:path===url?report:path.includes("?jornada_in=15")?round:"";
  },now,undefined,async()=>{outage=true;return new Date(+now+15000)});
  assert.equal(result2.confirmed,1);
  assert.deepEqual(writes,["rpc/liga_score_copy_v1 0-1"]);
  const matchAtBreak={...fixture,away_score:1};
  const goal={player:"Gonçalo Inácio",side:"home" as const,minute:45,added:3,penalty:false};
  const ahead={...stale,minute:45,added:true,home:1,away:1,feed:{...stale.feed,goals:[...result!.advance!.goals!,goal]}};
  const denied=report.replace("36'","45'+3").replace('<div class="result">0-1</div>',"")
    .replace("GOLO Estoril Praia!<br>Yanis Begraoui marca","GOLO INVALIDADO Sporting: Gonçalo Inácio cabeceou");
  const conflict=(input:string)=>disputedGoal(matchAtBreak,ahead,async path=>path===url?input:round);
  assert.ok(await conflict(denied));
  for (const other of [denied.replace("45'+3","45'+2"),denied.replace("Gonçalo Inácio","Altimira"),
    denied.replace("INVALIDADO Sporting","INVALIDADO Estoril"),denied.replaceAll("0-1","1-1"),report])
    assert.ok(!await conflict(other));
  const review={title:"Anulação",subtitle:"Falta",side:0,stamp:Date.parse("2026-12-22T21:37:32Z"),minute:45,added:3};
  const decision='<title>Sporting CP 1-1 Estoril</title><div class="game-report"><div class="game-report__time">45\x27+3\x27</div>'+
    '<div class="game-report__title">Decisão do VAR: Não Há Golo Sporting 0-1 Estoril.</div></div>';
  const corrected={...ahead,home:0,feed:{...ahead.feed,goals:ahead.feed.goals.slice(0,1)}};
  const confirm=(source:string)=>confirmedReversal({...matchAtBreak,home_score:1},corrected,new Date("2026-12-22T21:43:06Z"),
    review,board.url,async u=>u===board.url?source:"");
  assert.ok(await confirm(decision));
  assert.equal(await confirm(decision.replace("+3","+4")),null);
  const cancelled=decision+'<div class="game-report"><div class="game-report__time">45\x27+3\x27</div>'+
    '<div class="game-report__title">GOLO CANCELADO PELO VAR: Gonçalo Inácio marcou mas o golo é invalidado após revisão do VAR.</div></div>';
  const tied={...matchAtBreak,home_score:1,coverage:{ready:true,squad:squad.replace("14. Manuel","25. Gonçalo Inácio")}};
  const checkReview=(vs:string,zz:string,r:Report=ahead,when="21:42:09")=>reportedCancellation(tied,r,{...board,home:1,away:1},
    new Date("2026-12-22T"+when+"Z"),async path=>path===game?vs:path===url?zz:round);
  const correction=await checkReview(cancelled,denied);
  assert.ok(correction);
  assert.deepEqual([correction.home,correction.away],[0,1]);
  assert.match(correction.title,/Gonçalo Inácio anulado, Estoril mantém/);
  assert.match(correction.subtitle,/45\+3 minutos.*0-1/);
  assert.doesNotMatch(correction.subtitle,/falta|mão|fora de jogo/);
  assert.ok(await checkReview(cancelled,denied,{...ahead,feed:{...ahead.feed,goals:undefined}}));
  for (const other of ["",decision,cancelled.replace("Inácio","Silva"),cancelled.replace("+3","+4"),
    cancelled.replace("Sporting 0-1","Porto 0-1"),cancelled.replace("Não Há Golo","Golo validado"),
    cancelled.replace("Sporting 0-1","Sporting 1-0"),cancelled.replace("Sporting CP","Porto")])
    assert.equal(await checkReview(other,denied),undefined);
  for (const other of ["",denied.replace("45'+3","45'+2"),denied.replace("Inácio","Silva"),
    denied.replace("Jornada 15","Jornada 14"),denied.replaceAll("0-1","1-1"),denied.replace("INVALIDADO","VALIDADO")])
    assert.equal(await checkReview(cancelled,other),undefined);
  assert.equal(await checkReview(cancelled,denied,ahead,"21:53:00"),undefined);
});

test("o intervalo distingue os dois lances anulados e uma falta ofensiva com os intervenientes identificados",()=>{
  const first={sort:11700,weight:4,text:"Anulado",cancelled:{side:0,minute:14,added:0}};
  const last={sort:14503,weight:4,text:"Anulado",cancelled:{side:0,minute:45,added:3}};
  const summary=intervalSummary(["Sporting","Estoril"],[0,1],[{side:"away",player:"Begraoui",minute:36,added:0,way:""}],
    [{shots:7,on:1},{shots:5,on:3}],[last,first]);
  assert.match(summary!.subtitle,/Begraoui.*36 minutos.*Sporting teve dois golos anulados.*14 e aos 45\+3/);
  const event={source:"zerozero" as const,minute:45,added:3,text:"",
    cancelledPlay:"golo invalidado sporting no seguimento de um livre altimira derruba ricard sanchez antes de goncalo inacio cabecear para o fundo das redes"};
  const result={...event,added:5,cancelledPlay:"var analisou a jogada golo invalidado por falta ofensiva de altimira"};
  const check=(notes:typeof event[],rivals:string[])=>cancelledHeader(notes,45,3,"Sporting","Gonçalo Inácio",
    ["Gonçalo Inácio","Sergi Altimira"],rivals,"Rodrigo Zalazar");
  assert.deepEqual(check([event,result],["Ricard Sánchez"]),{offender:"Sergi Altimira",victim:"Ricard Sánchez",provider:null});
  assert.equal(check([event],["Ricard Sánchez"]),undefined);
  assert.equal(check([event,result],["Ferro"]),undefined);
});

test("a ficha e o vídeo identificam o cabeceamento anulado mesmo sem o terceiro relato",()=>{
  const clip={source:"vsports" as const,minute:45,added:3,text:"",
    cancelledPlay:"golo anulado ao sporting livre na esquerda batido por zalazar para a area onde surge goncalo inacio a cabecear para o fundo das redes no entanto o arbitro david silva consulta as imagens do var e acaba por invalidar o lance por falta ofensiva de altimira sobre ricard sanchez"};
  const team=["Rodrigo Zalazar","Gonçalo Inácio","Sergi Altimira"];
  const check=(note=clip,players=team,provider:string|null="Rodrigo Zalazar")=>
    cancelledHeader([note],45,3,"Sporting","Gonçalo Inácio",players,["Ricard Sánchez"],provider);
  assert.deepEqual(check(),{offender:"Sergi Altimira",victim:"Ricard Sánchez",provider:"Rodrigo Zalazar"});
  assert.equal(check({...clip,added:4}),undefined);
  assert.equal(check(clip,team,null),undefined);
  assert.equal(check(clip,[...team,"Outro Altimira"]),undefined);
  for (const word of ["sporting","zalazar","goncalo inacio","invalidar","ricard sanchez"])
    assert.equal(check({...clip,cancelledPlay:clip.cancelledPlay.replace(word,"outro")}),undefined);
});

test("posse e remates à baliza têm de coincidir com os lances, mesmo quando todos os remates vêm de longe",()=>{
  const stats=[{shots:3,on:1,possession:79.6},{shots:5,on:3,possession:20.4}];
  const shots=Array.from({length:8},(_,i)=>({side:i<3?0:1,sort:10500+i*200,player:"Atleta",
    on:[0,3,4,5].includes(i),outside:i<3}));
  const clubs=["Sporting","Estoril"];
  const live=reading(clubs,stats,shots,[0,1],false,43);
  assert.match(live,/Sporting teve mais bola.*um remate à baliza, contra três do Estoril/);
  assert.equal(reading(clubs,[{...stats[0],possession:78.5},{...stats[1],possession:21.5}],shots,[0,1],false,44),live);
  assert.equal(reading(clubs,stats,shots.slice(1),[0,1],false,43),"");
  assert.equal(reading(clubs,stats,shots.map(x=>({...x,on:false})),[0,1],false,43),"");
  const goals=[{side:"away" as const,minute:36,added:0,player:"Begraoui",assist:"João Carvalho",way:"no centro da área"}];
  const half=intervalSummary(clubs,[0,1],goals,stats,[])!;
  assert.match(half.subtitle,/Begraoui adiantou o Estoril aos 36 minutos, após passe de João Carvalho/);
  assert.match(half.balance,/80% de posse de bola.*um remate à baliza, contra três do Estoril/);
  assert.doesNotMatch(intervalSummary(clubs,[0,1],goals,[{...stats[0],possession:35},stats[1]],[])!.balance,/posse/);
  assert.equal(intervalSummary(clubs,[0,1],goals,stats,[],true)!.balance,"");
});
