import test from "node:test";
import assert from "node:assert/strict";
import { materializeEditorialVisualFamilySlots } from "./editorial-visual-families";
import { leagueGroups, leagueReserve, ligaEdition, ligaLatest, storiesForLeague } from "./public-liga-edition";
import type { PublicSeasonMatch } from "./public-matchday";
import type {
  PublicMatchdayPhysicalItem as Item, PublicMatchdayPhysicalSnapshot as Layout,
  PublicMatchdayPhysicalZone as Zone,
} from "./public-matchday-physical";

const matches = [{
  id: "derbi", homeTeam: { name: "Benfica" }, awayTeam: { name: "Sporting" },
}, { id: "dragao", homeTeam: { name: "FC Porto" }, awayTeam: { name: "Nacional" } }] as PublicSeasonMatch[];

function article(id: string, label: string, ligaEligible?: boolean): Item {
  return { id, label, title: id, sourceId: id, sortOrder: 1, imageUrl: "/foto", linkUrl: "/noticias/" + id,
    author: null, publishedAt: null, subtitle: "Resumo", leadTitleColor: "#B4232C", ligaEligible };
}
function zone(publicTitle: string, ...items: Item[]): Zone {
  const slots = materializeEditorialVisualFamilySlots("six_news", items.map((item, i) => ({ position: i+1, item })));
  assert.ok(slots.ok);
  return { zoneId: publicTitle, publicTitle, layoutId: "six_news", slots: slots.slots };
}
function layout(opening: Item[], zones: Zone[]): Layout {
  const roles = ["headline", "highlight", "highlight", "highlight", "context"] as const;
  return {
    kind: "physical", authority: "physical", stateToken: "rev", settings: { headlineTitleColor: null },
    opening: { slots: roles.map((role, i) => ({ role, position: i+1, item: opening[i] ?? null })) },
    faixa: { publicTitle: "", slots: [] }, zones,
    blocks: zones.map(({ zoneId }, i) => ({ kind: "zone", blockId: zoneId, sortOrder: i, zoneId })),
    latest: { title: "", titleColor: null, mode: "latest_news", destination: { kind: "headline" } },
    video: { active: false, highlight: null, roundupHeading: "", highlightSectionTitle: "" },
  };
}

test("a 1ª Liga aproveita a ordem da Mesa e as cores por peça sem alterar a capa", () => {
  const base = layout([
    article("fora", "Premier League"), article("jogo", "DIRETO | Benfica-Sporting"),
    article("condicao", "Mercado", true), article("taça", "Benfica | Taça de Portugal", true),
    article("lateral", "FC Porto"),
  ], [
    zone("Atualidade", article("outra", "Andebol | Benfica-Sporting"), article("a", "1.ª Liga")),
    zone("Internacional", article("fora2", "Benfica")),
    zone("Sporting", ...["b", "c", "d", "e", "f", "g"].map(id => article(id, "Mercado"))),
    zone("Do que se fala", article("fora3", "Cultura")),
  ]);
  const saved = structuredClone(base);
  const result = ligaEdition(base, matches);
  assert.deepEqual(result.opening.slots.map(s => s.item?.id), ["jogo", "condicao", "taça", "b", "lateral"]);
  assert.equal(result.settings.headlineTitleColor, "#B4232C");
  assert.deepEqual(result.blocks.map(b => b.blockId), ["Atualidade", "Sporting"]);
  assert.deepEqual(result.zones[0].slots.flatMap(s=>s.item?.id ?? []), ["outra", "a", "fora2"]);
  assert.deepEqual(result.zones[1].slots.map(s => s.item?.id), ["c", "d", "e", "f", "g"]);
  assert.equal(result.zones[1].layoutId, "five_news_balanced");
  assert.deepEqual(base, saved);
});

