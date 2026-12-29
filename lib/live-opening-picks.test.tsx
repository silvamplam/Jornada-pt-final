import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import { orderedOpening, prepareOpeningDesk, validFive } from "./live-opening-picks";
import { editionDiff, visibleLatest, type Layout } from "./redacao-automatica/mesa-edicao";
import PublicLatestNewsBlock from "../components/public/PublicLatestNewsBlock";

(globalThis as typeof globalThis & { React: typeof React }).React = React;
const rows = Array.from({length: 40}, (_, i) => ({
  id: "00000000-0000-4000-8000-" + String(i).padStart(12, "0"), pos: i + 1,
  linkUrl: "/noticias/a" + i, title: "Notícia " + i, zone: "Futebol", label: "Mercado", time: "14:00",
}));
const picks = { revision: "r", items: [31, 4, 9, 2, 1].map((n,i)=>({...rows[n],pos:i+1})) };

test("só se podem guardar cinco posições válidas distintas", () => {
  const keys = picks.items.map(row => row.id);
  assert.ok(validFive(keys));
  for (const bad of [null, {}, keys.slice(1), keys.concat(keys[0]), [...keys].fill("qualquer"),
    Array(5).fill(rows[3].id)]) assert.equal(validFive(bad), false);
});

test("a proposta inicial segue a viva e deixa pesquisar fora da reserva e noutras zonas", () => {
  const taken = [rows[1], {linkUrl: rows[2].linkUrl + "?item=3"}, {title:"  NOTÍCIA   4 "}];
  const initial = prepareOpeningDesk(rows, taken, null, rows.slice(0,12).map(r=>r.linkUrl));
  assert.deepEqual(initial.slots, [0,3,5,6,7].map(i=>rows[i].id));
  assert.ok(initial.choices.includes(rows[35]));
  const edited = prepareOpeningDesk(rows, taken, picks, []);
  assert.deepEqual(edited.slots,[rows[31].id, "", rows[9].id, "", ""]);
});

test("a seleção exclui a peça da direita mas pode recuperar antigas notícias associadas", () => {
  const page: Layout={picks,slots:[],latest:rows.slice(0,25),games:[],companion:null};
  assert.deepEqual(visibleLatest(page),picks.items);
  const right = {kind:"opening",slot:5,id:"s",title:"Direita",slug:"a4",related:["a9"]};
  assert.deepEqual(visibleLatest({...page,slots:[right]}).map(r=>r.id),[31,9,2,1,0].map(i=>rows[i].id));
  assert.deepEqual(editionDiff({...page, slots:[right]}, {...page, slots:[{...right, related:[]}]}), []);
  assert.deepEqual(visibleLatest({...page,companion:"zona"}),rows.slice(0,5));
  assert.deepEqual(visibleLatest({...page,picks:null}),rows.slice(0,5));
  assert.equal(orderedOpening(picks.items,rows).length,40);
});

test("a lista escolhida conserva cinco mesmo com título personalizado e sem peça lateral", () => {
  const items = orderedOpening(picks.items, rows).map(r => ({ ...r, timeLabel:r.time }));
  const $=load(renderToStaticMarkup(<PublicLatestNewsBlock items={items} title="Em foco" curatedOpening fitLiveOpening />));
  assert.equal($("[data-opening-picks] h3").text(),"Em foco");
  assert.deepEqual($(".public-news-title").map((_,el)=>$(el).attr("href")).get(),picks.items.map(r=>r.linkUrl));
  assert.equal($(".public-news-item time").length,5);
});

test("uma chamada retirada não regressa pela lista de reserva antiga", () => {
  const links = [rows[1].linkUrl, rows[3].linkUrl];
  const next = orderedOpening([], [rows[1],rows[2],rows[2],rows[3],rows[4]], links);
  assert.deepEqual(next, [rows[2],rows[4]]);
});
