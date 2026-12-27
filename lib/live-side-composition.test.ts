import assert from "node:assert/strict";
import test from "node:test";
import {
  fitSideLines, parseSideDraft, PORTRAIT, resolveSidePublication, SIDE_REFERENCE_SCALE, storyHref, TOP_RANGE,
  type SideDraft, type SideRow,
} from "./live-side-composition";

const story = { sourceId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", title: "Notícia", subtitle: "Entrada" };
const article = { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", slug: "outra-noticia", status: "published" };
const text = { text: "Uma frase.", articleId: null };
const link = { text: "O que aconteceu antes", articleId: article.id };
const draft: SideDraft = { ...PORTRAIT, title: null, intro: "Nova entrada", extras: [text, link], fit: true, rules: true };
const saved: SideRow = { article_id: story.sourceId, details: draft, revision: "v1", one: null, two: article };

test("a publicação acompanha apenas a peça da direita na viva, sem placar", () => {
  assert.equal(resolveSidePublication(saved, story, false, false), null);
  assert.equal(resolveSidePublication(saved, story, true, true), null);
  assert.equal(resolveSidePublication(saved, { ...story, sourceId: article.id }, true, false), null);
  assert.equal(resolveSidePublication(undefined, story, true, false), null);
  assert.equal(resolveSidePublication(saved, null, true, false), null);
  const out = resolveSidePublication(saved, story, true, false);
  assert.equal(out?.title, story.title);
  assert.deepEqual(out?.copy.lines, [
    { text: draft.intro, href: null }, { text: text.text, href: null },
    { text: link.text, href: "/noticias/outra-noticia" },
  ]);
  assert.equal(story.subtitle, "Entrada");
});

test("rejeita autorreferências, repetições, formatos inválidos e medidas fora do ensaio", () => {
  for (const patch of [
    { extras: [link, link] }, { extras: [{ ...link, articleId: story.sourceId }] },
    { extras: [text, text, text] }, { extras: [null] }, { title: "x".repeat(226) },
    { top: -1 }, { height: 489 }, { extras: [{ articleId: "https://example.test", text: "x" }] },
  ]) assert.equal(parseSideDraft({ ...draft, ...patch }, story), null);
  assert.deepEqual(parseSideDraft(draft, story), draft);
});

test("uma chamada retirada não se transforma em frase, e uma mudança de slug é acompanhada", () => {
  for (const two of [null, { ...article, status: "draft" }, { ...article, id: story.sourceId }]) {
    const out = resolveSidePublication({ ...saved, two }, story, true, false);
    assert.deepEqual(out?.draft.extras, [text]);
    assert.equal(out?.copy.lines.length, 2);
  }
  assert.equal(storyHref({ ...article, slug: "../outro" }), null);
  const out = resolveSidePublication({ ...saved, two: { ...article, slug: "novo" } }, story, true, false);
  assert.equal(out?.copy.lines[2].href, "/noticias/novo");
});

test("campos herdados acompanham correções da redação e permitem retirar a entrada", () => {
  const clean = parseSideDraft({ ...draft, title: story.title, intro: story.subtitle, extras: [] }, story);
  const current = { ...story, title: "Correção", subtitle: "Nova" };
  const rendered = resolveSidePublication({ ...saved, details: clean }, current, true, false);
  assert.equal(rendered?.title, current.title);
  assert.equal(rendered?.copy.lines[0].text, current.subtitle);
  const noIntro = resolveSidePublication({ ...saved, details: { ...draft, intro: "" } }, story, true, false);
  assert.equal(noIntro?.copy.lines.length, 2);
});

test("prioridade pela ordem escolhida, sem cortar uma frase nem saltar a segunda", () => {
  assert.deepEqual(fitSideLines([20, 40, 20], 100, 10, true), { count: 3, gap: 10, lift: 0 });
  assert.equal(fitSideLines([20, 40, 20], 99, 10, true).count, 2);
  assert.equal(fitSideLines([20, 40, 20], 50, 10, true).count, 1);
  assert.equal(fitSideLines([20, 40, 20], -1, 10, true).count, 1);
  assert.equal(fitSideLines([20, 40, 20], 10, 10, false).count, 3);
  assert.equal(fitSideLines([20, 40, 20], 200, 10, true).gap, 24);
});

test("sobe apenas pelo espaço em falta e desce quando o texto volta a caber", () => {
  const maxLift = (PORTRAIT.top - TOP_RANGE[0]) / SIDE_REFERENCE_SCALE;
  assert.equal(maxLift, 24);
  const fit = (room: number) => fitSideLines([20, 40, 20], room, 10, true, maxLift);
  assert.deepEqual(fit(110), { count: 3, gap: 15, lift: 0 });
  assert.deepEqual(fit(91.5), { count: 3, gap: 10, lift: 8.5 });
  assert.deepEqual(fit(76), { count: 3, gap: 10, lift: 24 });
  assert.deepEqual(fit(100), { count: 3, gap: 10, lift: 0 });
});

test("complementos opcionais só saem depois de esgotar a margem e não deixam a foto presa no topo", () => {
  assert.deepEqual(fitSideLines([20, 40, 20], 75, 10, true, 24), { count: 2, gap: 15, lift: 0 });
  assert.deepEqual(fitSideLines([20, 40, 20], 60, 10, true, 24), { count: 2, gap: 10, lift: 10 });
  assert.deepEqual(fitSideLines([20, 40, 20], 60, 10, false, 24), { count: 3, gap: 10, lift: 24 });
  assert.equal(fitSideLines([], -13, 10, false, 24).lift, 13);
  assert.equal(fitSideLines([40], 5, 10, true, 24).lift, 24);
});

test("preserva o texto das edições antigas e garante margem no topo", () => {
  for (const top of [0, 14, 25, 55, 148]) {
    const saved = parseSideDraft({ ...draft, top }, story);
    assert.deepEqual(saved, { ...draft, top: Math.max(25, top) });
  }
});
