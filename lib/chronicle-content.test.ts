import test from "node:test";
import assert from "node:assert/strict";
import { chronicleBlocks, chronicleClip, insertChronicleBlock, canShowClip } from "./chronicle-content";
import { publicArticleParagraphs } from "./public-article-paragraphs";

const origin = "https://local.invalid";
const photo = origin + "/storage/v1/object/public/editorial-images/editorial/sha256/" + "a".repeat(64) + ".jpg";
const two = photo.replace("a".repeat(64), "b".repeat(64));
const summary = { title: "Jogo", embedUrl: "https://vsports.pt/liga/embd/resumo-1234" };
const finished = [{ id: "c", status: "finished" }];
const links = { c: "/noticias/cronica" };
const vod = "https://www.vsports.pt/vod/135974/m/30496/vsports/" + "a".repeat(32);
const item = "@[O fora de jogo de Livolant](" + vod + ")";
const summaries = new Map([["c", summary]]);

test("texto, dois subtítulos, fotos e vídeo mantêm a ordem, a legenda e as repetições do texto", () => {
  const b = chronicleBlocks(publicArticleParagraphs(["A", "## Arbitragem", "![Lance. Foto do clube.]("+photo+")",
    "A", item, "## Reações", "![Festejo. Foto do clube.]("+two+")"].join("\r\n\r\n")), null, origin);
  assert.deepEqual(b.map(x => x.kind), ["text","heading","photo","text","clip","heading","photo"]);
  assert.equal(b[2].text, "Lance. Foto do clube.");
  assert.equal(b[1].text, "Arbitragem");
});

test("inserir no meio de uma frase não a corta nem apaga onzes, parágrafos ou espaço entre blocos", () => {
  assert.deepEqual(insertChronicleBlock("Um lance.\n\nOnzes", 3, "## Defesa"),
    {body:"Um lance.\n\n## Defesa\n\nOnzes",cursor:22});
  assert.equal(insertChronicleBlock("A\n\nB", 3, "X").body, "A\n\nX\n\nB");
  assert.equal(insertChronicleBlock("A", 0, "X").body, "X\n\nA");
  assert.equal(insertChronicleBlock("A", 1, "X").body.trim(), "A\n\nX");
});
test("não repete a capa, fotos ou vídeo, nem aceita destinos externos ou imagens sem legenda", () => {
  const rows = [photo, two, two, "javascript:alert(1)", two + "?x", two.replace(origin,"https://outside.invalid")].map(s => "![legenda]("+s+")");
  const blocks = chronicleBlocks([...rows, "![]("+two+")", item, item], photo, origin);
  assert.deepEqual(blocks.map(o=>o.kind), ["photo","clip"]);
});
test("sem vídeo não há botão nem secção em branco, mesmo com o marcador antigo", () => {
  assert.deepEqual(chronicleBlocks(["A", "[Resumo VSPORTS]", "B"]).map(b=>b.text), ["A","B"]);
  assert.deepEqual(chronicleBlocks(["A"]).map(b=>b.kind), ["text"]);
});
test("o leitor recebe apenas excertos do VSPORTS, identificados, distintos e sem reprodução automática", () => {
  const src = "https://vsports.pt/embd/135974/m/30496/vsports/" + "a".repeat(32) + "?autostart=false";
  for (const url of [src, vod, vod.replace("www.", "ligaportugal."), src.replace("false","true")]) {
    assert.deepEqual(chronicleClip(url),{src, id:"135974"});
  }
  for (const url of ["https://outro.invalid/liga/embd/video-45", "javascript:alert(1)", "https://vsports.pt:444/liga/embd/lance-44",
    "https://vsports.pt/liga/embd/resumo-flash-136008",summary.embedUrl,"https://www.vsports.pt/liga/embd/liga-16-j-resumo-clubes-999",
    "https://user@vsports.pt/liga/embd/video-45", "https://vsports.pt/embd/17", "<iframe>"]) {
    assert.equal(chronicleClip(url),null);
  }
  const clips = chronicleBlocks([item, "@[Outro nome](https://vsports.pt/liga/embd/var-135974)", "@[]("+src+")",
    "@[Entrevista](https://vsports.pt/liga/vod/entrevista-2345)", "@[erro](https://outro.invalid/video)"]);
  assert.deepEqual(clips.map(c=>c.text),["O fora de jogo de Livolant","Entrevista"]);
});
test("o lance só se vê na crónica do jogo terminado, sem depender de um resumo", () => {
  const clip = {id:"135974"};
  const league = "liga-portugal";
  assert.ok(canShowClip(clip,"cronica",links,finished,summaries,league));
  assert.ok(canShowClip(clip,"cronica",links,finished,new Map(),league));
  assert.ok(!canShowClip({id:"1234"},"cronica",links,finished,summaries,league));
  assert.ok(!canShowClip(clip,"cronica",links,finished,new Map([["c",{embedUrl:vod.replace("/vod/","/embd/")}]]),league));
  assert.ok(!canShowClip(clip,"cronica",links,finished,summaries,"outro"));
  assert.ok(!canShowClip(clip,"outro",links,finished,summaries,league));
  assert.ok(!canShowClip(clip,"cronica",{...links,d:links.c},finished,summaries,league));
  assert.ok(!canShowClip(clip,"cronica",links,[{id:"c",status:"live"}],summaries,league));
});
