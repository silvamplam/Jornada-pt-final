import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { leftLeadStyles } from "../components/public/publicLeftLeadStyles";
import { twoLeadStyles } from "../components/public/publicTwoLeadStyles";

const renderer = readFileSync("components/public/PublicHierarchicalComposition.tsx", "utf8");
const compositionStyles = renderer.match(/const hierarchicalCompositionStyles = `([\s\S]*?)`;/)?.[1] ?? "";
const posteriorStyles = renderer.match(/const hierarchicalPosteriorMomentsStyles = `([\s\S]*?)`;/)?.[1] ?? "";

function mediaBlock(source: string, maxWidth: number, nextMaxWidth?: number) {
  const start = source.indexOf(`@media (max-width: ${maxWidth}px)`);
  assert.ok(start >= 0, `breakpoint ${maxWidth}px em falta`);
  const end = nextMaxWidth ? source.indexOf(`@media (max-width: ${nextMaxWidth}px)`, start + 1) : source.length;
  assert.ok(end > start, `fim do breakpoint ${maxWidth}px em falta`);
  return source.slice(start, end);
}

test("desktop público usa a arquitetura interpretativa promovida do preview", () => {
  const desktop = compositionStyles.slice(0, compositionStyles.indexOf("@media (max-width: 980px)"));

  assert.match(desktop, /composition-interpretive-dominant[\s\S]*grid-template-columns: minmax\(0, 5fr\) minmax\(0, 4fr\)/);
  assert.match(desktop, /composition-interpretive-chronicles[\s\S]*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(leftLeadStyles, /composition-left-lead-main \{\s*grid-column: span 5/);
  assert.match(leftLeadStyles, /composition-left-lead-center \{\s*grid-column: span 4/);
  assert.match(leftLeadStyles, /composition-left-lead-side \{\s*grid-column: span 3/);
  assert.match(twoLeadStyles, /composition-two-leads-left \{\s*grid-column: span 7/);
  assert.match(twoLeadStyles, /composition-two-leads-compact-column \{\s*grid-column: span 5/);
  assert.match(desktop, /composition-interpretive-news \{[\s\S]*grid-column: span 9/);
  assert.match(desktop, /composition-interpretive-editorial \{[\s\S]*grid-column: span 3/);
  assert.match(compositionStyles, /composition-interpretive-news-full \{\s*grid-column: 1 \/ -1;/);
});

test("tablet reorganiza os blocos interpretativos sem alterar a ordem editorial", () => {
  const tablet = mediaBlock(compositionStyles, 980, 720);

  assert.match(tablet, /composition-interpretive-opening \{[\s\S]*grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(leftLeadStyles, /@container left-lead \(max-width: 948px\)[\s\S]*composition-left-lead-main, \.composition-left-lead-center \{ grid-column: span 6/);
  assert.match(leftLeadStyles, /composition-left-lead-side \{\s*grid-column: 1 \/ -1;\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(twoLeadStyles, /@container two-leads \(max-width: 820px\)[\s\S]*composition-two-leads-compact-column \{\s*grid-column: 1 \/ -1/);
});

test("em ecrãs estreitos a abertura e as zonas passam a uma coluna", () => {
  const mobile = mediaBlock(compositionStyles, 720);
  assert.match(mobile, /composition-interpretive-dominant,\s*\.composition-interpretive-chronicles \{\s*grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(leftLeadStyles, /@container left-lead \(max-width: 548px\)\s*\{\s*\.composition-left-lead-grid \{ display: block/);
  assert.match(twoLeadStyles, /@container two-leads \(max-width: 548px\)\s*\{\s*\.composition-two-leads-grid,[^{}]*\{ display: block/);
});

test("momentos posteriores conservam o ritmo responsivo já validado", () => {
  assert.match(posteriorStyles, /gap: 34px/);
  assert.match(posteriorStyles, /@media \(max-width: 840px\)[\s\S]*gap: 28px[\s\S]*padding-top: 20px/);
  assert.match(posteriorStyles, /@media \(max-width: 680px\)[\s\S]*gap: 24px[\s\S]*padding-top: 18px/);
});
