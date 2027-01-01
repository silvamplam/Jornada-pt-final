import test from "node:test";
import assert from "node:assert/strict";
import { createElement, type ElementType } from "react";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { liveCopy, livePair, publishedCopyFor } from "./liga-match-copy";
import type { Fixture } from "./liga-match-automation";
import { liveStory, runLigaAutomation } from "./liga-match-runner";
import Provider, { liveEdition, mergeVisibleMatches } from "../components/public/PublicMatchStripProvider";
import PublicLiveCopy, { LiveHeadline } from "../components/public/PublicLiveCopy";

const label = "DIRETO | S. Clara-Vitória SC";
const ref = {id:"story",label,version:"2026-12-20T21:33:05Z"};
const base = { status:"live", home_score:0, away_score:0, minute:47,
  is_clock_running:true, live_started_at:"2026-12-20T21:33:00Z", live_base_minute:47, live_revision:3 };
const goal = {...base, away_score:1, live_revision:4};
const match: Fixture = { ...base, competition_slug:"liga-portugal", status:"live", id:"fixture",matchday_id:"round",home:"Santa Clara",away:"Vitória SC",
  season:"2026/27",round_no:15,kickoff_at:"2026-12-20T20:30:00Z",stories:[ref] };

test("só uma peça do direto, da jornada e na ordem certa", () => {
  assert.deepEqual(liveStory(match,[match]),ref);
  for (const other of ["DIRETO | Vitória SC-Santa Clara","CRÓNICA | S. Clara-Vitória SC","S. Clara-Vitória SC","DIRETO | Santa Clara"]) {
    assert.equal(liveStory({...match,stories:[{...ref,label:other}]},[match]),null);
  }
  assert.equal(liveStory({...match,stories:[ref,ref]},[match]),null);
  assert.equal(liveStory(match,[match,match]),null);
  assert.equal(livePair("ONZES | Benfica-Braga")?.lineups,true);
  assert.equal(livePair("REAÇÕES | Benfica-Braga"),null);
});

test("início, intervalo, reinício e final sem alterar a crónica ou inferir o minuto", () => {
  assert.equal(liveCopy("ONZES | S. Clara-Vitória SC",{status:"scheduled"},base)?.label,label);
  const half = {...goal,status:"halftime"};
  assert.match(liveCopy(label,goal,half)!.title,/intervalo/);
  assert.match(liveCopy(label,half,goal)!.title,/segunda parte/);
  const end=liveCopy(label,goal,{...goal,status:"finished"})!;
  assert.equal(end.label,"S. Clara 0-1 Vitória SC");
  assert.match(end.title,/Vitória SC vence o Santa Clara por 1-0/);
  assert.equal(liveCopy(label,base,{...base,home_score:null}),null);
  assert.equal(liveCopy(label,base,{...base,status:"postponed"}),null);
  assert.equal(liveCopy(label,goal,{...goal}),null);
});

test("golo, empate, redução, correção, resultados saltados e marcador sem autoria inventada", () => {
  const opening=liveCopy(label,base,goal)!;
  assert.match(opening.title,/^Vitória SC/);
  assert.match(opening.subtitle,/0-1/);
  assert.doesNotMatch(JSON.stringify(opening),/Gustavo|minutos|VAR/);
  assert.match(liveCopy(label,goal,{...goal,home_score:1})!.title,/Santa Clara empata/);
  assert.match(liveCopy(label,goal,{...goal,away_score:2})!.title,/amplia/);
  assert.match(liveCopy(label,{...goal,away_score:2},{...goal,home_score:1,away_score:2})!.title,/reduz/);
  const cancel = liveCopy(label,goal,base)!;
  assert.match(cancel.title,/sem golos/);
  assert.doesNotMatch(JSON.stringify(cancel),/0-1|vantagem|VAR/);
  assert.doesNotMatch(liveCopy(label,base,{...goal,home_score:2})!.title,/amplia|reduz|empata/);
});

test("a página aberta atualiza manchete, chamada e artigo no mesmo render do placard", () => {
  Object.assign(globalThis,{React});
  const fixture = {...base,id:match.id,scheduled_date:"2026-12-20",matchdayNumber:15,
    homeTeam:{name:match.home,public_name:"S. Clara"},awayTeam:{name:match.away}};
  const other = {...fixture,id:"another",homeTeam:{name:"Braga"},awayTeam:{name:"Benfica"}};
  const render = (matches: ReturnType<typeof mergeVisibleMatches>) => renderToStaticMarkup(
    createElement(Provider as ElementType,{matches},
      createElement(LiveHeadline,{label,tag:"h1",align:false,title:"Antigo"}),
      createElement("strong",null,createElement(PublicLiveCopy,{label,field:"title",fallback:"Antigo"})),
      createElement(PublicLiveCopy,{label,field:"subtitle",fallback:"Manual"}),
      createElement(PublicLiveCopy,{label:"DIRETO | Braga-Benfica",field:"title",fallback:"Outro jogo"})));
  const before = [fixture,other];
  assert.match(render(before),/Antigo/);
  const current = mergeVisibleMatches(before,[{...goal,id:fixture.id}]);
  const html = render(current);
  assert.equal(html.split(liveCopy(label,base,goal)!.title).length,3);
  assert.match(html,/0-1/);
  assert.match(html,/Outro jogo/);
  assert.doesNotMatch(html,/Antigo|Manual/);
  const tick = mergeVisibleMatches(current,[{...goal,id:fixture.id,minute:69,live_revision:5}]);
  assert.equal(render(tick),html);
  const cancel = mergeVisibleMatches(tick,[{...base,id:fixture.id,live_revision:6}]);
  assert.match(render(cancel),/sem golos/);
  assert.equal(mergeVisibleMatches(cancel,[{...goal,id:fixture.id}]),cancel);
});

