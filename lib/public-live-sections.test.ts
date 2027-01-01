import assert from "node:assert/strict";
import test from "node:test";
import { liveSectionIndex } from "./public-live-sections";
import { composePublicEditorialColumnRuns } from "./public-editorial-column-runs";

const zone = (zoneId: string) => ({ kind: "zone", zoneId } as const);
const slots = (n: number) => Array.from({length: 6}, (_, i) => ({ item: i < n ? { title: "Notícia" } : null }));
const entry = (publicTitle: string, n = 4) => ({publicTitle, slots: slots(n)});
const video = {kind: "video"} as const;

test("as zonas curtas da Liga mantêm a âncora sem alterar os atalhos da capa", () => {
  const zones = new Map([
    ["a", entry("Atualidade", 1)], ["b", entry("Benfica", 2)],
    ["c", entry("Porto", 3)], ["d", entry("Sporting", 0)],
  ]);
  const blocks = [...[...zones.keys()].map(zone), video];
  assert.deepEqual(liveSectionIndex(blocks, zones, true, 1).links.map(link => link.id),
    ["zona-atualidade", "zona-benfica", "zona-porto", "zona-resumos"]);
  assert.deepEqual(liveSectionIndex(blocks, zones, true).links.map(link => link.id), ["zona-resumos"]);
});

test("as escolhas da Mesa mantêm as posições e os nomes curtos têm uma ordem estável", () => {
  const values = ["Sporting", "1ª Liga", "Atualidade", "Futebol internacional", "Porto", "Na margem", "Benfica", "Modalidades"];
  const zones = new Map(values.map(name => [name, entry(name)]));
  const blocks = values.map(zone);
  const group = {kind:"column_run", key:"grupo", publicTitle:"Do que se fala", zones:Array.from({length:5}, () => entry("Tema",5))} as const;
  const {links,anchors} = liveSectionIndex([video, group, {kind:"latest"}, ...blocks], zones, true);
  assert.deepEqual(links.map(l => l.label), ["Atualidade", "1ª Liga", "Benfica", "Porto", "Sporting", "Internacional", "Modalidades", "Na margem", "Do que se fala", "Resumos"]);
  assert.deepEqual(blocks.map(b => b.zoneId), values);
  assert.equal(anchors.get("1ª Liga"), "zona-1a-liga");
  assert.equal(anchors.get("grupo"), "zona-do-que-se-fala");
  assert.equal(anchors.get("video"), "zona-resumos");
  assert.equal(anchors.get("Futebol internacional"), "zona-internacional");
  assert.deepEqual(liveSectionIndex([...blocks].reverse(), zones, false).links, links.slice(0,8));
});

test("secções condicionais contam peças publicadas, agrupam variantes e evitam destinos vazios", () => {
  const zones = new Map([
    ["a",entry("Na margem",3)], ["b",entry("FC Porto")], ["c",entry("Porto")], ["d",entry("Seleção",5)],
    ["e",entry("2.ª Liga")], ["f",entry("Taça de Portugal")], ["g",entry("Futebol feminino")],
    ["h",entry("Outros assuntos")], ["i",entry("")], ["j",entry("Mercado",0)], ["k",entry("  Época   de ouro ")],
  ]);
  const result = liveSectionIndex([video, ...[...zones.keys()].map(zone), zone("missing")], zones, false);
  assert.deepEqual(result.links.map(l => l.label), ["Porto","Futebol feminino","Seleção","Taça de Portugal","2ª Liga","Época de ouro"]);
  assert.equal(result.anchors.get("k"), "zona-epoca-de-ouro");
  assert.equal(result.anchors.size, result.links.length);
  assert.equal(liveSectionIndex([], zones, true).links.length, 0);
});

test("as cinco colunas só geram um atalho comum quando o grupo é publicado", () => {
  for (const enabled of [false, true]) {
    const cols = [1,2,3,4,5].map(position => ({
      key:String(position), visualFamily:"five_news_column", slots:slots(5),
      columnGroup:{id:"grupo", position, enabled, publicTitle:"Do que se fala"},
    }));
    const blocks = composePublicEditorialColumnRuns(cols.map(c => zone(c.key)), b => cols.find(c => c.key === b.zoneId));
    const {links} = liveSectionIndex(blocks, new Map(), false);
    assert.deepEqual(links.map(l => l.label), enabled ? ["Do que se fala"] : []);
  }
});
