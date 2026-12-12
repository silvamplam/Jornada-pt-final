import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const component = readFileSync("components/public/PublicMatchdayClassification.tsx", "utf8");
const css = readFileSync("components/public/PublicMatchdayClassification.module.css", "utf8");

test("título e cabeçalhos descrevem a jornada, as equipas e os três grupos", () => {
  assert.match(component, /<h2 id="classification-title">Classificação<\/h2>/);
  assert.match(component, /Até à \{matchday\}\.ª jornada/);
  assert.match(component, /<th scope="colgroup"[^>]+colSpan=\{columns.length\}/);
  assert.match(component, /<th [^>]+scope="row" aria-label=\{row.fullName\}/);
  assert.match(component, /title=\{description\}/);
  assert.match(css, /\.table thead tr:first-child th\[data-split="total"\] \{[^}]*background: var\(--navy\)/);
  assert.match(css, /\.table thead tr:last-child th \{[^}]*border-bottom: 2px solid/);
});

test("os pontos abrem cada grupo e a forma aparece uma vez por clube", () => {
  const columns = component.slice(component.indexOf("const columns"), component.indexOf("function RecentForm"));
  assert.deepEqual(Array.from(columns.matchAll(/label: "(\w+)"/g), match => match[1]),
    ["Pts", "J", "V", "E", "D", "GM", "GS", "DG"]);
  assert.match(component, /split === "total" \? totalClassificationStats\(row\) : row\[split\]/);
  assert.match(component, /<RecentForm results=\{row.recentForm\}/);
  assert.match(component, /title=\{title\}/);
  assert.match(component, /label\.slice\(1\)/);
  assert.match(css, /font-variant-numeric: tabular-nums/);
  assert.match(css, /\.table tbody tr:nth-child\(even\) \{[^}]*--row:/);
  assert.match(css, /\.table tbody tr:hover \{[^}]*--row:/);
});

test("a vista estreita seleciona um grupo na mesma tabela, sem alterar a classificação", () => {
  assert.equal(component.match(/<table\s/g)?.length, 1);
  assert.match(component, /type="radio"\s+value=\{key\}\s+defaultChecked=\{key === "total"\}/);
  assert.match(component, /<colgroup key=\{key\} data-split=\{key\}>/);
  assert.match(component, /<td className=\{styles.rank\}>\{index \+ 1\}/);
  assert.doesNotMatch(component, /fetch\(|\.sort\(|"use client"/);
  const narrow = css.slice(css.indexOf("@media (max-width: 1151px)"));
  for (const key of ["total", "home", "away"]) {
    assert.ok(narrow.includes(`.choice[value="${key}"]:checked ~ .scroll [data-split]:not([data-split="${key}"])`));
  }
  assert.match(narrow, /\.choice:focus-visible \+ \.tab/);
});
