import test from "node:test";
import assert from "node:assert/strict";
import {finalAccount,matchBody} from "./liga-match-body";
import {matchNotes, type MatchNotes} from "./liga-match-sources";
import {runLigaAutomation} from "./liga-match-runner";
import {corroboratedFullTime,type Fixture,type Report} from "./liga-match-automation";

const game:Fixture={competition_slug:"liga-portugal",home:"Sporting",away:"Estoril",kickoff_at:"2026-12-22T20:45:00Z",round_no:15,
  id:"scp-15",matchday_id:"round",season:"2026/27",status:"live",home_score:1,away_score:1,live_revision:4,
  minute:61,live_base_minute:61,is_clock_running:true,live_started_at:"2026-12-22T22:17:00Z"};
const now=new Date("2026-12-22T22:19:45Z");
const home={id:"10",displayName:"Sporting CP"},away={id:"20",displayName:"Estoril"};
const player=(displayName:string)=>({athlete:{displayName}});
const forward="Luis Suárez",wing="Luis Guilherme",mid="Rodrigo Zalazar",visitor="Yanis Begraoui";
const goals=[visitor,mid,wing].map((name,i)=>({side:i===0?"away" as const:"home" as const,player:name,
  minute:[36,49,62][i],added:0,penalty:false}));
const at=(ahead:boolean):Report=>({date:"2026-12-22",phase:"live",minute:ahead?63:61,added:false,
  home:ahead?2:1,away:1,feed:{event:"100022",home:home.id,away:away.id,kickoff:Date.parse(game.kickoff_at),
    goals:goals.slice(0,ahead?3:2)}});
function row(id:number,min:number,type:string,stamp:string,text:string,people:string[],team=home) {
  const time={displayValue:min+"'"};
  return {text,time,play:{id:String(id),team,period:{number:min<=45?1:2},type:{type},clock:time,
    participants:people.map(player),text,wallclock:"2026-12-22T"+stamp+"Z"}};
}
// The offside event lists the passer. Its description identifies the receiver.
const flag=row(3,57,"offside","22:13:30","Offside, Sporting Lisbon. Luis Suárez is caught offside.",[wing]);
const withdrawn=row(4,57,"deleted-after-review","22:13:34",
  "GOAL OVERTURNED BY VAR: Luis Suárez (Sporting Lisbon) scores but the goal is ruled out after a VAR review.",[forward,wing]);
