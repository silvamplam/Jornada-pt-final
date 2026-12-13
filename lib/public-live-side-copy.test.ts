import assert from "node:assert/strict";
import test from "node:test";
import calls from "../data/chamadas-laterais.json";
import { liveSideCopy } from "./public-live-side-copy";

const source = {
  linkUrl: "/noticias/exemplo",
  title: "A equipa da casa empata nos descontos",
  label: "Clube A 2-2 Clube B | Liga",
  text: "O guarda-redes fez três defesas.",
};

test("a chamada própria é exclusiva da notícia e da versão revista", () => {
  const links = new Set<string>();
  for (const { source: article, summary } of calls) {
    assert.ok(article.linkUrl.startsWith("/noticias/"));
    assert.ok(!links.has(article.linkUrl));
    links.add(article.linkUrl);
    assert.ok(summary.trim());
    assert.deepEqual(liveSideCopy(article), { label: null, text: summary });
    for (const field of ["linkUrl", "title", "label", "text"] as const) {
      const updated = { ...article, [field]: "versão corrigida" };
      assert.notEqual(liveSideCopy(updated).text, summary);
    }
  }
});

test("um novo resultado conserva equipas, marcador, desempate e competição", () => {
  const label = "Clube A 0-0 Clube B (4-5 nos penáltis) | Taça";
  const article = Object.freeze({ ...source, label });
  assert.deepEqual(liveSideCopy(article), {
    label: null, text: "Clube A 0-0 Clube B (4-5 nos penáltis) · Taça",
  });
  assert.equal(article.label, label);
  assert.equal(article.text, source.text);
});

test("a chamada não duplica o assunto no título ou no pós-título", () => {
  assert.equal(liveSideCopy({ ...source, label: "A EQUIPA DA CASA" }).text, source.text);
  assert.equal(liveSideCopy({ ...source, label: "guarda-redes" }).text, source.text);
  assert.deepEqual(liveSideCopy({ ...source, label: "Seleção" }), {
    label: null, text: "Seleção · O guarda-redes fez três defesas.",
  });
});

test("uma chamada incompleta não inventa texto nem perde contexto", () => {
  assert.deepEqual(liveSideCopy({ ...source, label: null }), { label: null, text: source.text });
  assert.deepEqual(liveSideCopy({ ...source, label: "Taça", text: null }), { label: null, text: "Taça" });
  assert.deepEqual(liveSideCopy({ ...source, label: null, text: null }), { label: null, text: null });
});
