import assert from "node:assert/strict";
import test from "node:test";
import { GET } from "../app/api/public/matches/summaries/route";
import { dailyReports, type Fixture } from "./liga-match-automation";
import { fixtureNumber, lineupCopy, officialSheet, previewFor } from "./liga-match-lineups";
import { provisionalReport } from "./liga-match-report";
import { runLigaAutomation } from "./liga-match-runner";
import { pendingPublicationIds } from "./public-match-strip-live-refresh";
import { withMatchLead, type PublicMatchdayPhysicalSpecialSlot } from "./public-matchday-physical";

const id="11111111-1111-4111-8111-111111111111";
const ref={id:"story",label:"CONFERÊNCIA DE IMPRENSA | Antevisão do Famalicão-Porto",
  version:"2026-12-20T20:55Z",slot:3,press:id};
const game:Fixture={competition_slug:"liga-portugal",id,season:"2026/27",round_no:15,matchday_id:"round",
  home:"Famalicão",away:"FC Porto",kickoff_at:"2026-12-21T20:45:00Z",status:"scheduled",
  live_revision:0,minute:null,is_clock_running:false,live_started_at:null,live_base_minute:null,
  home_score:null,away_score:null,coverage:{source:5,previews:[ref]}};
const at=(age:number)=>new Date(Date.parse(game.kickoff_at)+age*60000);
function sheet(count=11,duplicate=false,wrongTeam=false,bench=12) {
  const values:unknown[]=[];
  const add=(value:unknown)=>values.push(value)-1;
  const club=(name:string,team:string)=>add({name:add(name),external_id:add(team)});
  const home=club("FC Famalicão","1"),away=club("FC Porto","2");
  const players=(team:number,offset:number)=>add(Array.from({length:count+bench},(_,i)=>add({
    external_id:add(offset+(duplicate ? 1 : i)),name:add(i===0?"José António":i<count?"João Mendes":"Suplente"),
    team:wrongTeam?home:team,intervenientType:add(i<count?1:2),kitNumber:add(i+1),captain:add(i===4),
    position:add(i===0?"Guarda-Redes":"Defesa")
  })));
  add({id:add("5"),competition:add({id:add("ligaportugalbetclic")}),round:add({id:add(15)}),
    status:add(2),date:add(game.kickoff_at),fixtureDateIsDefined:add(true),homeTeam:home,awayTeam:away,
    homeTeamPlayers:players(home,100),awayTeamPlayers:players(away,200)});
  add({seasonCode:add("20262027"),competitionName:add("ligaportugalbetclic"),matchweekNumber:add(15),
    fixtureNumber:add(5),fixtureDate:add(game.kickoff_at),homeTeam:home,awayTeam:away});
  return '<script type="application/json" id="__NUXT_DATA__">'+JSON.stringify(values)+'</script>';
}
test("a ficha tem de coincidir com a jornada, as equipas, a hora e os 22 titulares distintos",()=>{
  assert.equal(fixtureNumber(sheet(),game),5);
  assert.equal(officialSheet(sheet(),game,5)?.teams?.away.length,11);
  for (const html of [sheet(0),sheet(10),sheet(12),sheet(11,true),sheet(11,false,true),sheet().replace("José António","<script>"),""]) {
    assert(!officialSheet(html,game,5)?.teams);
  }
  for(const m of [{...game,round_no:16},{...game,home:game.away,away:game.home},{...game,kickoff_at:at(1).toISOString()}]){
    assert.equal(fixtureNumber(sheet(),m),null);
    assert.equal(officialSheet(sheet(),m,5),null);
  }
  assert.equal(officialSheet(sheet(),game,6),null);
});
test("separa os bancos e usa o nome de jogo da ficha do próprio jogador",()=>{
  const input = JSON.parse(sheet().split(">")[1].split("<")[0]);
  const gameData = input.find((v:Record<string,number>)=>v.homeTeamPlayers);
  const rows = input[gameData.homeTeamPlayers].map((i:number)=>input[i]);
  const add = (value:unknown)=>input.push(value)-1;
  const profile = (id:string, shirt:number, name:string, known:string) => add({
    external_id:add(id), shirtNumber:add(shirt), name:add(name), fullName:add(name), shirtName:add(known)
  });
  input[rows[1].external_id]=81410;
  input[rows[1].name]="Pedro Francisco";
  input[rows[11].name]="João Almeida";
  profile("111",12,"João Almeida","Joca");
  profile("112",12,"João Almeida","Outro");
  const read = ()=>officialSheet('<script id="__NUXT_DATA__">'+JSON.stringify(input)+'</script>',game,5)?.teams;
  const teams=read()!;
  assert.equal(teams.home[1].name,"Pedro Bondo");
  assert.equal(teams.homeBench[0].name,"Joca");
  assert.equal(teams.awayBench[0].name,"Suplente");
  assert.equal(teams.home.length+teams.away.length,22);
  assert.equal(teams.homeBench.length+teams.awayBench.length,24);
  assert.match(lineupCopy(game,teams).lineups,/Suplentes\n\n12\. Joca,/);
  profile("111",12,"João Almeida","Outro");
  assert.equal(read()!.homeBench[0].name,"João Almeida");
  input[rows[1].name]="Outro atleta";
  assert.equal(read()!.home[1].name,"Outro atleta");
  input[rows[11].kitNumber]=1;
  assert.equal(read(),null);
  input[rows[11].kitNumber]=12;
  input[rows[11].external_id]=200;
  assert.equal(read(),null);
  input[rows[11].external_id]=111;
  rows[11].team=gameData.awayTeam;
  assert.equal(read(),null);
});
test("publica os suplentes inscritos sem inventar jogadores ou exigir doze",()=>{
  for (const n of [0,7,12]) {
    const teams=officialSheet(sheet(11,false,false,n),game,5)!.teams!;
    const copy=lineupCopy(game,teams);
    assert.equal(teams.homeBench.length,n);
    assert.equal(copy.lineups.match(/\n\nSuplentes\n\n/g)?.length,2);
    assert.equal(copy.lineups.includes("Por confirmar."),n===0);
    assert.equal(copy.lineups.match(/\(cap\.\)/g)?.length,2);
    assert.ok(copy.lineups.length < 2100);
  }
});
test("rever um onze publicado acrescenta os bancos sem trocar de artigo nem apagar dados em falta",async()=>{
  const story={...ref,label:"ONZES | Famalicão-Porto"};
  const fixture={...game,stories:[story],coverage:{source:5,article:story.id,ready:true}};
  for (const n of [0,12]) {
    const calls:string[]=[];
    const result=await runLigaAutomation(async<T>(path:string,init:RequestInit)=>{
      if (path.includes("fixtures")) return [fixture] as T[];
      const request=JSON.parse(String(init.body));
      calls.push(path);
      assert.equal(request.p_article,story.id);
      assert.equal(request.p_edited,story.version);
      assert.equal(request.p_old_label,story.label);
      assert.match(request.p_copy.lineups,/Suplentes/);
      return [{published:true}] as T[];
    },async()=>sheet(11,false,false,n),at(-20));
    assert.deepEqual(calls,n ? ["rpc/liga_lineups_v2"] : []);
    assert.equal(result.failedCount,0);
    assert.equal(result.lineups,n ? 1 : 0);
  }
});
test("a lateral, a outra conferência e os pares ambíguos ficam protegidos",()=>{
  assert.equal(previewFor(game),ref);
  for (const previews of [[{...ref,slot:5}],[{...ref,press:"outro"}],[ref,{...ref,id:"2"}],
    [{...ref,label:"CONFERÊNCIA DE IMPRENSA | Antevisão do Porto-Famalicão"}]]) {
    assert.equal(previewFor({...game,coverage:{previews}}),null);
  }
});
test("Rio Ave-Benfica: a manchete decide entre as duas conferências do jogo",()=>{
  const label="CONFERÊNCIA DE IMPRENSA | Antevisão do Rio Ave-Benfica";
  const marco={...ref,id:"marco",slot:1,label};
  const vasco={...ref,id:"vasco",slot:2,label};
  const choose=(previews:typeof ref[])=>previewFor({...game,home:"Rio Ave",away:"Benfica",coverage:{previews}});
  const explicit={...vasco,label:"ANTEVISÃO | Rio Ave-Benfica"};
  assert.equal(choose([vasco,marco]),marco);
  assert.equal(choose([marco,explicit]),marco);
  assert.equal(choose([{...marco,slot:2},{...vasco,slot:1}])?.id,vasco.id);
  assert.equal(choose([{...marco,slot:3},vasco]),null);
  assert.equal(choose([{...marco,slot:3},explicit]),explicit);
  assert.equal(choose([marco,{...vasco,slot:1}]),null);
  assert.equal(choose([{...marco,press:"outro"},vasco]),vasco);
  assert.equal(choose([{...ref,slot:1},vasco]),vasco);
});
test("os onzes saem só na manchete e o direto já associado mantém o seu endereço",async()=>{
  const lead={...ref,id:"lead",slot:1};
  const both={...game,coverage:{...game.coverage,previews:[ref,lead]}};
  assert.equal(previewFor({...both,stories:[{...ref,label:"DIRETO | Famalicão-Porto"}]}),null);
  const writes:string[]=[];
  const result=await runLigaAutomation(async<T>(path:string,init:RequestInit)=>{
    if(path.includes("fixtures"))return [both] as T[];
    const data=JSON.parse(String(init.body));
    writes.push(path+":"+data.p_article);
    return [{published:true}] as T[];
  },async()=>sheet(),at(-45));
  assert.deepEqual(writes,["rpc/liga_lineups_v2:lead"]);
  assert.equal(result.lineups,1);
});
test("antes da bola rolar só consulta a Liga e só publica com os dois onzes",async()=>{
  for (const age of [-100,-90,-60,-5]) {
    const reads:string[] = [], writes:string[] = [];
    const result=await runLigaAutomation(async<T>(path:string,init:RequestInit)=>{
      if(path.includes("fixtures"))return [game] as T[];
      writes.push(path);
      const data=JSON.parse(String(init.body));
      assert.equal(data.p_article,ref.id);
      assert.equal(data.p_copy.label,"ONZES | Famalicão-Porto");
      assert.match(data.p_copy.subtitle,/20h45/);
      assert.equal(data.p_copy.lineups.match(/\n\nSuplentes\n\n/g)?.length,2);
      assert.equal(data.p_copy.lineups.match(/\d+\. Suplente/g)?.length,24);
      assert.deepEqual(data.p_players.home,Array.from({length:11},(_,i)=>100+i));
      assert.equal(data.p_players.home.length+data.p_players.away.length,22);
      return [{published:true}] as T[];
    },async url=>{reads.push(url);return age===-90?sheet(0):sheet();},at(age));
    assert.deepEqual(reads,age < -90 ? []:["https://www.ligaportugal.pt/match/20262027/ligaportugalbetclic/15/5"]);
    assert.deepEqual(writes,age <= -90 ? []:["rpc/liga_lineups_v2"]);
    assert.equal(result.lineups,writes.length);
    assert.equal(result.clocks,0);
    assert.equal(result.failedCount,0);
  }
});

