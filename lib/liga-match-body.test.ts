import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { corroboratedGoal, type Fixture, type Report } from "./liga-match-automation";
import { matchBody } from "./liga-match-body";
import { confirmedFault } from "./liga-match-evidence";
import { publishedCopyFor } from "./liga-match-copy";
import { runLigaAutomation } from "./liga-match-runner";

const story={id:"art",label:"DIRETO | Braga-Porto",version:"antes"};
const fixture:Fixture={competition_slug:"liga-portugal",home:"Braga",away:"FC Porto",kickoff_at:"2026-12-22T18:45Z",round_no:15,
  id:"m",matchday_id:"round",season:"2026/27",status:"live",home_score:0,away_score:0,live_revision:3,
  minute:27,live_base_minute:27,is_clock_running:true,live_started_at:"2026-12-22T19:12Z",
  coverage:{article:"art",ready:true},stories:[story],archive:[{...story,image:"image",caption:"Arquivo"}]};
const now=new Date(fixture.live_started_at!);
const feed={event:"100022",home:"10",away:"20",kickoff:Date.parse(fixture.kickoff_at)};
const report:Report={date:"2026-12-22",phase:"live",minute:27,added:false,feed,home:0,away:0};
const player=(displayName:string)=>({athlete:{displayName}});
const clubs=[{id:"10",displayName:"Braga"},{id:"20",displayName:"FC Porto"}];
const scorers=[{player:"Luís Reis",minute:25,added:0,side:"home" as const,penalty:false}];
const goal:Report={...report,home:1,feed:{...feed,goals:scorers}};
function row(id:string,kind:string,text:string,minute=25,team=0,people=["Luís Reis"]) {
  const time={displayValue:minute+"'"};
  return {text,time,play:{id,type:{type:kind},text,team:clubs[team],period:{number:1},clock:time,
    participants:people.map(player)}};
}
const post=row("133","shot-hit-woodwork","Luís Reis (Braga) hits the bar with a header from the centre of the box.");
const goalPlay=row("134","goal","Goal! Braga 1, FC Porto 0. Luís Reis (Braga) right footed shot from outside the box.");
function json(r:Report,commentary:ReturnType<typeof row>[],shots?:number[][]) {
  return JSON.stringify({header:{id:feed.event,season:{year:2026},league:{slug:"por.1"},
    competitions:[{id:feed.event,date:fixture.kickoff_at,commentaryAvailable:true,
      status:{type:{name:r.phase==="halftime"?"STATUS_HALFTIME":"STATUS_FIRST_HALF"},displayClock:r.minute+"'",period:1},
      competitors:clubs.map((team,i)=>({team,score:String(i?r.away:r.home),homeAway:i?"away":"home"}))}]},
    rosters:clubs.map((team,i)=>({team,roster:(i?["Diogo Franco","Marco Silva"]:["Luís Reis","Artur Nunes"]).map(player)})),
    boxscore:{teams:clubs.map((team,i)=>({team,statistics:["totalShots","shotsOnTarget","possessionPct","redCards"]
      .map((name,k)=>({name,displayValue:String(shots?.[i][k])}))}))},commentary});
}
test("um 0-0 muda com uma bola na barra, uma defesa ou um desequilíbrio real, sem inventar domínio",()=>{
  const save=row("130","shot-on-target","Attempt saved. Luís Reis (Braga) left footed shot from outside the box is saved by Diogo Franco (FC Porto).",14);
  const a=matchBody(fixture,report,json(report,[save,post,post]),now)!;
  assert.match(a.title!,/barra/);
  assert.match(a.text,/Diogo Franco defendeu/);
  assert.deepEqual(a.sources,["133","130"]);
  assert.equal(matchBody(fixture,report,json(report,[],[[1,0,72],[1,1,28]]),now),null);
  const stats=json(report,[],[[2,2,38],[0,0,62]]);
  assert.match(matchBody(fixture,report,stats,now)!.text,/Porto teve mais bola, mas não rematou/);
  assert.equal(matchBody({...fixture,coverage:{bodyCursor:13000}},report,stats,now),null);
  assert.equal(matchBody({...fixture,coverage:{bodyIntroUntil:12500}},report,json(report,[post]),now),null);
});
test("autor e remate exigem a mesma partida, resultado, plantel e confirmação da sequência",()=>{
  const m={...fixture,home_score:1};
  const source=json(goal,[goalPlay]);
  const b=matchBody(m,goal,source,now)!;
  assert.match(b.text,/Luís Reis abriu.*25 minutos.*pé direito de fora da área/);
  assert.doesNotMatch(b.text,/erro|falha|assistência/);
  for(const raw of [source.replace("por.1","por.2"),source.replace("18:45","18:46"),
    source.replace("Luís Reis","Outro"),source.replace("100022","100023"),"{",json(goal,[post])])
    assert.equal(matchBody(m,goal,raw,now),null);
  assert.equal(matchBody(fixture,goal,source,now),null);
  assert.equal(matchBody(m,report,source,now),null);
  const sheet='<title>Braga 1-0 FC Porto</title><div><div class="game-report__time">25\\x27</div><div class="game-report__content"><div class="game-report__subtitle">Golo! Braga 1, FC Porto 0. Luís Reis marcou.</div></div></div>'.replace("\\x27","'");
  assert.ok(corroboratedGoal(sheet,m,goal));
  assert.ok(!corroboratedGoal(sheet.replace("Luís Reis","Outro"),m,goal));
  assert.ok(!corroboratedGoal(sheet.replace("1-0","0-0"),m,goal));
});
test("o penálti identifica infrator e vítima apenas com os dois registos da falta",()=>{
  const r={...goal,feed:{...feed,goals:[{...scorers[0],penalty:true}]}};
  const m={...fixture,home_score:1};
  const offence=row("123","foul","Penalty Braga. Artur Nunes draws a foul in the penalty area.",23,1,["Diogo Franco","Artur Nunes"]);
  const detail={...offence,text:"Penalty conceded by Diogo Franco (FC Porto) after a foul in the penalty area."};
  const kick=row("124","penalty---scored","Goal! Braga 1, FC Porto 0. Luís Reis (Braga) converts the penalty with a right footed shot.");
  const b=matchBody(m,r,json(r,[detail,offence,kick]),now)!;
  assert.match(b.subtitle!,/Diogo Franco fez falta sobre Artur Nunes/);
  assert.match(b.text,/penálti de pé direito/);
  assert.doesNotMatch(matchBody(m,r,json(r,[offence,kick]),now)!.text,/Franco/);
});
test("duas fontes do mesmo encontro têm de atribuir o erro ao mesmo adversário",()=>{
  const g=matchBody({...fixture,home_score:1},goal,json(goal,[goalPlay]),now)!.check!;
  const page="https://www.abola.pt/futebol/jogo/braga-porto-123456/liveblog";
  const meta={"@graph":[{"@type":"SportsEvent","@id":"game",mainEntityOfPage:{"@id":page},name:"Liga Portugal Betclic Jornada 15",
    startDate:fixture.kickoff_at,description:"Braga vs. FC Porto"},{"@type":"LiveBlogPosting",mainEntityOfPage:{"@id":page},about:{"@id":"game"},dateModified:now}]};
  const blog='<link rel="canonical" href="'+page+'"><script type="application/ld+json">'+JSON.stringify(meta)+
    '</script><div wire:key="post-42">25\\x27 Golo Luís Reis aproveita erro de Franco.</div>'.replace("\\x27","'");
  const other='<article><h2><a href="/jogos-em-direto/231/braga-vs-porto">Luís Reis marca após falha de Franco</a></h2> 15.ª jornada da Liga Betclic</article>';
  assert.equal(confirmedFault(fixture,g,page,blog,other,now)?.name,"Diogo Franco");
  for (const bad of [other.replace("Franco","Silva"),other.replace("15.","12."),other.replace("após","sem"),""])
    assert.equal(confirmedFault(fixture,g,page,blog,bad,now),null);
});
test("a chamada publicada só prevalece no mesmo jogo, fase, revisão compatível e resultado",()=>{
  const headline={...story,title:"O remate à barra",subtitle:"Remate aos 25 minutos",status:"live",live_revision:3,home_score:0,away_score:0};
  assert.equal(publishedCopyFor(story.label,fixture,headline),headline);
  assert.equal(publishedCopyFor(story.label,{...fixture,home_score:1},headline),null);
  assert.equal(publishedCopyFor(story.label,{...fixture,status:"halftime"},headline),null);
  assert.equal(publishedCopyFor("DIRETO | Porto-Braga",fixture,headline),null);
});
test("mesmo sem mexer no relógio o ciclo escreve uma só vez e entrega a versão à fotografia",async()=>{
  for (const mode of ["normal","repetido","manual","golo"]) {
    const scored=mode==="golo", r=scored?goal:report;
    const source=json(r,[scored?goalPlay:post]);
    const hash=createHash("sha256").update(matchBody(fixture,report,json(report,[post]),now)!.text+"\n\n").digest("hex");
    const m={...fixture,coverage:{...fixture.coverage,bodyHash:mode==="repetido"?hash:undefined,bodyBlocked:mode==="manual"}};
    const pages=['<a href="/vsports/competicao/i-liga/31/">Liga</a>',
      '<select><option value="/liga/competicao/i-liga/31/jornadas">2026/27</option></select>',
      '<a href="/liga/competicao/i-liga/31/jornadas/4118">15</a>',
      '<div class="gameDay"><a href="/liga/jogo/i-liga/braga-porto/20480"><div class="gameMatch"><div class="homeTeam"><p>Braga</p></div><div class="awayTeam"><p>FC Porto</p></div><div class="gameTime"><h4>'+r.home+'-0</h4></div><div class="gameInfo">LIVE</div></div></a></div>'];
    const sheet=JSON.parse(source).header;
    if (scored) sheet.competitions[0].details=[{scoringPlay:true,scoreValue:1,team:clubs[0],clock:goalPlay.time,athletesInvolved:[{displayName:"Luís Reis"}]}];
    const day=JSON.stringify({leagues:[sheet.league],events:[{...sheet,date:fixture.kickoff_at,status:sheet.competitions[0].status}]});
    const writes:string[]=[], versions:string[]=[];
    const result=await runLigaAutomation(async<T>(path:string,init:RequestInit)=>{
      if(path.includes("fixtures"))return [m] as T[];
      writes.push(path);
      if (path.includes("score_copy")) return [{live_revision:4,edited:"score"}] as T[];
      const data=JSON.parse(String(init.body));
      assert.equal(data.p_version,scored?4:3);
      assert.equal(data.p_edited,scored?"score":"antes");
      return [{edited:"depois",heading:true}] as T[];
    },async url=>url.includes("scoreboard")?day:url.includes("summary?")?source:pages.shift()??"",now,async rows=>{
      versions.push(rows[0].archive![0].version);
      return {looking:1,changed:0,review:0,failed:0};
    });
    const expected=mode==="normal" || scored;
    assert.equal(result.bodies.changed,expected?1:0,mode);
    assert.deepEqual(versions,[expected?"depois":"antes"]);
    assert.equal(writes.length,scored?2:expected?1:0);
  }
});