test("cada resultado tem a sua edição, mesmo quando o VAR repõe o 0-0", () => {
  const id = match.id;
  const prior = {...base,label,title:"Primeira oportunidade",subtitle:"Remate à barra."};
  const fixture = {...base,id,scheduled_date:"2026-12-20",matchdayNumber:15,headline:prior,
    homeTeam:{name:match.home},awayTeam:{name:match.away}};
  const other = {...fixture,id:"outro"};
  const initial = [fixture,other];
  const scored = mergeVisibleMatches(initial,[{...goal,id}]);
  const tick = mergeVisibleMatches(scored,[{...goal,id,minute:49,live_revision:5}]);
  const cancelled = mergeVisibleMatches(tick,[{...base,id,live_revision:6}]);
  assert.notEqual(liveEdition(initial,[id]),liveEdition(cancelled,[id]));
  assert.equal(liveEdition(scored,[id]),liveEdition(tick,[id]));
  assert.equal(liveEdition(initial,[other.id]),liveEdition(cancelled,[other.id]));
  assert.equal(liveEdition(initial,[other.id,id]),liveEdition([other,fixture],[id,other.id]));
  assert.equal(publishedCopyFor(label,cancelled[0],prior),null);
  const corrected = {...prior,live_revision:6,title:"Golo anulado"};
  assert.equal(publishedCopyFor(label,cancelled[0],corrected),corrected);
  assert.equal(publishedCopyFor(label,cancelled[0],{...corrected,live_revision:7}),null);
  const after = mergeVisibleMatches(cancelled,[{...base,id,minute:50,live_revision:7}]);
  assert.equal(publishedCopyFor(label,after[0],corrected),corrected);
  const missed = mergeVisibleMatches(initial,[{...base,id,live_revision:6}]);
  assert.equal(missed[0].headline,undefined);
  assert.equal(publishedCopyFor(label,missed[0],prior),null);
});

test("o golo confirmado exige uma só escrita com a versão do jogo e a versão da peça", async () => {
  const pages = [
    '<a href="/vsports/competicao/i-liga/31/">Liga</a>',
    '<select><option value="/liga/competicao/i-liga/31/jornadas">2026/27</option></select>',
    '<a href="/liga/competicao/i-liga/31/jornadas/4118">15</a>',
    '<div class="gameDay"><a href="/liga/jogo/i-liga/santa-clara-vitoria-sc/30480"><div class="gameMatch"><div class="homeTeam"><p>Santa Clara</p></div><div class="awayTeam"><p>Vitória SC</p></div><div class="gameTime"><h4>0-1</h4></div><div class="gameInfo">LIVE</div></div></a></div>'
  ];
  const day = JSON.stringify({leagues:[{slug:"por.1"}],events:[{season:{year:2026},date:match.kickoff_at,
    status:{type:{name:"STATUS_SECOND_HALF"},displayClock:"63'"},
    competitions:[{competitors:[{homeAway:"home",team:{displayName:"Santa Clara"},score:"0"},
      {homeAway:"away",team:{displayName:"Vitória de Guimaraes"},score:"1"}]}]}]});
  const paths:string[]=[];
  const result=await runLigaAutomation(async<T>(path:string,init:RequestInit)=>{
    paths.push(path);
    if (path.includes("fixtures")) return [match] as T[];
    const data=JSON.parse(String(init.body));
    assert.equal(data.p_article,ref.id);
    assert.equal(data.p_edited,ref.version);
    assert.equal(data.p_version,base.live_revision);
    assert.equal(data.p_change.away_score,1);
    assert.equal(data.p_title,liveCopy(label,base,goal)!.title);
    return [{live_revision:4,edited:"2026-12-20T21:49:00Z"}] as T[];
  },async url=>url.includes("espn.com")?day:pages.shift()!,new Date("2026-12-20T21:49:00Z"));
  assert.deepEqual(paths,["rpc/liga_desk_fixtures_v4","rpc/liga_score_copy_v1"]);
  assert.equal(result.clocks,1);
  assert.equal(result.headlines,1);
  assert.equal(result.failedCount,0);
});