const play={clock:{displayValue:"90'+3'"},team:{id:"2"},scoringPlay:true,scoreValue:1,
  shootout:false,ownGoal:false,penaltyKick:true,athletesInvolved:[{displayName:"José Silva"}]};
const feed=(events:unknown[])=>JSON.stringify({leagues:[{slug:"por.1"}],events:[{season:{year:2026},date:game.kickoff_at,
  status:{type:{name:"STATUS_FULL_TIME",completed:true}},
  competitions:[{competitors:[{homeAway:"home",score:"0",team:{displayName:"Famalicão",id:"1"}},
    {homeAway:"away",score:"1",team:{displayName:"FC Porto",id:"2"}}],details:events}]}]});
test("a crónica dispensa atribuições incertas e distingue o empate sem golos",()=>{
  for(const plays of [[play,play],[{...play,ownGoal:true}],[{...play,team:{id:"1"}}],[]]){
    const facts=dailyReports(feed(plays),game.season).get("famalicao|porto");
    assert.doesNotMatch(provisionalReport(game,0,1,facts).body,/José Silva|penálti/);
  }
  assert.match(provisionalReport(game,0,0).body,/empataram sem golos/);
});
test("a crónica e o resultado final seguem na mesma gravação antes de haver vídeo",async()=>{
  const live:Fixture={...game,status:"live",is_clock_running:true,home_score:0,away_score:1,minute:90,
    archive:[{...ref,label:"DIRETO | Famalicão-Porto",image:"foto",caption:"Lance do jogo."}],
    stories:[{...ref,label:"DIRETO | Famalicão-Porto"}],coverage:{article:ref.id,ready:true}};
  const search: Fixture[]=[];
  const pages = ['<a href="/vsports/competicao/i-liga/31/">Liga</a>',
    '<select><option value="/liga/competicao/i-liga/31/jornadas">2026/27</option></select>',
    '<a href="/liga/competicao/i-liga/31/jornadas/4118">15</a>',
    '<div class="gameDay"><a href="/liga/jogo/i-liga/famalicao-fc-porto/345"><div class="gameMatch"><div class="homeTeam"><p>Famalicão</p></div><div class="awayTeam"><p>FC Porto</p></div><div class="gameTime"><h4>0-1</h4></div></div></a></div>'];
  const writes:string[]=[];
  const result=await runLigaAutomation(async<T>(path:string,init:RequestInit)=>{
    writes.push(path);
    if (path.includes("fixtures"))return [live] as T[];
    const data=JSON.parse(String(init.body));
    assert.equal(data.p_change.status,"finished");
    assert.equal(data.p_label,"Famalicão 0-1 Porto");
    assert.match(data.p_report,/José Silva.*90\+3.*penálti/);
    assert.match(data.p_report,/Crónica provisória/);
    return [{live_revision:1,edited:"stamp",linked:true}] as T[];
  },async url=>url.includes("espn.com")?feed([play]):pages.shift()??"",at(115),async matches=>{
    search.push(...matches);
    return {looking:1,changed:0,review:1,failed:0};
  });
  assert.equal(search.length,1);
  assert.equal(search[0].status,"finished");
  assert.equal(search[0].coverage?.linked,true);
  assert.equal(search[0].archive?.[0].version,"stamp");
  assert.match(search[0].archive?.[0].closeTitle??"",/José Silva/);
  assert.deepEqual(writes,["rpc/liga_desk_fixtures_v4","rpc/liga_event_v1"]);
  assert.equal(result.chronicles,1);
  assert.equal(result.summaries,0);
});
test("dois grandes continuam na abertura sem mexer na peça da direita nem na disposição gravada",()=>{
  const slots=Array.from({length:5},(_,i)=>({position:i+1,role:i===0?"headline":i===4?"context":"highlight",
    item:{sourceId:String(i),sortOrder:i+1}})) as PublicMatchdayPhysicalSpecialSlot[];
  const articles=[{id:"2",liga_opening_time:"2026-12-21T20:45Z"},{id:"3",liga_opening_time:"2026-12-21T18:45Z"}];
  const order=withMatchLead(slots,articles);
  assert.deepEqual(order.map(s=>s.item?.sourceId),["3","2","0","1","4"]);
  assert.equal(order[4],slots[4]);
  assert.equal(withMatchLead(slots,[]),slots);
});