test("o intervalo reconstrói os golos e o balanço em vez de promover a última defesa",()=>{
  const half:Report={...goal,minute:45,phase:"halftime"};
  const m:Fixture={...fixture,home_score:1,status:"halftime",is_clock_running:false};
  const save=row("187","shot-on-target","Attempt saved. Artur Nunes (Braga) left footed shot is saved by Diogo Franco (FC Porto).",44,0,["Artur Nunes"]);
  for (const bodyIntroUntil of [0,13000]) {
    const b=matchBody({...m,coverage:{bodyIntroUntil}},half,json(half,[goalPlay,save],[[8,4,50],[6,2,50]]),
      new Date("2026-12-22T19:33Z"))!;
    assert.match(b.subtitle!,/Reis adiantou o Braga de fora da área/);
    assert.match(b.subtitle!,/quatro/);
    assert.doesNotMatch(b.subtitle!,/Artur Nunes|44 minutos/);
    assert.match(b.text,/Diogo Franco defendeu/);
    assert.equal(b.text.includes("Luís Reis"),!bodyIntroUntil);
  }
  const restart={...goal,minute:46};
  const second=JSON.parse(json(restart,[goalPlay,save],[[8,4,50],[6,2,50]]));
  second.header.competitions[0].status={type:{name:"STATUS_SECOND_HALF"},period:2,displayClock:"46'"};
  const update=matchBody({...fixture,home_score:1,coverage:{bodyIntroUntil:13000}},restart,JSON.stringify(second),
    new Date("2026-12-22T19:49Z"))!;
  assert.doesNotMatch(update.title!,/intervalo/);
  assert.match(update.subtitle!,/Reis.*fora da área/);
  assert.match(update.text,/Diogo Franco defendeu/);
  assert.doesNotMatch(update.text,/intervalo|Luís Reis/);
  const nil:Report={...report,minute:45,phase:"halftime"};
  const b=matchBody({...m,home_score:0},nil,json(nil,[post,save],[[5,1,55],[3,0,45]]),
    new Date("2026-12-22T19:33Z"))!;
  assert.match(b.subtitle!,/barra/);
  assert.match(b.subtitle!,/baliza/);
  assert.doesNotMatch(b.subtitle!,/Artur Nunes/);
});

