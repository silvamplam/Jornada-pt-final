import assert from "node:assert/strict";
import test from "node:test";
import { readPublicArticleMatchdayContext } from "./public-article-matchday-context";
import { linkedPreviews } from "./match-conference-rows";
import { articleContextFixture, fixtureArticle, withArticleContextTransport } from "./__fixtures__/public-article-matchday-context/transport";

const base = {home_id:"team-a",away_id:"team-b",home_coach:"Visitado",away_coach:null,
  article:{...fixtureArticle,slug:"casa",report:null,image_url:"/foto",status:"published"}};
const visitor = {...base,home_coach:null,away_coach:"Visitante",article:{...base.article,slug:"fora"}};
const game = {...fixtureArticle,status:"live",home_team_id:"team-a",away_team_id:"team-b",ci:[visitor,base]};
const choices = [{slug:"casa",home:"Visitado"},{slug:"fora",away:"Visitante"}];

test("cada jogo mantém apenas opções da sua jornada, equipas e competição, até terminar", () => {
  for (const status of ["scheduled","live","halftime"])
    assert.deepEqual(linkedPreviews({...game,status}),choices);
  for (const status of ["finished","cancelled","postponed"])
    assert.equal(linkedPreviews({...game,status}),null);
  for (const change of [{matchday_id:"outra"},{competition_id:"outra"},{season_id:"outra"},
    {slug:"  "},{report:{ match_id:"outro" }}])
    assert.equal(linkedPreviews({...game,ci:[{...base,article:{ ...base.article,...change }}]}),null);
  assert.equal(linkedPreviews({...game,home_team_id:"outro"}),null);
  assert.deepEqual(linkedPreviews({...game,ci:[{...base,away_coach:"Visitante"}]}),
    [{slug:"casa",home:"Visitado",away:"Visitante"}]);
});

test("a leitura da barra integra as duas conferências sem novo pedido nem transferência de artigos", async () => {
  const data=articleContextFixture();
  data.matches.find(m=>m.id==="match-a")!.ci=[visitor,base];
  data.matches.find(m=>m.id==="match-b")!.ci=[
    {...base,article:{...base.article,status:"draft"}},
    {...visitor,article:{...visitor.article,image_url:" "}},
  ];
  await withArticleContextTransport(data,async calls=>{
    const context=await readPublicArticleMatchdayContext(fixtureArticle);
    assert.ok(context);
    const matches=context.matchesForMatchday;
    assert.equal(matches.length,3);
    assert.deepEqual(matches[0].match_press_links,choices);
    assert.equal(matches[1].match_press_links,null);
    assert.equal(matches[2].match_press_links,null);
    assert.ok(matches.every(m=>!("ci" in m)));
    const reads=calls.filter(c=>c.table==="matches");
    assert.equal(reads.length,1);
    const fields=reads[0].query.get("select")!;
    assert.match(fields,/ci:match_press_conferences/);
    assert.doesNotMatch(fields,/image_url|body|revision,revision/);
    assert.equal(reads[0].query.get("ci.article.image_url"),"match.\\S");
    assert.equal(reads[0].query.get("ci.article.status"),"eq.published");
  });
});