const review=row(5,57,"var---referee-decision-cancelled","22:13:37","VAR Decision: No Goal Sporting Lisbon 1-1 Estoril.",[forward]);
const actions=[flag,withdrawn,review];
function sheet(ahead=false,events=actions) {
  const report=at(ahead);
  const data={header:{id:report.feed!.event,season:{year:2026},league:{slug:"por.1"},
    competitions:[{id:report.feed!.event,date:game.kickoff_at,commentaryAvailable:true,
      status:{type:{name:"STATUS_SECOND_HALF"},displayClock:report.minute+"'",period:2},
      competitors:[{team:home,homeAway:"home",score:String(report.home)},{team:away,homeAway:"away",score:"1"}]}]},
    rosters:[{team:home,roster:[forward,wing,mid].map(player)},{team:away,roster:[player(visitor)]}],
    commentary:[row(1,36,"goal","21:26:00","Goal! Sporting Lisbon 0, Estoril 1. Yanis Begraoui (Estoril) left footed shot.",[visitor],away),
      row(2,49,"goal","22:05:00","Goal! Sporting Lisbon 1, Estoril 1. Rodrigo Zalazar (Sporting Lisbon) right footed shot.",[mid]),
      ...events,...(ahead?[row(6,62,"goal","22:17:56","Goal! Sporting Lisbon 2, Estoril 1. Luís Guilherme (Sporting Lisbon) left footed shot. Assisted by Luis Suárez following a fast break.",[wing,forward])]:[])]};
  return data;
}
function render(ahead=false,events=actions,notes:MatchNotes=[]) {
  const data=sheet(ahead,events),report=at(ahead);
  return matchBody({...game,home_score:report.home},report,JSON.stringify(data),now,undefined,undefined,notes)!;
}
test("aos 57 explica o fora de jogo, aos 62 mantém o golo válido na manchete e a anulação só no relato",()=>{
  const tie=render();
  assert.equal(tie.title,"Golo de Luis Suárez anulado por fora de jogo");
  assert.match(tie.subtitle!,/57 minutos.*Luis Suárez.*fora de jogo.*1-1/);
  assert.equal(tie.reversal?.title,tie.title);
  assert.match(tie.reversal!.subtitle,/fora de jogo/);
  const lead=render(true);
  assert.equal(lead.title,"Luis Guilherme completa a reviravolta do Sporting");
  assert.match(lead.subtitle!,/62 minutos.*Luis Guilherme.*2-1/);
  assert.doesNotMatch(lead.subtitle!,/anulado|fora de jogo/);
  assert.equal(lead.reversal,undefined);
  assert.match(lead.text,/Luis Guilherme fez o 2-1.*62 minutos[\s\S]*57 minutos.*Luis Suárez.*fora de jogo/);
  assert.equal(lead.text.match(/fora de jogo/g)?.length,1);
});
test("no golo válido os papéis invertem-se apenas com confirmação do passe",()=>{
  const pass={source:"vsports" as const,minute:62,added:0,
    text:"luis guilherme assistencia l suarez luis suarez conduz o contra ataque em zona frontal e assiste luis guilherme na esquerda"};
  const check=(note=pass)=>render(true,actions,[note]).subtitle!;
  assert.match(check(),/62 minutos, Luis Suárez conduziu o contra-ataque e serviu Luis Guilherme, que fez o 2-1/);
  assert.doesNotMatch(check({...pass,minute:57}),/conduziu/);
  assert.doesNotMatch(check({...pass,text:pass.text.replace("suarez conduz","zalazar conduz")}),/conduziu/);
});
test("um fora de jogo próximo ou contraditório não explica uma anulação",()=>{
  for (const edit of [{team:away},{period:{number:1}},{wallclock:"2026-12-22T22:13:18Z"},
    {wallclock:"2026-12-22T22:13:38Z"},{participants:[player(mid)]},{clock:{displayValue:"56'"}},
    {text:"Offside, Sporting Lisbon. Rodrigo Zalazar is caught offside."}]) {
    const changed={...flag,play:{...flag.play,...edit}};
    assert.doesNotMatch(render(false,[changed,withdrawn,review]).text,/fora de jogo/);
  }
  for(const rows of [[withdrawn,review],[flag,review],[flag,withdrawn],[flag,flag,withdrawn,review],
    [row(3,57,"offside","22:13:30","Offside, Sporting Lisbon. Luis Guilherme is caught offside.",[wing]),withdrawn,review]])
    assert.doesNotMatch(render(false,rows).text,/fora de jogo/);
});
const url="https://vsports.pt/liga/jogo/i-liga/sporting-cp-estoril-praia/30482";
const clip="Terceiro golo anulado ao Sporting! Luis Guilherme cruza na direita e Luis Suárez cabeceia para a baliza. O árbitro consulta o VAR e invalida o golo por fora de jogo.";
async function readClip(source=clip,minute="57'") {
  const page='<title>Sporting CP 2-1 Estoril Praia</title><div class="game-report"><div class="game-report__time">'+minute+
    '</div><div class="game-report__content"><div class="game-report__title">'+source+'</div></div></div>';
  return matchNotes(game,at(false),now,async path=>path===url?page:"",url);
}
test("o vídeo do terceiro golo anulado pode completar o lance, nunca contar como golo ou assistência",async()=>{
  const notes=await readClip();
  assert.equal(notes.length,1);
  assert.equal(notes[0].text,"");
  const tie=render(false,actions,notes);
  assert.match(tie.subtitle!,/Luis Guilherme cruzou da direita.*Luis Suárez cabeceou.*fora de jogo/);
  assert.match(render(false,[withdrawn,review],notes).title!,/anulado por fora de jogo/);
  for (const wrong of [await readClip(clip,"58'"),await readClip(clip+"?"),
    ...await Promise.all(["Sporting","Luis Suárez","invalida","fora de jogo"].map(word=>readClip(clip.replace(word,"outro"))))]) {
    assert.doesNotMatch(render(false,[withdrawn,review],wrong).text,/fora de jogo|cruzou da direita/);
  }
});

const closing={...game,minute:90,home_score:2,coverage:{ready:true,article:"art",bodySource:"100022"},
  stories:[{id:"art",label:"DIRETO | Sporting-Estoril",version:"live"}]};