test("síntese da reviravolta, empate e primeira parte sem ocasiões",async()=>{
  const {intervalSummary}=await import("./liga-match-interval");
  const goals=[{...scorers[0],minute:11,way:"de cabeça"},
    {side:"away" as const,player:"José Brito",minute:19,added:0,way:"após um canto"},
    {side:"away" as const,player:"Marco Silva",minute:32,added:0,way:"de penálti"}];
  const teams=["Braga","Porto"],stats=[{shots:6,on:2},{shots:9,on:5}];
  const b=intervalSummary(teams,[1,2],goals,stats,[])!;
  assert.match(b.title,/Porto dá a volta/);
  assert.match(b.subtitle,/Reis.*cabeça.*Brito.*canto.*Silva.*penálti.*cinco/);
  assert.ok(b.subtitle.length<190);
  assert.match(intervalSummary(teams,[1,1],goals.slice(0,2),stats,[])!.subtitle,/empatou/);
  assert.equal(intervalSummary(teams,[1,0],goals,stats,[]),null);
  assert.match(intervalSummary(teams,[0,0],[],[{shots:0,on:0},{shots:0,on:0}],[])!.subtitle,/Nenhuma/);
});

test("uma defesa muda a manchete aos 0-0 e o relato identifica o cruzamento, o remate e o guarda-redes",()=>{
  const header=row("201","shot-blocked","Attempt saved. Luís Reis (Braga) header from a difficult angle on the left is saved in the centre of the goal by Diogo Franco (FC Porto). Assisted by Artur Nunes with a cross.",5,0,["Luís Reis","Artur Nunes"]);
  const miss=row("202","shot-off-target","Attempt missed. Luís Reis (Braga) right footed shot from very close range is too high following a corner.",5);
  const a=matchBody(fixture,report,json(report,[header,miss]),now)!;
  assert.equal(a.title,"Diogo Franco trava cabeceamento de Luís Reis");
  assert.match(a.subtitle!,/5 minutos.*cruzamento de Artur Nunes.*cabeceou.*esquerda.*Diogo Franco defendeu/);
  assert.match(a.text,/canto.*pé direito.*por cima da barra/);
  assert.equal(matchBody(fixture,report,json(report,[header]).replaceAll("by Diogo Franco","by Outro"),now),null);
});