test("J16 mantém a Atualidade, ajusta as zonas curtas e conserva o Destaque da Jornada", () => {
  const base = layout(["fonseca", "sousa", "debast", "petit", "pavlidis"].map(id => article(id, "1ª Liga")), [
    zone("Atualidade", article("farioli", "PORTO | Treino"), article("mundial", "Mundial 2030")),
    zone("Benfica", article("pavlidis", "Benfica"), article("taca", "Benfica | Taça da Liga"),
      article("varela", "Mercado"), article("feminino", "Futebol Feminino"), article("derbi", "Benfica 3-1 Sporting")),
    zone("Sporting", ...["maxi", "simoes", "suarez"].map(id => article(id, "Sporting"))),
  ]);
  const highlight = article("braga", "DESTAQUE DA JORNADA");
  const result = ligaEdition({
    ...base,
    blocks: [...base.blocks, { kind: "video", blockId: "resumos", sortOrder: 3 }],
    video: { ...base.video, active: true, highlight },
  }, matches);
  assert.deepEqual(result.blocks.map(b => b.blockId), ["Atualidade", "Benfica", "Sporting", "resumos"]);
  assert.deepEqual(result.zones.map(z => z.layoutId), ["four_news", "four_news", "four_news"]);
  assert.deepEqual(result.zones.map(z => z.slots.map(s => s.item && s.item.id)), [
    ["farioli", null, null, null], ["taca", "varela", "feminino", "derbi"], ["maxi", "simoes", "suarez", null],
  ]);
  assert.equal(result.video.active, true);
  assert.deepEqual(result.video.highlight, highlight);
});

test("quatro vagas na abertura não esvaziam as zonas com uma só peça", () => {
  const base = layout([article("fonseca", "Sporting")], [
    zone("Atualidade", article("farioli", "FC Porto")),
    zone("Benfica", article("varela", "Benfica")),
    zone("1ª Liga", ...["a", "b", "c", "d", "e", "f"].map(id => article(id, "1ª Liga"))),
  ]);
  const result = ligaEdition(base, matches);
  assert.deepEqual(result.opening.slots.map(s => s.item?.id), ["fonseca", "a", "b", "c", "d"]);
  assert.deepEqual(result.zones.map(z => z.slots.flatMap(s => s.item ? [s.item.id] : [])),
    [["farioli"], ["varela"], ["e", "f"]]);
});

test("os resumos continuam ativos sem notícia ao lado, com notícia repetida ou de outra prova", () => {
  const cover = article("fonseca", "Sporting");
  const base = layout([cover], []);
  for (const highlight of [null, cover, article("taca", "Sporting | Taça de Portugal", true)]) {
    const result = ligaEdition({
      ...base,
      blocks: [{ kind: "video", blockId: "resumos", sortOrder: 0 }],
      video: { ...base.video, active: true, highlight },
    }, matches);
    assert.equal(result.opening.slots[0].item?.id, cover.id);
    assert.equal(result.blocks[0].kind, "video");
    assert.equal(result.video.active, true);
    assert.equal(result.video.highlight, highlight === cover ? null : highlight);
  }
});

test("os destaques incluem todas as provas do clube e excluem a abertura", () => {
  const base = layout([article("jogo", "Crónica | Benfica 3-1 Sporting")], []);
  const rows = [
    ["12:37 | Benfica", "jogo"], ["12:36 · VÍDEO | Benfica 3-1 Sporting", "golo"],
    ["12:35 | Benfica | Futsal", "pavilhao"], ["12:33 | 2ª Liga", "segunda"],
    ["12:21 | 1ª Liga", "primeira"], ["12:18 | Benfica", "primeira"], ["12:14 | Benfica B", "equipaB"],
    ["11:47 | Basquetebol · Benfica-Sporting", "derbi"], ["10:11 | FC Porto", "porto"],
  ].map(([timeLabel, title]) => ({timeLabel, title, linkUrl: "/noticias/" + title + "?ref=x"}));
  assert.deepEqual(ligaLatest(rows, ligaEdition(base, matches), matches).map(r => r.title), ["golo", "pavilhao", "primeira", "equipaB", "derbi", "porto"]);
});

