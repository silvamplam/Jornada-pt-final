import test from "node:test";
import assert from "node:assert/strict";
import {withLiveGoals} from "../components/public/PublicLatestNewsBlock";

import type { GoalClip } from "./liga-goal-clips";
import type { PublicMatchStripMatch } from "../components/public/PublicMatchStrip";

const kickoff_at="2026-12-21T20:45:00Z";
const kickoff=Date.parse(kickoff_at);
const nowMs=kickoff+100*60000;
const game={id:"p",kickoff_at,home_score:1,away_score:2,status:"live",scheduled_date:null,matchdayNumber:15};
const news=["22:09","17:03","17:02","16:00","15:53"].map((t,i)=>({id:"n"+i,timeLabel:t+" | LIGA"}));
const video=(n:number,time:string)=>({
  id:String(n),kickoff,home:n===1?0:1,away:n===3?2:1,embedUrl:"https://vsports.pt/liga/embd/golo-jogo-"+n,
  title:"Golo",pair:"Jogo",published:Date.parse("2026-12-21T"+time+":00Z")
});
const clips=[video(1,"21:13"),video(2,"22:15"),video(3,"22:13")];
const rows=(m:typeof game)=>withLiveGoals(news,{
  currentMatches:[m],nowMs,watchPhoto:()=>()=>{},goalClips:{p:clips}
}).map(item=>item.id);

test("mantém cinco Últimas durante o direto e o intervalo, mesmo com chegada fora de ordem",()=>{
  assert.deepEqual(rows(game),["goal-3","goal-2","goal-1","n0","n1"]);
  assert.deepEqual(rows({...game,status:"halftime"}),rows(game));
  assert.deepEqual(rows({...game,away_score:1}),["goal-2","goal-1","n0","n1","n2"]);
});
test("o apito e a crónica mantêm os vídeos. Só o resumo na barra devolve os lugares",()=>{
  const ids=news.map(n=>n.id);
  const finished={...game,status:"finished",chronicleHref:"/noticias/cronica"};
  assert.deepEqual(rows(finished),rows(game));
  const replay={...finished,summary:{title:"Resumo",embedUrl:"https://vsports.pt/liga/embd/resumo-jogo-900"}};
  assert.deepEqual(rows(replay),ids);
  assert.deepEqual(rows({...game,kickoff_at:"2026-12-21T20:50:00Z"}),ids);
  assert.deepEqual(withLiveGoals(news,null),news);
});
test("mantém os golos do jogo sem resumo depois de cinco horas e retira apenas os do jogo com resumo",()=>{
  const finished={...game,status:"finished"};
  const other={...finished,id:"q",summary:{title:"Resumo",embedUrl:"https://vsports.pt/liga/embd/resumo-jogo-900"}};
  const newer=news.map(n=>({...n,timeLabel:"01:50 | LIGA"}));
  const list=withLiveGoals(newer,{currentMatches:[other,finished],nowMs:kickoff+6*3600000,watchPhoto:()=>()=>{},
    goalClips:{p:clips,q:clips.map(c=>({...c,id:"other"+c.id}))}});
  assert.deepEqual(list.map(i=>i.id),["goal-3","goal-2","goal-1","n0","n1"]);
  assert.deepEqual(rows({...finished,away_score:1}),["goal-2","goal-1","n0","n1","n2"]);
});

function fixture(id:string, home:string, away:string, score:string, status="live") {
  return {...game,id,status,homeTeam:{name:home},awayTeam:{name:away},
    home_score:score.split("H").length-1,away_score:score.split("A").length-1};
}

function plays(id:string, score:string, minutes:number[]):GoalClip[] {
  let home=0,away=0;
  return Array.from(score,(s,i)=>{
    const side=s==="H"?"home":"away";
    if (side==="home") home++; else away++;
    const minute=minutes[i];
    return {...video(i+1,"22:05"),id:id+(i+1),home,away,side,
      title:"Golo de Jogador aos "+minute+"′",scoredAt:kickoff+(minute-1)*60000+18000};
  });
}

function selection(currentMatches: PublicMatchStripMatch[],goalClips: Record<string,GoalClip[]>) {
  return withLiveGoals(news.map(n=>({...n,timeLabel:"22:24 | LIGA"})),{
    currentMatches,goalClips,nowMs,watchPhoto:()=>()=>{}
  }).map(n=>n.goal?.id ?? n.id);
}