test("uma descrição provisória só entra se o jogador, o clube, o minuto e o desfecho coincidirem",()=>{
  const shot=row("203","shot-on-target","Attempt saved. Luís Reis (Braga) left footed shot from outside the box is saved.",11);
  const label="Luís Reis (Braga) Shot On Target at 11'";
  shot.play.text=label;
  const raw=json(report,[shot]);
  const result=matchBody(fixture,report,raw,now)!;
  assert.match(result.subtitle!,/11 minutos.*pé esquerdo de fora da área/);
  assert.doesNotMatch(result.text,/Attempt|saved/);
  for (const bad of ["Artur Nunes (Braga)","Luís Reis (Porto)","Luís Reis (Braga) Shot Off Target at 11'",label.replace("11","12")])
    assert.equal(matchBody(fixture,report,raw.replace(label,bad),now),null);
});

test("com um golo confirmado o relato continua com cortes, substituições e remates sem apagar o marcador",()=>{
  const blocked=row("204","shot-blocked","Attempt blocked. Artur Nunes (Braga) header from the centre of the box is blocked.",26,0,["Artur Nunes"]);
  const change=row("205","substitution","Substitution, FC Porto. Marco Silva replaces Diogo Franco.",26,1,["Marco Silva","Diogo Franco"]);
  const b=matchBody({...fixture,home_score:1},goal,json(goal,[goalPlay,blocked,change]),now)!;
  assert.match(b.text,/Artur Nunes cabeceou.*intercetada/);
  assert.match(b.text,/Porto trocou Diogo Franco por Marco Silva/);
  assert.match(b.text,/abriu o marcador/);
  assert.match(b.title!,/vantagem/);
});