test("a crónica permanece na manchete e dá lugar aos onzes seguintes ou à escolha da redação",()=>{
  const porto="Famalicão 3-4 Porto",sporting="Sporting 3-1 Estoril";
  const slots=(labels:string[])=>labels.map((label,i)=>({position:i+1,role:i===0?"headline":i===4?"context":"highlight",
    item:{sourceId:String(i),label,sortOrder:i+1}})) as PublicMatchdayPhysicalSpecialSlot[];
  const order=(list:string[],active:number[])=>{
    const saved=slots(list);
    const result=withMatchLead(saved,active.map(i=>({id:String(i),liga_opening_time:"2026-12-"+(20+i)+"T20:45Z"})));
    assert.equal(result[4],saved[4]);
    assert.deepEqual(saved.map(s=>s.item?.label),list);
    assert.deepEqual(result.map(s=>s.item?.sortOrder),[1,2,3,4,5]);
    return result.map(s=>s.item?.label);
  };
  for (const story of ["ONZES | Sporting-Estoril","DIRETO | Sporting-Estoril",sporting]) {
    assert.deepEqual(order(["Pote","Braga 3-2 A. de Viseu",story,"Bernardo","Nuno"],[2]),
      [story,"Pote","Braga 3-2 A. de Viseu","Bernardo","Nuno"]);
  }
  const before=["Pote",porto,sporting,"Bernardo","Nuno"];
  assert.equal(order(before,[1])[0],porto);
  assert.equal(order(before,[1,2])[0],sporting);
  assert.equal(order(["Pote","DIRETO | Famalicão-Porto",sporting,"Bernardo","Nuno"],[1,2])[0],"DIRETO | Famalicão-Porto");
  assert.equal(order(["Pote",porto,"ONZES | Sporting-Estoril","Bernardo","Nuno"],[1,2])[0],"ONZES | Sporting-Estoril");
  assert.deepEqual(order(before,[]),before);
});