const end=new Date("2026-12-22T22:52:30Z");
const done={type:{name:"STATUS_FULL_TIME",completed:true}};
const final:Report={...at(true),phase:"finished",feed:undefined,finalFeed:at(true).feed,minute:90,goals};
function fullTime(events=actions) {
  const match=sheet(true,events), c=match.header.competitions[0];
  return JSON.stringify({...match,header:{...match.header,competitions:[{...c,status:done}]}});
}
test("a crónica recupera os lances por ordem e valida o resultado de cada decisão na altura do lance",()=>{
  const text=finalAccount(closing,final,fullTime(),end)!;
  assert.match(text,/Begraoui.*36 minutos[\s\S]*Zalazar.*1-1[\s\S]*57 minutos.*fora de jogo[\s\S]*Luis Guilherme.*2-1/);
  const stale=fullTime().replaceAll("No Goal Sporting Lisbon 1-1","No Goal Sporting Lisbon 2-1");
  assert.doesNotMatch(finalAccount(closing,final,stale,end)!,/fora de jogo|anulou/);
  for(const raw of [JSON.stringify(sheet(true)),fullTime().replace('"completed":true','"completed":false'),
    fullTime().replaceAll("Sporting Lisbon 2, Estoril 1.","Sporting Lisbon 3, Estoril 1."),"{"])
    assert.equal(finalAccount(closing,final,raw,end),undefined);
  assert.equal(finalAccount({...closing,coverage:{...closing.coverage,bodySource:"5555"}},final,fullTime(),end),undefined);
  assert.equal(matchBody(closing,final,fullTime(),end),null);
});
const whistle='<script type="application/ld+json">'+JSON.stringify({"@type":"SportsEvent",startDate:game.kickoff_at,
  url:url.replace("://","://www."),homeTeam:{name:"Sporting CP"},awayTeam:{name:"Estoril Praia"}})+'</script>'+
  '<div class="game-report"><div class="game-report__time">90\x27+6\x27</div>'+
  '<div class="game-report__title">Final segunda parte, Sporting 2, Estoril 1.</div></div>';
test("só a indicação explícita de final da mesma partida pode superar o LIVE da lista",()=>{
  const page='<title>Sporting CP 2-1 Estoril</title>'+whistle;
  assert.ok(corroboratedFullTime(page,url,closing,final));
  for(const other of [page.replace("segunda","primeira"),page.replace("90","45"),page.replace("Final","Fim"),
    page.replace("2-1","1-1"),page.replace("Sporting 2,","Sporting 3,"),page.replace("Estoril 1","Braga 1"),
    page.replace("30482","30483"),page.replace("20:45","21:45"),page.replace("Estoril Praia","Porto"),page+whistle,
    '<div class="game-report">Revisão do VAR</div>'+page,""])
    assert.equal(corroboratedFullTime(other,url,closing,final),false);
  for(const report of [at(true),{...final,finalFeed:undefined},{...final,finalFeed:{...final.finalFeed!,event:"999999"}}])
    assert.equal(corroboratedFullTime(page,url,closing,report),false);
});
test("o fecho publica uma vez, conserva o fora de jogo e tem uma alternativa sem o relato detalhado",async()=>{
  for (const [available,lag] of [[true,false],[false,false],[true,true]]) {
    const events=goals.map((g,i)=>({scoringPlay:true,scoreValue:1,athletesInvolved:[{displayName:g.player}],
      team:i===0?away:home,clock:{displayValue:g.minute+"'"}}));
    const gameData=sheet(true).header;
    const day=JSON.stringify({leagues:[gameData.league],events:[{...gameData,date:game.kickoff_at,status:done,
      competitions:[{...gameData.competitions[0],details:events,status:done}]}]});
    const card='<div class="gameDay"><a href="'+url+'"><div class="gameMatch"><div class="homeTeam"><p>Sporting</p></div>'+
      '<div class="awayTeam"><p>Estoril</p></div><div class="gameTime"><h4>2-1</h4></div>'+
      (lag?'<div class="gameInfo">LIVE</div>':'')+'</div></a></div>';
    const paths:string[]=[],reads:string[]=[];
    const articles:{p_label:string;p_title:string;p_report:string}[]=[];
    const receipt=await runLigaAutomation(async<T>(path:string,init:RequestInit)=>{
      paths.push(path);
      if (path.includes("fixtures"))return [closing] as T[];
      articles.push(JSON.parse(String(init.body)));
      return [{live_revision:5,edited:"stamp",linked:true}] as T[];
    },async path=>{
      reads.push(path);
      if(path.includes("scoreboard"))return day;
      if(path.includes("summary?"))return available?fullTime():"";
      if(path==="https://vsports.pt/")return '<a href="/vsports/competicao/i-liga/31/">Liga</a>';
      if(path.endsWith("/31/"))return '<select><option value="/liga/competicao/i-liga/31/jornadas">2026/27</option></select>';
      if(path.endsWith("/jornadas"))return '<a href="/liga/competicao/i-liga/31/jornadas/4118">15</a>';
      if(path.endsWith("/4118"))return card;
      if(path===url)return '<title>Sporting CP 2-1 Estoril</title>'+(lag?whistle:'')+
        '<div class="game-report"><div class="game-report__time">57\x27</div><div class="game-report__content">'+clip+'</div></div>';
      return "";
    },end);
    assert.deepEqual(paths,["rpc/liga_desk_fixtures_v4","rpc/liga_event_v1"]);
    assert.equal(receipt.chronicles,1);
    assert.equal(articles[0].p_label,"Sporting 2-1 Estoril");
    assert.equal(articles[0].p_title,"Luis Guilherme completa a reviravolta do Sporting");
    assert.match(articles[0].p_report,/62 minutos/);
    if(available)assert.match(articles[0].p_report,/cruzou da direita.*Luis Suárez cabeceou.*fora de jogo/);
    else assert.doesNotMatch(articles[0].p_report,/fora de jogo/);
    assert.equal(reads.filter(x=>x===url).length,1);
  }
});

