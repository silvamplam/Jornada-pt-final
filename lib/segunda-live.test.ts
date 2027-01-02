import test from "node:test";
import assert from "node:assert/strict";
import { runLigaAutomation } from "./liga-match-runner";
import { leagueReports, type PremierFixture } from "./premier-feed";

const m:PremierFixture = {
  id:"porto", competition_slug:"liga-portugal-2", season:"2026/27", round_no:11, kickoff_at:"2027-01-03T15:30Z",
  home:"FC Porto B", away:"Torreense", home_slug:"fc-porto-b", away_slug:"torreense",
  status:"scheduled", home_score:null, away_score:null, minute:null, is_clock_running:false, live_base_minute:null,
};
const base="/liga/competicao/ii-liga/31/";
const route=base+"jornadas/4148";
const root="https://vsports.pt";
const home='<a href="/vsports/competicao/ii-liga/31/">Liga Meu Super</a>';
const title="<title>Época 2026/2027 - Liga Meu Super</title>";
const index=title+'<a href="'+base+'jornadas/4153">16ª Jornada</a><a href="'+route+'">11ª Jornada</a>';
const at=(age:number)=>new Date(Date.parse(m.kickoff_at)+age*60000);
function row(time="28'",score="1-0",a="FC Porto B",b="Torreense",id=11) {
  const final=time==="FT";
  return '<tr><td class="text"><a href="/equipa/casa">'+a+'</a></td><td class="result'+(final?"":"_live")+'" id="tdl_'+id+'">'
    +'<a href="/'+(final?"jogo":"live-ao-minuto")+'/2027-01-03-fc-porto-torreense/'+id+'"><span class="live_ml">'+score+'</span></a></td>'
    +'<td class="zzlive_min">'+time+'</td><td class="text"><a href="/equipa/fora">'+b+'</a></td></tr>';
}
const zz=(rows=row())=>'<title>Liga Portugal 2 Meu Super 2026/27 - Jogos</title><div class="round"><h3>Jornada 11</h3></div><table>'+rows+'</table>';
const card=(score="1 - 0",a="FC Porto B",b="SCU Torreense",live=true,id=100)=>
  '<a href="/liga/jogo/ii-liga/fc-porto-b-torreense/'+id+'"><div class="gameMatch"><div class="homeTeam"><p>'+a+'</p></div>'
  +'<div class="awayTeam"><p>'+b+'</p></div><div class="gameTime"><h4>'+score+'</h4></div><div class="gameInfo">'+(live?"LIVE":"")+'</div></div></a>';
const board=(cards=card())=>title+'<meta property="og:url" content="https://www.vsports.pt'+route+'">'
  +'<div class="gameDay"><h4>domingo, 3 de janeiro</h4>'+cards+'</div>';
function pages(z=zz(),v=board(),calls:string[]=[],menu=index,landing=home) {
  return async(url:string,nav=false)=>{
    calls.push((nav?"nav ":"")+url);
    if(url===root+"/") return landing;
    if(url===root+base) return menu;
    if(url===root+route) return v;
    if(url==="https://www.zerozero.pt/competicao/segunda-liga-portuguesa?jornada_in=11") return z;
    throw new Error("unavailable");
  };
}
const get=async(z=zz(),v=board(),age=28,game=m)=>(await leagueReports([game],at(age),pages(z,v))).get(game.id);

test("A 2.ª Liga encontra a jornada adiada e partilha os dois quadros, sem confundir equipas B",async()=>{
  const other={...m,id:"ben",home_slug:"benfica-b",away_slug:"sporting-cp-b",season:"2026/2027"};
  const calls:string[]=[];
  const read=pages(zz(row()+row("26'","0-1","Benfica B","Sporting B",12)),
    board(card()+card("0-1","SL Benfica B","Sporting CP B",true,101)),calls);
  const reports=await leagueReports([m,other],at(28),read);
  assert.equal(reports.size,2);
  assert.equal(reports.get(m.id)?.confirmation,"vsports");
  assert.equal(reports.get("ben")?.minute,26);
  assert.equal(reports.get("ben")?.away,1);
  assert.deepEqual(calls,["nav "+root+"/","nav "+root+base,
    "https://www.zerozero.pt/competicao/segunda-liga-portuguesa?jornada_in=11",root+route]);
});

test("Ausência, duplicação, conflito ou identidade incompleta de uma fonte não publica",async()=>{
  for(const z of ["",zz(row()+row()),zz().replace("Porto B","Porto"),zz().replace("03-fc","04-fc"),
    zz().replace("Meu Super","Betclic"),zz().replace("2026/27","2025/26"),zz().replace("Jornada 11","Jornada 16")])
    assert.equal(await get(z),undefined);
  for(const v of ["",board(card()+card()),board().replace("Porto B","Porto"),board(card("0-1")),
    board().replace("3 de","4 de"),board().replace("LIVE",""),board().replace("4148","4153"),
    board().replace("2027","2026"),board().replace("jogo/ii-liga","jogo/i-liga")])
    assert.equal(await get(undefined,v),undefined);
  assert.equal((await leagueReports([m],at(28),async()=>{throw new Error("offline");})).size,0);
});