test("a atualização de páginas abertas reúne os acessos sem antecipar o relógio",async t=>{
  const m={...game,match_press_links:[]};
  assert.equal(pendingPublicationIds([m],at(-91).getTime()),"");
  assert.equal(pendingPublicationIds([m],at(-60).getTime()),id);
  assert.equal(pendingPublicationIds([{...m,status:"live"}],at(1).getTime()),"");
  const previous=process.env;
  process.env={...previous,NEXT_PUBLIC_SUPABASE_URL:"https://jornada.invalid",SUPABASE_SERVICE_ROLE_KEY:"test"};
  t.after(()=>{process.env=previous;});
  let calls=0;
  t.mock.method(globalThis,"fetch",async (url:string)=>{
    calls++;
    assert.match(url,/rpc\/liga_reader_links_v6/);
    return Response.json([{match_id:id,chronicle:"cronica-jogo",report_pending:false,heading_at:"2026-12-21T22:43Z",body_at:"2026-12-21T22:45Z"},
      {match_id:"not-requested",chronicle:"outra"}]);
  });
  const result=await GET(new Request("https://test.invalid/api/public/matches/summaries?ids="+id));
  const links=await result.json();
  assert.equal(calls,1);
  assert.deepEqual(links.chronicles,{[id]:"/noticias/cronica-jogo"});
  assert.deepEqual(links.completedReports,[id]);
  assert.equal(links.bodyChanges[id],"2026-12-21T22:45Z");
  assert.equal(links.changes[id],"2026-12-21T22:43Z");
});

