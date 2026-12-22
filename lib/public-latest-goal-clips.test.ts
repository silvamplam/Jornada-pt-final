import test from "node:test";
import assert from "node:assert/strict";
import {withLiveGoals} from "../components/public/PublicLatestNewsBlock";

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
  assert.deepEqual(rows(game),["goal-3","goal-2","n0","goal-1","n1"]);
  assert.deepEqual(rows({...game,status:"halftime"}),rows(game));
  assert.deepEqual(rows({...game,away_score:1}),["goal-2","n0","goal-1","n1","n2"]);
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
  assert.deepEqual(list.map(i=>i.id),["n0","n1","goal-3","goal-2","goal-1"]);
  assert.deepEqual(rows({...finished,away_score:1}),["goal-2","n0","goal-1","n1","n2"]);
});