test("um vólei confirmado mantém o relato, distingue o bis e só atribui a bicicleta ao golo verificado",()=>{
  const first=row("301","goal","Goal! Braga 1, FC Porto 0. Luís Reis (Braga) right footed shot.",5);
  const tie=row("302","goal","Goal! Braga 1, FC Porto 1. Marco Silva (FC Porto) header.",12,1,["Marco Silva"]);
  const second=row("303","goal---volley","Goal! Braga 2, FC Porto 1. Luís Reis (Braga) right footed shot from the centre of the box. Assisted by Artur Nunes with a cross.",22,0,["Luís Reis","Artur Nunes"]);
  const later=row("304","shot-on-target","Attempt saved. Luís Reis (Braga) left footed shot from outside the box is saved by Diogo Franco (FC Porto).",26);
  const r:Report={...report,home:2,away:1,feed:{...feed,goals:[{...scorers[0],minute:5},
    {...scorers[0],player:"Marco Silva",minute:12,side:"away"},{...scorers[0],minute:22}]}};
  const source=JSON.parse(json(r,[first,tie,second,later]));
  source.rosters[0].roster[1].stats=[{name:"goalAssists",value:1}];
  const m={...fixture,home_score:2,away_score:1};
  const raw=JSON.stringify(source);
  const plain=matchBody(m,r,raw,now)!;
  assert.deepEqual(plain.volleys,[2]);
  assert.match(plain.title!,/bisa/);
  assert.match(plain.text,/Diogo Franco defendeu/);
  assert.doesNotMatch(plain.text,/bicicleta/);
  assert.doesNotMatch(matchBody(m,r,raw,now,undefined,new Set([0]))!.text,/bicicleta/);
  const rich=matchBody(m,r,raw,now,undefined,new Set([2]))!;
  const generic=raw.replaceAll("goal---volley","goal");
  const pending=matchBody(m,r,generic,now)!;
  assert.deepEqual(pending.volleys,[2]);
  assert.doesNotMatch(pending.text,/bicicleta/);
  const proven=matchBody(m,r,generic,now,undefined,new Set([2]))!;
  assert.match(proven.title!,/bisa de bicicleta/);
  const logged={...m,coverage:{...m.coverage,techniques:proven.sources.filter(k=>k.startsWith("bike:"))}};
  assert.match(matchBody(logged,r,generic,now)!.text,/bicicleta/);
  assert.doesNotMatch(matchBody(logged,r,generic.replaceAll("right footed shot","header"),now)!.text,/bicicleta/);
  assert.match(rich.title!,/bisa de bicicleta/);
  assert.match(rich.subtitle!,/22 minutos.*cruzamento de Artur Nunes.*2-1.*pontapé de bicicleta/);
  assert.match(rich.text,/Artur Nunes cruzou e Luís Reis marcou de bicicleta/);
  assert.equal(matchBody(m,r,raw.replace("goal---volley","goal---cancelled"),now),null);
});