test("a publicação dos dois onzes dispara a procura no mesmo ciclo com a versão já gravada", async()=>{
  for (const published of [false,true]) {
    const order:string[]=[];
    const row={...ref,label:"ONZES | Famalicão-Porto",version:"atual",caption:"Arquivo",image:"foto"};
    const result=await runLigaAutomation(async<T>(path:string)=>{
      order.push(path);
      if (path.includes("fixtures")) return [game] as T[];
      return [{published,archive:published?[row]:null}] as T[];
    },async()=>sheet(),at(-45),async fixtures=>{
      order.push("fotos");
      assert.equal(fixtures[0].coverage?.article,ref.id);
      assert.equal(fixtures[0].coverage?.ready,true);
      assert.equal(fixtures[0].archive?.[0].version,"atual");
      return { looking:1,changed:0,review:0,failed:0 };
    });
    assert.deepEqual(order,["rpc/liga_desk_fixtures_v4","rpc/liga_lineups_v2",...(published ? ["fotos"]:[])]);
    assert.equal(result.failedCount,0);
    assert.equal(result.clocks,0);
  }
});

test("a busca pela primeira ação vê a saída e a nova versão da manchete sem esperar outro minuto",async()=>{
  const story={...ref,label:"ONZES | Famalicão-Porto"};
  const m:Fixture={...game,stories:[story],coverage:{ready:true,article:story.id},
    archive:[{...story,caption:"Aquecimento",image:"url",page:"url",stage:"warmup"}]};
  const pages = ['<a href="/vsports/competicao/i-liga/31/">Liga</a>',
    '<select><option value="/liga/competicao/i-liga/31/jornadas">2026/27</option></select>',
    '<a href="/liga/competicao/i-liga/31/jornadas/4118">15</a>',
    '<div class="gameDay"><a href="/liga/jogo/i-liga/famalicao-fc-porto/345"><div class="gameMatch"><div class="homeTeam"><p>Famalicão</p></div><div class="awayTeam"><p>FC Porto</p></div><div class="gameTime"><h4>0-0</h4></div><div class="gameInfo">LIVE</div></div></a></div>'];
  const day=JSON.stringify({leagues:[{slug:"por.1"}],events:[{season:{year:2026},date:m.kickoff_at,
    status:{type:{name:"STATUS_FIRST_HALF"},displayClock:"1'"},
    competitions:[{competitors:[{homeAway:"home",score:"0",team:{displayName:"Famalicão"}},
      {homeAway:"away",score:"0",team:{displayName:"FC Porto"}}]}]}]});
  const order:string[]=[];
  let after:Fixture[]=[];
  const result=await runLigaAutomation(async<T>(path:string)=>{
    order.push(path);
    return (path.includes("fixtures") ? [m] : [{live_revision:1,edited:"saída"}]) as T[];
  },async url=>url.includes("espn.com")?day:pages.shift()??"",at(1),async fixtures=>{
    order.push("fotos");
    after=fixtures;
    throw new Error("unavailable");
  });
  assert.equal(result.clocks,1);
  assert.deepEqual(order,["rpc/liga_desk_fixtures_v4","rpc/liga_score_copy_v1","fotos"]);
  assert.equal(after[0].status,"live");
  assert.equal(after[0].archive?.[0].version,"saída");
  assert.equal(after[0].archive?.[0].label,"DIRETO | Famalicão-Porto");
  assert.equal(after[0].archive?.[0].stage,"warmup");
});