test("a reserva começa no direto, persiste ao intervalo e termina só com o resumo do respetivo jogo",()=>{
  const a=fixture("b","SL Benfica","Braga","H");
  const b=fixture("r","Rio Ave","Estoril","A","finished");
  const both={b:plays("b","H",[9]),r:plays("r","A",[27])};
  for (const status of ["live","halftime","finished"]) {
    assert.deepEqual(selection([{...a,status},b],both),["b1","r1","n0","n1","n2"]);
  }
  const summary={title:"Resumo",embedUrl:"https://vsports.pt/liga/embd/resumo-jogo-900"};
  assert.deepEqual(selection([a,{...b,summary}],both),["b1","n0","n1","n2","n3"]);
  assert.deepEqual(selection([{...a,status:"finished",summary},b],both),["r1","n0","n1","n2","n3"]);
  assert.deepEqual(selection([a,{...b,summary}],{...both,b:[]}),news.map(n=>n.id));
});

test("um golo do Braga contra o Benfica concorre com os outros golos sem prioridade",()=>{
  const a=fixture("b","Benfica","Sporting de Braga","HA");
  const b=fixture("r","Rio Ave","Estoril","HHHH");
  const both={b:plays("b","HA",[7,10]),r:plays("r","HHHH",[12,15,20,23])};
  assert.deepEqual(selection([b,a],both),["b1","r4","r3","r2","r1"]);
  assert.deepEqual(selection([a],both),["b2","b1","n0","n1","n2"]);
  assert.deepEqual(selection([a,b],{...both,b:[both.b[1]]}),["r4","r3","r2","r1","b2"]);
});

test("golo visitante com prioridade resiste a cinco vídeos mais recentes e desaparece se anulado",()=>{
  for (const club of ["FC Porto","Sporting CP","SL Benfica"]) {
    const a=fixture("p","Braga",club,"A"), b=fixture("r","Rio Ave","Estoril","HHHHH");
    const both={p:plays("p","A",[2]),r:plays("r","HHHHH",[10,20,30,40,44])};
    assert.deepEqual(selection([a,b],both),["p1","r5","r4","r3","r2"]);
    assert.deepEqual(selection([{...a,away_score:0},b],both),["r5","r4","r3","r2","r1"]);
  }
});

test("clássico e terceiro grande partilham a prioridade, contam os cinco lances mais recentes",()=>{
  const a=fixture("p","FC Porto","Sporting","HAH"),b=fixture("b","Braga","Benfica","AAAH");
  const both={p:plays("p","HAH",[8,21,30]),b:plays("b","AAAH",[12,19,32,34])};
  assert.deepEqual(selection([a,b],both),["b3","p3","p2","b2","b1"]);
});

test("a publicação tardia não adianta o lance e os vídeos antigos continuam elegíveis",()=>{
  const a=fixture("g","Gil Vicente","Braga","HHH"),b=fixture("r","Rio Ave","Estoril","AAA");
  const both={g:plays("g","HHH",[6,35,39]),r:plays("r","AAA",[29,33,38])};
  both.g[0].published=nowMs;
  assert.deepEqual(selection([a,b],both),["g3","r3","g2","r2","r1"]);
  const legacy=both.g.map(({scoredAt,side,...c})=>c);
  assert.deepEqual(selection([b,a],{...both,g:legacy}),["g3","r3","g2","r2","r1"]);
});

test("o vídeo de um sexto golo desloca o primeiro, preservando a sequência do marcador",()=>{
  const a=fixture("g","Benfica","Braga","HAAAAA");
  assert.deepEqual(selection([a],{g:plays("g","HAAAAA",[1,6,9,14,24,43])}),["g6","g5","g4","g3","g2"]);
});

test("com inícios diferentes compara a hora do golo e distingue os marcadores dos vídeos antigos",()=>{
  const early=fixture("r","Estoril","Rio Ave","A");
  const later=kickoff+12*60000;
  const late={...fixture("b","Sporting de Braga","Benfica","AH"),kickoff_at:new Date(later).toISOString()};
  const legacy=plays("b","AH",[1,6]).map(({side,scoredAt,...v})=>({...v,kickoff:later}));
  const videos={r:plays("r","A",[19]),b:legacy};
  assert.deepEqual(selection([early,late],videos),["b1","r1","b2","n0","n1"]);
  assert.deepEqual(selection([late,early],{...videos,r:plays("r","A",[15])}),["b1","b2","r1","n0","n1"]);
});
