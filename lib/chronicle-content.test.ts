import test from "node:test";
import assert from "node:assert/strict";
import { chronicleBlocks, chronicleVideo, insertChronicleBlock, SUMMARY_MARK } from "./chronicle-content";
import { publicArticleParagraphs } from "./public-article-paragraphs";

const origin = "https://local.invalid";
const photo = origin + "/storage/v1/object/public/editorial-images/editorial/sha256/" + "a".repeat(64) + ".jpg";
const two = photo.replace("a".repeat(64), "b".repeat(64));
const summary = { title: "Jogo", embedUrl: "https://vsports.pt/liga/embd/resumo-1234" };
const finished = [{ id: "c", status: "finished" }];
const links = { c: "/noticias/cronica" };
const summaries = new Map([["c", summary]]);

test("texto, dois subtítulos, fotos e vídeo mantêm a ordem, a legenda e as repetições do texto", () => {
  const b = chronicleBlocks(publicArticleParagraphs(["A", "## Arbitragem", "![Lance. Foto do clube.]("+photo+")",
    "A", SUMMARY_MARK, "## Reações", "![Festejo. Foto do clube.]("+two+")"].join("\r\n\r\n")), null, origin);
  assert.deepEqual(b.map(x => x.kind), ["text","heading","photo","text","summary","heading","photo"]);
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
  const blocks = chronicleBlocks([...rows, "![]("+two+")", SUMMARY_MARK, SUMMARY_MARK], photo, origin);
  assert.deepEqual(blocks.map(o=>o.kind), ["photo","summary"]);
});
test("só o VSPORTS publicado do cartão inequivocamente associado ao artigo e ao jogo terminado", () => {
  const league = "liga-portugal";
  assert.deepEqual(chronicleVideo("cronica",links,finished,summaries,league),summary);
  assert.equal(chronicleVideo("cronica",links,finished,summaries,"outro"),null);
  assert.equal(chronicleVideo("outro",links,finished,summaries,league),null);
  assert.equal(chronicleVideo("cronica",{...links,d:links.c},finished,summaries,league),null);
  assert.equal(chronicleVideo("cronica",links,[{id:"c",status:"live"}],summaries,league),null);
  assert.equal(chronicleVideo("cronica",links,finished,new Map(),league),null);
  assert.equal(chronicleVideo("cronica",links,finished,new Map([["c",{...summary,embedUrl:"https://other.invalid/liga/embd/1"}]]),league),null);
});