test("o leitor recebe só as fases pendentes, sem alterar a consulta do relógio",async t=>{
  const m={...game,match_press_links:[]};
  const phases=new Map([[id,"arrival"]]);
  const visible=new Map([[id,1]]);
  assert.equal(pendingPublicationIds([m],at(-34).getTime(),phases,visible),id);
  phases.set(id,"warmup");
  assert.equal(pendingPublicationIds([m],at(-34).getTime(),phases,visible),"");
  assert.equal(pendingPublicationIds([{...m,status:"live"}],at(1).getTime(),phases,visible),id);
  phases.set(id,"play");
  assert.equal(pendingPublicationIds([{...m,status:"live"}],at(5).getTime(),phases,visible),id);
  assert.equal(pendingPublicationIds([{...game,status:"live"}],at(5).getTime(),phases,undefined,id),id);
  const previous=process.env;
  process.env={...previous,NEXT_PUBLIC_SUPABASE_URL:"https://jornada.invalid",SUPABASE_SERVICE_ROLE_KEY:"test"};
  t.after(()=>{process.env=previous;});
  t.mock.method(globalThis,"fetch",async()=>Response.json([
    {match_id:id,lineups_at:at(-50).toISOString(),photo_at:at(-25).toISOString(),photo_stage:"warmup"}]));
  const links=await (await GET(new Request("https://test.invalid/api/public/matches/summaries?ids="+id))).json();
  assert.deepEqual(links.changes,{[id]:at(-25).toISOString()});
  assert.deepEqual(links.phases,{[id]:"warmup"});
});

test("o relato e a crónica adotam o nome do onze para o mesmo clube, camisola e jogador",async()=>{
  const {matchBylines,scorerName}=await import("./liga-match-names");
  const teams=officialSheet(sheet(),game,5)!.teams!;
  teams.away.forEach((p,i)=>{p.name="Atleta "+String.fromCharCode(65+i);});
  teams.away[8].name="Samu";
  teams.away[9].name="Zaidu";
  const m={...game,coverage:{...game.coverage,squad:lineupCopy(game,teams).lineups}};
  const z={athlete:{displayName:"Zaidu Sanusi"},jersey:"10",starter:true};
  const resolve=(q:typeof z)=>matchBylines(m,[[],[q]])("Zaidu Sanusi cruzou para Samu Aghehowa.");
  assert.equal(resolve(z),"Zaidu cruzou para Samu.");
  assert.match(resolve({...z,jersey:"9"}),/Zaidu Sanusi/);
  assert.match(resolve({...z,starter:false}),/Zaidu Sanusi/);
  const event={...play,athletesInvolved:[{displayName:"Zaidu Sanusi",jersey:"10",team:{id:"2"}}]};
  const facts=dailyReports(feed([event]),game.season).get("famalicao|porto")!;
  assert.equal(scorerName(m,facts.goals![0]),"Zaidu");
  assert.doesNotMatch(provisionalReport(m,0,1,facts).body,/Sanusi/);
  assert.equal(scorerName(m,{...facts.goals![0],side:"home"}),"Zaidu Sanusi");
  assert.equal(scorerName(m,{...facts.goals![0],player:"Outro Nome"}),"Outro Nome");
});

