import test from "node:test";
import assert from "node:assert/strict";
import {confirmedClips,validGoalPlayer} from "./liga-goal-clips";
import type {Fixture,Report} from "./liga-match-automation";
import type {VsportsVideoSummaryDiscovery} from "./vsports-video-summary-discovery";

const kickoff_at="2026-12-21T20:45:00Z";
const m={home:"Famalicão",away:"FC Porto",kickoff_at,status:"live",home_score:0,away_score:2} as Fixture;
const now=new Date("2026-12-21T22:09:00Z");
const r:Report={home:0,away:2,phase:"live",date:"2026-12-21",minute:50,added:false,
  feed:{kickoff:Date.parse(kickoff_at),event:"1000",home:"a",away:"b",goals:[
    {side:"away",player:"Samu Aghehowa",minute:15,added:0,penalty:false},
    {side:"away",player:"Borja Sainz",minute:45,added:2,penalty:false}]}};
const card=(n:number,player:string)=>({
  sourceItemId:String(n),title:"GOLO! FC Porto, "+player+", FC Famalicão 0-"+n+" FC Porto",
  vsportsEmbedUrl:"https://vsports.pt/liga/embd/golo-porto-"+n+"?autostart=false",
  sourceUrl:"https://ligaportugal.vsports.pt/liga/vod/golo-porto-"+n,
  matchUrl:"https://ligaportugal.vsports.pt/liga/jogo/i-liga/famalicao-porto/123",
  publishedAt:"2026-12-21T21:5"+(9-n)+":00Z"
} as VsportsVideoSummaryDiscovery);
const a=card(1,"Samu aos 15'"),b=card(2,"Borja Sainz aos 45'+2'");
const read=async(url:string)=>'data.tp="goal";vid:"'+url.split("?")[0].split("-").pop()+'"';
test("ordena os golos pelo resultado e conserva leitores verificados sem nova transferência",async()=>{
  const clips=await confirmedClips(m,r,[a,b,a],now,read);
  assert.deepEqual(clips?.map(c=>c.title),["Golo de Borja Sainz aos 45+2′","Golo de Samu aos 15′"]);
  assert.deepEqual(await confirmedClips({...m,coverage:{clips:clips!}},r,[],now,async()=>assert.fail()),clips);
});
test("recusa resumos, outro jogador, outro resultado, outro minuto, outro clube e fim de jogo",async()=>{
  assert.equal(validGoalPlayer('data.tp="resume";vid:"2"', "2"),false);
  assert.equal(validGoalPlayer('data.tp="goal";vid:"1"', "2"),false);
  for(const title of ["Samu","15'","Famalicão","0-1"].map(part=>a.title.replace(part,"outro")))
    assert.deepEqual(await confirmedClips(m,r,[{...a,title}],now,read),[]);
  assert.equal(await confirmedClips({...m,status:"finished"},r,[a,b],now,read),null);
  assert.equal(await confirmedClips({...m,away_score:1},r,[a,b],now,read),null);
});

test("aceita inicial e apelido do marcador, mas nunca a inicial de outro jogador",async()=>{
  for (const [byline,valid] of [["B. Sainz",true],["D. Sainz",false],["B. Silva",false],["Sainz",true]] as const) {
    const clips=await confirmedClips(m,r,[card(2,byline+" aos 45'+2'")],now,read);
    assert.equal(clips?.length,valid?1:0);
  }
});

test("confirma o jogo da Liga e evita colisões de iniciais nos onzes e suplentes",async()=>{
  const base="https://vsports.pt/liga/jogo/i-liga/famalicao-porto/";
  const roster=Array.from({length:10},(_,i)=>(i+1)+". Atleta").join(", ");
  function side(club:string,player:string,bench:string) {
    return [club,roster+", 11. "+player+".","Suplentes","12. "+bench+"."].join("\n\n");
  }
  for(const [sub,expected] of [["Pedro Gomes",1],["Pedro Rosario",0]] as const) {
    const squad=[side("Famalicão","Avançado","Lateral"),side("Porto","Pablo Rosario",sub),
      "Onzes confirmados pela Liga Portugal."].join("\n\n");
    const report={...r,feed:{...r.feed!,goals:[r.feed!.goals![0],
      {...r.feed!.goals![1],shirt:11,player:"Pablo Rosario"}]}};
    const items=[card(2,"P. Rosario aos 45'+2'")];
    const game={...m,coverage:{squad}};
    assert.equal((await confirmedClips(game,report,items,now,read,base+"123"))?.length,expected);
    assert.deepEqual(await confirmedClips(game,report,items,now,read,base+"444"),[]);
  }
});