test("a confirmação resiste à indisponibilidade da segunda fonte e não passa a outro jogador ou jogo", async()=>{
  const {provisionalReport}=await import("./liga-match-report");
  const volley=row("418","goal---volley","Goal! Braga 1, FC Porto 0. Luís Reis (Braga) right footed shot from the centre of the box.");
  const goals=[{...scorers[0],volley:true}];
  const r={...goal,feed:{...feed,goals}}, m={...fixture,home_score:1};
  const source=json(r,[volley]);
  const first=matchBody(m,r,source,now,undefined,new Set([0]))!;
  const techniques=first.sources.filter(k=>k.startsWith("bike:"));
  assert.equal(techniques.length,1);
  const known={...m,coverage:{...m.coverage,techniques}};
  const next=matchBody(known,r,source,now)!;
  assert.equal(next.volleys,undefined);
  assert.match(next.text,/bicicleta/);
  assert.equal(next.text,first.text);
  assert.doesNotMatch(matchBody({...known,id:"other"},r,source,now)!.text,/bicicleta/);
  const final={...r,goals,phase:"finished" as const};
  assert.match(provisionalReport(known,1,0,final).body,/bicicleta/);
  for (const change of [{player:"Artur Nunes"},{minute:26},{volley:false}])
    assert.doesNotMatch(provisionalReport(known,1,0,{...final,goals:[{...goals[0],...change}]}).body,/bicicleta/);
  assert.doesNotMatch(provisionalReport(known,0,0,final).body,/bicicleta/);
});

test("o intervalo conta a sequência e mantém o nome de jogo, a bicicleta e a recarga",async()=>{
  const {intervalSummary}=await import("./liga-match-interval");
  const goals=["Samu Aghehowa","Óscar Aranda","Samu Aghehowa","Borja Sainz"].map((player,i)=>({
    player,minute:[15,26,30,45][i],added:i===3?2:0,side:i===1?"home" as const:"away" as const,
    way:["no centro da área","de fora da área","de bicicleta","na recarga"][i]}));
  const result=intervalSummary(["Famalicão","Porto"],[1,3],goals,[{shots:3,on:1},{shots:10,on:7}],[])!;
  assert.match(result.title,/Samu bisa de bicicleta.*Porto.*3-1/);
  assert.match(result.subtitle,/Samu adiantou o Porto.*Aranda empatou de fora da área.*Samu bisou de bicicleta.*Sainz fez o 1-3 na recarga/);
  assert.doesNotMatch(result.subtitle,/Aghehowa|\(2\)/);
});

test("a recarga exige duas ações consecutivas próximas, no mesmo lance",()=>{
  const shot=row("411","shot-on-target","Attempt saved. Luís Reis (Braga) right footed shot is saved by Diogo Franco (FC Porto).");
  const finish=row("412","goal","Goal! Braga 1, FC Porto 0. Luís Reis (Braga) right footed shot from very close range.");
  const value=(seconds:number,interrupted=false)=>{
    const data=JSON.parse(json(goal,[shot,finish]));
    data.commentary[0].play.wallclock="2026-12-22T19:09:10Z";
    data.commentary[1].play.wallclock="2026-12-22T19:09:"+seconds+"Z";
    if(interrupted)data.commentary.splice(1,0,{text:"Break"});
    return matchBody({...fixture,home_score:1},goal,JSON.stringify(data),now)!;
  };
  assert.match(value(13).text,/Luís Reis fez o 1-0 na recarga.*Diogo Franco defender/);
  assert.equal(value(13).text.split("Diogo Franco").length,2);
  assert.doesNotMatch(value(20).text,/recarga/);
  assert.doesNotMatch(value(13,true).text,/recarga/);
});

test("depois de um golo uma bola na barra também pode abrir, sem perder o resultado",()=>{
  const later=row("433","shot-hit-woodwork","Luís Reis (Braga) hits the bar with a header from the centre of the box.",27);
  const result=matchBody({...fixture,home_score:1},goal,json(goal,[goalPlay,later]),now)!;
  assert.match(result.title!,/barra/);
  assert.match(result.subtitle!,/27 minutos.*Braga vence por 1-0/);
  assert.match(result.text,/abriu o marcador/);
});