test("A época pode ter um índice próprio de jornadas com a ligação apenas numérica",async()=>{
  const calls:string[]=[];
  const menu='<select><option value="/vsports/competicao/ii-liga/31/jornadas">Época 2026/2027</option></select>';
  const z=zz().replace("Liga Portugal 2 Meu Super 2026/27","Liga Portugal 2 2026/2027");
  const read=pages(z,board(),calls,menu);
  const reports=await leagueReports([m],at(28),async(url,nav)=>{
    if(url===root+base+"jornadas"){
      calls.push((nav?"nav ":"")+url);
      return '<a href="'+route.replace("/liga/","/vsports/")+'">11</a>';
    }
    return read(url,nav);
  });
  assert.equal(reports.get(m.id)?.minute,28);
  assert.equal(calls[2],"nav "+root+base+"jornadas");
  assert.equal(calls.length,5);
});

test("Rejeita jornadas ambíguas, origens externas e jogos inelegíveis",async()=>{
  for(const menu of [index.replace("11ª","12ª"),index.replace("2026","2025"),
    index.replace(route,"https://other.invalid"+route),index+'<a href="'+base+'jornadas/4130">11ª Jornada</a>']){
    const calls:string[]=[];
    assert.equal((await leagueReports([m],at(28),pages(undefined,undefined,calls,menu))).size,0);
    assert.equal(calls.length,2);
  }
  const calls:string[]=[];
  await leagueReports([{...m,status:"live"}, {...m,id:"other",round_no:35}],at(28),pages(undefined,undefined,calls));
  assert.equal(calls.length,0);
});

test("O relógio vem do direto e nunca da hora prevista. O intervalo, o recomeço e o apito final exigem concordância",async()=>{
  const half=zz(row("INT.")), second=zz(row("46'")), end=zz(row("FT")), closed=board(card("1-0",undefined,undefined,false));
  assert.equal((await get(half,board(),47))?.phase,"halftime");
  assert.equal((await get(second,board(),63,{...m,status:"halftime"}))?.phase,"live");
  assert.equal((await get(end,closed,113))?.phase,"finished");
  assert.equal(await get(half,board(),37),undefined);
  assert.equal(await get(second,board(),48),undefined);
  assert.equal(await get(end,closed,76),undefined);
  assert.equal(await get(end,board(),113),undefined);
  assert.equal(await get(zz(),board(),12),undefined);
  assert.equal(await get(zz(),board(),68,{...m,status:"halftime"}),undefined);
  assert.equal(await get(zz(),board(),33,{...m,status:"live",is_clock_running:true,minute:32}),undefined);
  assert.equal(await get(zz(),board(),33,{...m,home_score:2}),undefined);
});

test("Os nomes só aparecem se os golos reproduzirem todos os parciais e o resultado",async()=>{
  const clip=(s:string)=>'<a class="video-btn" data-title="'+s+'"></a>';
  const first=clip("GOLO! FC Porto B, André Silva aos 11', FC Porto B 1-0 SCU Torreense");
  const last=clip("GOLO! SCU Torreense, Rui Costa aos 24', FC Porto B 1-1 SCU Torreense");
  const read=(clips:string)=>get(zz(row("28'","1-1")),board(card("1-1"))+clips);
  assert.deepEqual((await read(last+first))?.goals?.map(g=>[g.side,g.player,g.minute]),
    [["home","André Silva",11],["away","Rui Costa",24]]);
  for(const incomplete of [last,first+last.replace("24'","44'"),first.replace("1-0","0-1")+last,
    first+last.replace("24'","9'"),first+last+last.replace("Rui Costa","João Silva"),first+last.replace("Porto B","Porto")]){
    const report=await read(incomplete);
    assert.equal(report?.away,1);
    assert.equal(report?.goals,undefined);
  }
});

test("A Mesa controla a 2ª Liga nos dois ciclos e o jogo adiado usa o mesmo caminho de gravação da Premier",async()=>{
  const game={...m,matchday_id:"j11",live_revision:4,coverage_auto:true};
  const calls:string[]=[];
  const posts:Record<string,unknown>[]=[];
  const batch="rpc/liga_desk_fixtures_v6";
  const write=async<T>(path:string,init:RequestInit)=>{
    if (path===batch) return [game,{...game,id:"other",coverage_override:false}] as T[];
    assert.equal(path,"rpc/league_live_step_v1");
    posts.push(JSON.parse(String(init.body)));
    return [{live_revision:5}] as T[];
  };
  const result=await runLigaAutomation(write,pages(zz(),board(),calls),at(28),undefined,async()=>at(28.25));
  assert.ok("checks" in result && result.checks===2);
  assert.equal(result.domesticCount,0);
  assert.equal(result.confirmed,2);
  assert.equal(result.clocks,1);
  assert.deepEqual(posts,[{p_id:m.id,p_league:"liga-portugal-2",p_kickoff:m.kickoff_at,p_version:4,
    p_home_slug:"fc-porto-b",p_away_slug:"torreense",p_phase:"live",p_minute:28,p_home:1,p_away:0,p_goals:[]}]);
  assert.equal(calls.filter(s=>s.startsWith("nav ")).length,2);
  assert.equal(calls.filter(s=>!s.startsWith("nav ")).length,4);
});
