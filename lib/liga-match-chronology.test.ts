import test from "node:test";
import assert from "node:assert/strict";
import {corroboratedGoal,key,type Fixture,type Report} from "./liga-match-automation";
import {confirmedReversal} from "./liga-live-confirmation";
import {matchBody} from "./liga-match-body";
import {agreesGoal} from "./liga-match-sources";
import {reading,openingShape} from "./liga-match-reading";
import {originalTime} from "./liga-photo-time";

const m:Fixture={home:"Braga",away:"Académico de Viseu",kickoff_at:"2026-12-22T18:45Z",round_no:15,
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
  assert.match(decision.subtitle,/Silas Andersen marcou aos 14 minutos.*anulou o golo do Sporting aos 17 minutos.*mão/);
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
