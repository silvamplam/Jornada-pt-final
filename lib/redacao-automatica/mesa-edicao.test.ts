import assert from "node:assert/strict";
import test from "node:test";
import {
  auditEdition, editionCredits, editionDiff, editionSources, publicPath, readBatchReceipt, receiptKey, safeSourceUrl,
  saveBatchReceipt, visibleLatest, type Article, type Edition, type Game, type Layout, type Source,
} from "./mesa-edicao";

const since = "2026-12-27T13:00:00Z";
const early = "2026-12-27T12:55:00Z";
const at = "2026-12-27T14:00:00Z";
const story: Article = {
  id: "art", status: "published", slug: "capa", title: "Santa Clara anuncia os convocados para o Estrela",
  created: early, version: at, published: early, complete: true, caption: true, sources: ["abc"],
};
const game: Game = {
  id: "scl", home: "Santa Clara", away: "Estrela", phase: "scheduled", kickoff: at, score: null,
  lineups: null, press: [{slug: "antevisao", home: "Treinador"}],
};
const layout: Layout = {
  slots: [{kind: "opening", slot: 1, title: story.title, id: story.id, slug: story.slug, photo: "pic", version: early}],
  games: [game], companion: null,
  latest: ["capa","dois","tres","quatro","cinco","seis","sete"].map((id, i) =>
    ({id, title: id, linkUrl:"/noticias/"+id, time:"13:00", pos: i})),
};
const edition: Edition = {
  day: { id: "j16", number: 16, competition: "liga-portugal", season: "2026/27" },
  at, since, through: at, last: null, token: "xyz", remaining: false, page: layout, before: null,
  articles: [story], sources: [],
};
const source: Source = {
  title:"Farioli prepara a visita ao Nacional", url:"https://example.test/1", source:"rtp",
  first_seen: at, at, published: at,
};

test("a mesma origem é apresentada uma vez, com ambas as versões e a ligação ao texto já usado", () => {
  const sources = [
    { ...source, url: source.url+"?utm_campaign=teste#foto", id:"abc", at: early },
    { ...source, revised: at, title:"Farioli confirma duas ausências para o Nacional", previous:source.title },
  ];
  const rows = editionSources({...edition, sources});
  assert.equal(rows.length, 1);
  assert.equal(rows[0].variants.length, 2);
  assert.equal(rows[0].matches[0].reason, "Fonte associada");
  assert.equal(rows[0].kind, "Revista");
  assert.equal(rows[0].source.title, sources[1].title);
});

test("distingue uma deteção tardia, uma hora desconhecida e a margem dos últimos 15 minutos", () => {
  const rows = editionSources({...edition, sources: [
    {...source,source:"uefa",published:early},
    {...source,url:"https://example.test/2",published:undefined},
    {...source,url:"https://example.test/3",published:early,at:since},
  ]});
  assert.deepEqual(rows.map(r => r.kind), ["Deteção tardia","Sem hora confirmada","Sobreposição"]);
  assert.ok(rows[0].official);
  assert.ok(rows.every(r=>r.similar && r.duplicate));
  assert.equal(safeSourceUrl("javascript:alert(1)"), null);
  assert.equal(safeSourceUrl("https://a:b@example.test"), null);
});

test("as coincidências preservam rascunhos e publicações e não confundem a equipa B", () => {
  const rows = editionSources({...edition, articles:[story, {...story,id:"x",status:"draft"}],
    sources:[{...source,title:story.title}]});
  assert.deepEqual(rows[0].matches.map(m => m.article.status), ["published","draft"]);
  const team = "Benfica anuncia convocados para o dérbi de Lisboa";
  const distinct = editionSources({...edition, articles:[{...story,title:team}],
    sources:[{...source,title:team.replace("Benfica","Benfica B")}]});
  assert.equal(distinct[0].matches.length,0);
});

test("a mudança de endereço de A BOLA conserva a identidade sem fundir notícias diferentes", () => {
  const sources = ["antigo-1234567890123456789","novo-1234567890123456789","outro-1234567890123456790"]
    .map(path=>({...source,source:"abola",url:"https://www.abola.pt/noticia/"+path}));
  assert.equal(editionSources({...edition,sources}).length,2);
  assert.equal(editionSources({...edition,sources:[{...source,title:"Publicidade"}]}).length,0);
});