test("sem pauta da Liga ficam vazias as chamadas e são removidos os blocos sem destino", () => {
  const base = layout([article("a", "Inglaterra"), article("b", "Chelsea", false)], [
    zone("Modalidades", article("c", "Ténis")),
  ]);
  const result = ligaEdition({ ...base,
    latest: { ...base.latest, destination: { kind: "zone", zoneId: "Modalidades" } },
    video: { ...base.video, active: true, highlight: article("d", "Liga dos Campeões") },
  }, matches);
  assert.ok(result.opening.slots.every(s => s.item === null));
  assert.deepEqual(result.blocks, []);
  assert.equal(result.latest.destination.kind, "headline");
  assert.equal(result.video.active, false);
});

test("Ivanovic e Farioli entram com qualquer antetítulo da Taça da Liga, mantendo a edição original", () => {
  for (const [a,b] of [["BENFICA | Taça da Liga","PORTO | Preparação do clássico"],
    ["BENFICA | Mercado","PORTO | Taça da Liga"]]) {
    const base=layout([article("ivanovic",a,false),article("farioli",b),article("milan","Itália")],[]);
    const original=structuredClone(base);
    const result=ligaEdition(base,matches);
    assert.deepEqual(result.opening.slots.flatMap(s=>s.item?.id ?? []),["ivanovic","farioli"]);
    assert.equal(result.opening.slots[0].item?.label,a);
    assert.equal(result.opening.slots[1].item?.linkUrl,"/noticias/farioli");
    assert.deepEqual(base,original);
  }
});

test("Destaques na hora conservam a ordem e as chamadas das zonas inferiores, com a hora original de Lisboa", () => {
  const opening=["a","b","c","d","direita"].map(id=>article(id,"1ª Liga"));
  const base=layout(opening,[zone("Porto", {...article("farioli","Preparação"),publishedAt:"2026-09-10T12:05:00Z"},
    article("samu","Porto"))]);
  const rows=["a","direita","farioli","farioli","estrangeiro"].map(title=>({title,linkUrl:"/noticias/"+title,
    timeLabel:title==="farioli"?"13:05 · Entrevista":"12:30 · Londres"}));
  const result=ligaEdition(base,matches);
  assert.deepEqual(ligaLatest(rows,result,matches).map(r=>r.title),["farioli"]);
  assert.deepEqual(leagueReserve(result).map(x=>x.timeLabel),["13:05 · Preparação"]);
});

test("a época decide os clubes, mesmo sem partida na ronda, e a mesma notícia mantém um único endereço nas duas ligas", () => {
  const source=article("duelo","LIGA DOS CAMPEÕES | Chelsea-Braga",false);
  const hidden={...zone("Bloqueada",article("oculta","Braga-Chelsea")),columnGroup:{
    id:"coluna",enabled:false,position:1,publicTitle:"Do que se fala"}};
  const base=layout([article("estrangeiro","Premier League")],[zone("Internacional",source,
    {...source,id:"outro",linkUrl:source.linkUrl+"?ref=2"}),hidden]);
  const pt=ligaEdition(base,matches,[{name:"SC Braga"}]);
  assert.deepEqual(pt.opening.slots.flatMap(s=>s.item?.linkUrl??[]),[source.linkUrl]);
  assert.deepEqual(storiesForLeague(base,[{name:"Chelsea FC"}],"Premier League").map(x=>x.id), ["estrangeiro","duelo"]);
  assert.deepEqual(storiesForLeague(base,[{name:"Portimonense"}],"2ª Liga"),[]);
  assert.deepEqual(storiesForLeague(base,[{name:"FC Barcelona"}],"La Liga"),[]);
});

test("os separadores mostram todos os destinos sem exceder as grelhas", () => {
  for(let n=0;n<65;n++) {
    const stories=Array.from({length:n},(_,i)=>article("a"+i,"Champions | Benfica"));
    const output=leagueGroups(stories,"Atualidade");
    assert.deepEqual(output.flatMap(g=>g.slots.flatMap(s=>s.item?.id??[])),stories.map(s=>s.id));
    assert.ok(output.every(g=>g.slots.length>=4 && g.slots.length<=6));
  }
});