test("dois relatos adiantados explicam a anulação e ignoram-na quando chega um novo golo válido",async()=>{
  const {reportedCancellation}=await import("./liga-match-sources");
  const players="1. João, 2. José, 3. Pedro, 4. Simão, 5. André, 6. Bruno, 7. Diogo, 8. Rui, 9. Leo, 10. Artur, 14. ";
  const squad=["Sporting",players+forward+".","Suplentes","Por confirmar.","Estoril",players+visitor+".","Suplentes","Por confirmar.",
    "Onzes confirmados pela Liga Portugal."].join("\n\n");
  const live={...game,id:"early",home_score:2,coverage:{ready:true,squad}};
  const report=at(true);
  report.feed!.goals![2]={...goals[2],minute:57,player:forward};
  const board={home:2,away:1,url,live:true};
  const path="/live-ao-minuto/2026-12-22-sporting-estoril-praia/12278353";
  const round='<title>Liga Portugal Betclic 2026/27</title><div class="round"><h3>Jornada 15</h3></div>'+
    '<table><tr><td class="text"><a href="/equipa/1">Sporting</a></td><td class="result_live" id="tdl_12278353">'+
    '<a href="'+path+'">1-1</a></td><td class="text"><a href="/equipa/2">Estoril</a></td></tr></table>';
  const sheet='<link rel="canonical" href="https://www.zerozero.pt'+path+'"><title>Sporting 1-1 Estoril ao Vivo :: Liga Portugal Betclic 2026/27</title>'+
    '<h1>Sporting 1-1 Estoril</h1>Jornada 15 <table><tr><td class="col_minuto">57</td><td class="col_evento">GOLO INVALIDADO Sporting: Luis Suárez cabeceou</td></tr></table>';
  const check=(copy:string,score=report)=>{
    const html='<title>Sporting CP 2-1 Estoril Praia</title>'+[copy,"Decisão do VAR: Não Há Golo Sporting 1-1 Estoril.",
      "GOLO CANCELADO PELO VAR: Luis Suárez marcou mas o golo é invalidado após revisão do VAR."].map(t=>
      '<div class="game-report"><div class="game-report__time">57</div><div class="game-report__title">'+t+'</div></div>').join("");
    return reportedCancellation(live,score,board,now,async u=>u===url?html:u.endsWith(path)?sheet:round);
  };
  const rolled=await check(clip);
  assert.equal(rolled?.title,"Golo de Luis Suárez anulado por fora de jogo");
  assert.match(rolled!.subtitle,/fora de jogo.*57 minutos.*1-1/);
  assert.doesNotMatch((await check(clip.replace("cabeceia","cruza")))!.title,/fora de jogo/);
  assert.equal(await check(clip,at(true)),undefined);
});