test("o pós-título provisório acompanha a reviravolta até ao 2-5 e não fica pelo 1-1",()=>{
  const m={...game,home:"Rio Ave",away:"Benfica"};
  const facts={phase:"finished" as const,home:2,away:5,minute:90,added:false,date:"2026-12-21",
    goals:["Tamble","Bah","Pavlidis","Pavlidis","Echeverri","Sellouki","Sudakov"].map((player,i)=>({
      side:i===0 || i===5?"home" as const:"away" as const,minute:[11,19,32,58,65,84,86][i],added:0,player,penalty:i===2 || i===3
    }))};
  const copy=provisionalReport(m,2,5,facts);
  assert.match(copy.title!,/Pavlidis bisa na reviravolta do Benfica/);
  assert.match(copy.subtitle,/Tamble.*Bah.*Pavlidis.*dois penáltis.*Sudakov.*2-5/);
  assert.match(copy.body,/1-2.*32 minutos.*penálti.*\n\n.*1-3.*58 minutos.*Echeverri.*Sellouki.*Sudakov.*2-5/);
  for (const r of [{...facts,phase:"live" as const},{...facts,home:3},{...facts,goals:[...facts.goals].reverse()},
    {...facts,goals:facts.goals.map(g=>({...g,side:"home" as const}))}]){
    assert.doesNotMatch(JSON.stringify(provisionalReport(m,2,5,r)),/Pavlidis|Tamble|Sudakov/);
  }
  const mirrored={...facts,home:5,away:2,goals:facts.goals.map(g=>({...g,side:g.side==="home"?"away" as const:"home" as const}))};
  assert.match(provisionalReport({...m,home:"Benfica",away:"Rio Ave"},5,2,mirrored).subtitle,/dois penáltis.*3-1.*5-2/);
});
test("o empate nos descontos e a resposta decisiva conservam os clubes e o marcador",()=>{
  const m={...game,home:"Braga",away:"Sporting"};
  const facts={phase:"finished" as const,home:2,away:2,minute:90,added:false,date:"2026-12-21",
    goals:["Rui","Gonçalo","Daniel","Francisco"].map((player,i)=>({
      side:i%2===0?"home" as const:"away" as const,minute:[8,17,60,90][i],added:i===3?3:0,player,penalty:false
    }))};
  const copy=provisionalReport(m,2,2,facts);
  assert.match(copy.title!,/Francisco garante o empate ao Sporting/);
  assert.match(copy.subtitle,/Daniel.*2-1.*Francisco.*2-2.*90\+3/);
  const win={...facts,away:3,goals:[...facts.goals,{...facts.goals[3],player:"Pedro",added:6,freeKick:true}]};
  const extra=provisionalReport(m,2,3,win);
  assert.match(extra.title!,/Pedro completa a reviravolta do Sporting/);
  assert.match(extra.subtitle,/Francisco.*Pedro.*livre direto.*90\+6.*2-3/);
});
test("o primeiro aviso identifica o bis de livre sem repetir o golo no recomeço ou numa retificação",async()=>{
  const {firstGoalCopy}=await import("./liga-match-report");
  const m={...game,home_score:1,away_score:3};
  const fixture={phase:"live" as const,home:2,away:3,minute:50,added:false,date:"2026-12-21",
    feed:{event:"22222",home:"1",away:"2",kickoff:Date.parse(m.kickoff_at),
      goals:["Samu Aghehowa","Óscar Aranda","Samu Aghehowa","Borja Sainz","Óscar Aranda"].map((player,i)=>({
        side:i===1 || i===4?"home" as const:"away" as const,minute:[15,26,30,45,50][i],added:i===3?2:0,
        player,penalty:false,freeKick:i===4
      }))}};
  assert.equal(firstGoalCopy(m,fixture)?.title,"Óscar Aranda bisa de livre direto e reduz para 2-3");
  assert.match(firstGoalCopy(m,fixture)!.subtitle,/2-3.*Famalicão.*50 minutos.*livre direto/);
  for (const change of [{home_score:2},{home_score:3},{home_score:0},{home_score:2,away_score:2},{kickoff_at:at(1).toISOString()}])
    assert.equal(firstGoalCopy({...m,...change},fixture),null);
  const final=provisionalReport(m,2,3,{...fixture,phase:"finished",goals:fixture.feed.goals});
  assert.match(final.title!,/Samu bisa na vitória do Porto/);
  assert.match(final.subtitle,/Samu.*Sainz.*1-3.*Aranda.*2-3 de livre direto/);
  const tie=provisionalReport(m,3,3,{...fixture,phase:"finished",home:3,
    goals:[...fixture.feed.goals,{...fixture.feed.goals[4],minute:60,freeKick:false}]});
  assert.match(tie.title!,/Aranda marca três vezes e garante o empate ao Famalicão/);
  assert.match(tie.subtitle,/Sainz.*1-3.*Aranda.*reduziu para 2-3 de livre direto e empatou aos 60 minutos .*3-3/);
  assert.doesNotMatch(tie.subtitle,/em vantagem/);
});
test("a crónica visível continua a ser verificada depois do resumo e para na edição definitiva",()=>{
  const ready={...game,status:"finished",summary:{},chronicleHref:"/noticias/cronica"};
  const pending=(follow:string[],complete:Set<string>,time=135)=>pendingPublicationIds(
    [ready],at(time).getTime(),undefined,undefined,undefined,follow,complete);
  assert.equal(pending([],new Set()),"");
  assert.equal(pending([id],new Set()),id);
  assert.equal(pending([id],new Set([id])),"");
  assert.equal(pending([id],new Set(),301),"");
  assert.equal(pendingPublicationIds([{...ready,beforeEvent:{status:"live"}}],at(120).getTime()),id);
  assert.equal(pendingPublicationIds([{...ready,beforeEvent:{status:"live"}}],at(120).getTime(),
    undefined,undefined,undefined,[],new Set([id])),"");
});

