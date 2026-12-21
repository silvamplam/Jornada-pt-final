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
test("no fim ou com outra hora de jogo as notícias originais regressam",()=>{
  const ids=news.map(n=>n.id);
  assert.deepEqual(rows({...game,status:"finished"}),ids);
  assert.deepEqual(rows({...game,kickoff_at:"2026-12-21T20:50:00Z"}),ids);
  assert.deepEqual(withLiveGoals(news,null),news);
});