test("a prova segue a jornada certa e respeita a zona contígua às Últimas", () => {
  assert.equal(publicPath(edition.day),"/competicoes/liga-portugal/2026-27/jornadas/16");
  assert.deepEqual(visibleLatest(layout).map(i=>i.id),["dois","tres","quatro","cinco","seis"]);
  const page = {...layout,companion:"z",slots:[...layout.slots,
    {...layout.slots[0],zone:"z",kind:"zone",slug:"dois"}]};
  assert.deepEqual(visibleLatest(page).map(i=>i.id),["capa","tres","quatro","cinco","seis"]);
});

test("regista diferenças da manchete, fotografia, Últimas, onzes e microfone sem alterar a referência", () => {
  assert.deepEqual(editionDiff(null,layout),[]);
  assert.deepEqual(editionDiff(layout,structuredClone(layout)),[]);
  const page = structuredClone(layout);
  Object.assign(page.slots[0],{title:"Novo título",photo:"nova"});
  page.latest[1].time = "13:25";
  page.games[0] = {...game, lineups:at};
  const changes = editionDiff(layout,page);
  assert.equal(changes.length,3);
  assert.match(changes[0].label,/fotografia/);
  assert.equal(changes[0].from,story.title);
  assert.match(changes[2].from,/CI/);
  assert.match(changes[2].to,/Onzes.*CI/);
  for (const phase of ["scheduled", "live", "halftime"]) {
    page.games[0].phase = phase;
    assert.deepEqual(auditEdition({...edition,page}).warnings,[]);
  }
  page.games[0].phase = "finished";
  assert.equal(auditEdition({...edition,page}).warnings.length,1);
  page.games[0].press = null;
  assert.equal(auditEdition({...edition,page}).warnings.length,0);
});

test("relata o que ficou por confirmar sem inferir a publicação de um rascunho", () => {
  const page = structuredClone(layout);
  page.games[0].phase = "finished";
  page.slots.push({...page.slots[0],slot:2});
  const result = auditEdition({...edition,page},[story,{...story,id:"sem-registo"}]);
  assert.equal(result.warnings.length,3);
  assert.equal(result.checked[0].position,"Manchete");
  assert.equal(result.checked[0].reason,null);
  assert.equal(result.checked[1].reason,"Publicação por confirmar");
  for (const delta of [{status:"draft" as const},{caption:false},{complete:false},{slug:"outro"},{published:at}]) {
    assert.ok(auditEdition({...edition,articles:[{...story,...delta}]},[story]).checked[0].reason);
  }
});

test("recibos são privados ao separador e à jornada, não persistem depois da confirmação", () => {
  const store = new Map<string,string>();
  const storage: Storage = {
    get length() { return store.size; },
    getItem: key => store.get(key) ?? null,
    setItem(key, value) { store.set(key, value); },
    removeItem(key) { store.delete(key); },
    key: index => Array.from(store.keys())[index] ?? null,
    clear() { store.clear(); },
  };
  saveBatchReceipt(storage, "j16", [story]);
  assert.equal(readBatchReceipt(storage,edition).length,1);
  assert.equal(readBatchReceipt(storage,{...edition,day:{...edition.day,id:"j17"}}).length,0);
  assert.equal(readBatchReceipt(storage,{...edition,last:new Date(Date.now()+1).toISOString()}).length,0);
  store.set(receiptKey("j16"),"inválido");
  assert.deepEqual(readBatchReceipt(storage,edition),[]);
});

test("as legendas entram juntas e pela chave certa, sem aplicar uma lista incompleta ou repetida", () => {
  const keys = ["01","02"];
  const credits = editionCredits("02 Visitante. Foto B\r\n01 Visitado. Foto A",keys);
  assert.equal(credits?.get("01"),"Visitado. Foto A");
  assert.equal(credits?.get("02"),"Visitante. Foto B");
  for (const text of ["01 A","01 A\n01 B","01 A\n04 B","01 A\n02 [/JORNADA_ARTIGO_V1]","01 A\n02   "]) {
    assert.equal(editionCredits(text,keys),null);
  }
});