test("na edição viva a leitura tardia dos golos é única e exclui arquivo, 0-0 e jogos com resumo",()=>{
  const finished={...game,status:"finished" as const,home_score:3,away_score:1};
  const late=(m:typeof finished & {summary?:unknown},read:string[],live=true)=>
    pendingPublicationIds([m],at(365).getTime(),undefined,undefined,undefined,live?[]:undefined,new Set(),new Set(read));
  assert.equal(late(finished,[]),id);
  assert.equal(late(finished,[id]),"");
  assert.equal(late(finished,[],false),"");
  assert.equal(late({...finished,home_score:0,away_score:0},[]),"");
  assert.equal(late({...finished,summary:{embedUrl:"https://vsports.pt/liga/embd/resumo-1"}},[]),"");
});

test("a mesma leitura entrega golos até existir um resumo publicado, inequívoco e reproduzível",async t=>{
  const previous=process.env;
  process.env={...previous,NEXT_PUBLIC_SUPABASE_URL:"https://jornada.invalid",SUPABASE_SERVICE_ROLE_KEY:"test"};
  t.after(()=>{process.env=previous;});
  const clip={id:"123",embedUrl:"https://vsports.pt/liga/embd/golo-jogo-123?autostart=false"};
  const row={match_id:id,chronicle:"cronica",type:"resumo",status:"published",is_embeddable:true,
    video_url:"https://vsports.pt/liga/embd/resumo-jogo-456?autostart=false",goal_clips:[clip]};
  let data=[row];
  t.mock.method(globalThis,"fetch",async()=>Response.json(data));
  for (const [index,example] of [[{...row,status:"draft"}],[{...row,is_embeddable:false}],
    [{...row,video_url:""}],[row,{...row,video_url:row.video_url.replace("456","987")}],[row]].entries()) {
    data=example;
    const result=await GET(new Request("https://test.invalid/api/public/matches/summaries?ids="+id));
    const links=await result.json();
    assert.equal(links.chronicles[id],"/noticias/cronica");
    assert.equal(!!links.summaries[id],index===4);
    if(index<4) assert.deepEqual(links.goalClips[id],[clip]);
    if(index===4) assert.deepEqual(links.goalClips,{});
  }
});
