import test from "node:test";
import assert from "node:assert/strict";
import { planCoverageTv, tvUpdates, validTvSelection, type TvFixture } from "./coverage-tv";
import type { TvListing } from "./coverage-tv-source";
import { resolveBroadcastChannelLogoPresentation } from "./public-broadcast-channel-logo";

const day = "2027-01-02";
const channels = ["DAZN 1","DAZN 2","DAZN 4","Sport TV 1","SportTV"].map((name,i)=>({id:String(i),name}));
const f:TvFixture = {
  id:"match", league:"premier-league", kickoff_at:day+"T15:00:00Z", coverage_override:null,
  home_slug:"arsenal", away_slug:"ipswich-town", home_names:["Arsenal"], away_names:["Ipswich Town"],
  channel_id:null, current_channel:null,
};
const listing:TvListing = {league:f.league, time:"15:00", home:"Arsenal", away:"Ipswich", channels:["DAZN 1"]};
test("a pesquisa imediata aceita apenas lotes de jogos identificados", () => {
  const id = "baedccba-f121-4819-bac2-0e61e30db418";
  assert.ok(validTvSelection([id]));
  assert.ok(validTvSelection(Array(150).fill(id)));
  for (const invalid of [null, id, [], [id,null], ["*"], ["%"], Array(151).fill(id)]) {
    assert.equal(validTvSelection(invalid), false);
  }
});

const check = (fixture:TvFixture, rows:TvListing[], date=day) =>
  tvUpdates({fixtures:[fixture], channels}, new Map([[date,rows]]));

test("o jogo, a ordem, a competição e a hora em Lisboa têm de coincidir", () => {
  assert.equal(check(f,[listing])[0].channel_name,"DAZN 1");
  for (const mismatch of [{league:"liga-portugal"}, {time:"15:01"}, {home:"Ipswich", away:"Arsenal"},
    {away:"Ipswich B"}, {home:"Arsenal Feminino"}]) {
    assert.deepEqual(check(f,[{...listing,...mismatch}]),[]);
  }
  assert.deepEqual(check(f,[listing],"2027-01-03"),[]);
  const summer = {...f,kickoff_at:"2027-07-10T23:15:00Z"};
  assert.equal(check(summer,[{...listing,time:"00:15"}],"2027-07-11").length,1);
});

test("seleções, exclusões e simultâneos não herdam o canal de outro jogo", () => {
  const other = {...f,id:"extra",home_slug:"liverpool",home_names:["Liverpool"],
    away_slug:"coventry-city",away_names:["Coventry"]};
  const rows = new Map([[day,[listing,{...listing,home:"Liverpool",away:"Coventry",channels:["DAZN 2"]}]]]);
  assert.deepEqual(tvUpdates({fixtures:[f,other],channels},rows).map(x=>x.id),["match"]);
  const fixtures=[{...f,coverage_override:false},{...other,coverage_override:true}];
  assert.deepEqual(tvUpdates({fixtures,channels},rows).map(x=>[x.id,x.channel_name]),[["extra","DAZN 2"]]);
  assert.equal(resolveBroadcastChannelLogoPresentation("DAZN 4",null).kind,"fallback");
  assert.equal(resolveBroadcastChannelLogoPresentation("DAZN 1","https://local.invalid/1.svg").kind,"image");
});

test("a TV usa a seleção da jornada nas sete ligas sem confundir a regra com uma escolha manual", () => {
  const cases = [
    ["liga-portugal", "Braga", "Estoril"],
    ["liga-portugal-2", "Penafiel", "Farense"],
    ["premier-league", "Brighton", "Ipswich"],
    ["la-liga", "Betis", "Getafe"],
    ["serie-a", "Lazio", "Roma"],
    ["bundesliga", "Friburgo", "Mainz"],
    ["ligue-1", "Marselha", "Brest"],
  ];
  for (const [league,home,away] of cases) {
    const game = {...f,league,home_slug:home.toLowerCase(),away_slug:away.toLowerCase(),
      home_names:[home],away_names:[away],coverage_auto:true};
    const rows = [{...listing,league,home,away}];
    const updates = check(game,rows);
    assert.equal(updates.length,1,league);
    assert.equal(updates[0].coverage_override,null);
    assert.deepEqual(check({...game,coverage_override:false},rows),[]);
    if (league !== "liga-portugal") assert.deepEqual(check({...game,coverage_auto:false},rows),[]);
    assert.equal(check({...game,coverage_auto:false,coverage_override:true},rows).length,1);
  }
  const dortmund = {...f,league:"bundesliga",home_slug:"borussia-dortmund",away_slug:"mainz",
    home_names:["Borussia Dortmund"],away_names:["Mainz"]};
  assert.equal(check(dortmund,[{...listing,league:dortmund.league,home:"Dortmund",away:"Mainz"}]).length,1);
});

test("preserva o canal exato, recusa divergências e só completa a mesma operadora", () => {
  for (const names of [["DAZN"], ["SportTV"], ["DAZN 1","DAZN 2"], ["DAZN 1","DAZN 9"],["DAZN 9"]]) {
    assert.deepEqual(check(f,[{...listing,channels:names}]),[]);
  }
  assert.deepEqual(check(f,[listing,{...listing,channels:["DAZN 2"]}]),[]);
  assert.deepEqual(check({...f,channel_id:"1",current_channel:"DAZN 2"},[listing]),[]);
  const generic = {...f,channel_id:"4",current_channel:"SportTV"};
  assert.deepEqual(check(generic,[listing]),[]);
  assert.equal(check(generic,[{...listing,channels:["Sport TV1"]}])[0].channel_name,"Sport TV 1");
  assert.deepEqual(tvUpdates({fixtures:[f],channels:[...channels,{name:"DAZN1",id:"6"}]},new Map([[day,[listing]]])),[]);
});

test("uma consulta por fonte e dia, sem sair do domínio e sem pedidos para jogos excluídos", async () => {
  const calls:string[] = [];
  const request:typeof fetch = async input => {
    const url = String(input); calls.push(url);
    if (url.startsWith("https://quemjoga.pt/")) return Response.redirect("https://invalid.example",302);
    return new Response('<link rel="canonical" href="https://diadejogo.pt/onde-da-a-bola">' +
      '<input id="cal-data" value="2027-01-02"><section class="ob-grupo">' +
      '<h2 class="ob-comp-titulo"><a>Premier League</a></h2><ul><li class="ondebola-linha">' +
      '<span class="ob-hora">15:00</span><span class="ob-jogo"><a class="ob-equipa"><strong>Arsenal</strong></a>' +
      '<a class="ob-equipa"><strong>Ipswich</strong></a></span><i data-exato="true" title="DAZN 1"></i></li></ul></section>');
  };
  assert.deepEqual(await planCoverageTv({fixtures:[{...f,coverage_override:false}],channels},request),[]);
  assert.equal(calls.length,0);
  const items = await planCoverageTv({fixtures:[f,{...f,id:"second",home_names:["Chelsea"],home_slug:"chelsea"}],channels},request);
  assert.equal(calls.length,2);
  assert.deepEqual(items.map(i=>i.id),["match"]);
});