test("o livre direto, um cabeceamento e outros subtipos de golo não bloqueiam as jogadas seguintes",()=>{
  for (const [type,how] of [["goal---free-kick","from a free kick with a right footed shot to the bottom right corner"],
    ["goal---header","header from the centre of the box"],["goal---long-range","right footed shot from outside the box"]]) {
    const play=row("456",type,"Goal! Braga 1, FC Porto 0. Luís Reis (Braga) "+how+".");
    const result=matchBody({...fixture,home_score:1},goal,json(goal,[play]),now)!;
    assert.ok(result);
    if(type==="goal---free-kick"){
      assert.match(result.title!,/livre direto/);
      assert.match(result.subtitle!,/25 minutos.*1-0.*livre direto.*pé direito.*poste/);
    } else assert.doesNotMatch(result.text,/livre direto/);
    assert.equal(matchBody({...fixture,home_score:1},goal,json(goal,[{...play,play:{...play.play,type:{type:"goal---disallowed"}}}]),now),null);
  }
});

test("o detalhe imediato do golo tem de reproduzir o marcador desse lance e a identidade do autor",()=>{
  const label="Luís Reis (Braga) Goal at 25'";
  const short={...goalPlay,play:{...goalPlay.play,text:label}};
  const m={...fixture,home_score:1};
  const source=json(goal,[short]);
  assert.match(matchBody(m,goal,source,now)!.text,/pé direito de fora da área/);
  for (const bad of [source.replace("Braga 1","Braga 2"),source.replace("Porto 0","Porto 1"),
    source.replace("Braga 1","Sporting 1"),source.replace("Luís Reis (Braga) right","Artur Nunes (Braga) right"),
    source.replace("Braga) right","Porto) right"),source.replace(label,label.replace("25","15")),
    source.replace("shot from","shot ruled out from"),source.replace("shot from","shot after a penalty from")]) {
    assert.equal(matchBody(m,goal,bad,now),null);
  }
});
test("o terceiro golo do mesmo jogador identifica os dois primeiros e distingue os adversários",()=>{
  const goals=[4,8,15,20,22,25].map((minute,i)=>({...scorers[0],minute,side:i%2?"home" as const:"away" as const,
    player:i%2?"Luís Reis":"Marco Silva"}));
  const plays=goals.map((g,i)=>row(String(100+i),"goal","Goal! Braga "+Math.floor((i+1)/2)+", FC Porto "+(Math.floor(i/2)+1)+". "+
    g.player+" ("+(i%2?"Braga":"FC Porto")+") right footed shot from the centre of the box.",g.minute,i%2?0:1,[g.player]));
  plays[5].play.text="Luís Reis (Braga) Goal at 25'";
  const r={...report,home:3,away:3,feed:{...feed,goals}};
  const rich=matchBody({...fixture,home_score:3,away_score:3},r,json(r,plays),now)!;
  assert.match(rich.title!,/Luís Reis marca pela terceira vez e empata para o Braga/);
  assert.match(rich.subtitle!,/3-3.*8 e aos 20 minutos/);
  assert.doesNotMatch(rich.subtitle!,/4 minutos|15 minutos|22 minutos/);
});
test("um remate de longe ao ângulo distingue-se de um remate rasteiro ou desviado",()=>{
  const text="Goal! Braga 1, FC Porto 0. Luís Reis (Braga) right footed shot from outside the box to the top right corner.";
  const shot=(t:string)=>matchBody({...fixture,home_score:1},goal,json(goal,[row("444","goal",t)]),now)!;
  assert.match(shot(text).title!,/acerta no ângulo e põe o Braga em vantagem/);
  assert.match(shot(text).subtitle!,/1-0.*fora da área ao ângulo superior direito/);
  assert.doesNotMatch(shot(text.replace("top","bottom")).title!,/ângulo/);
  assert.doesNotMatch(shot(text.replace("outside","the centre of")).title!,/ângulo/);
});
