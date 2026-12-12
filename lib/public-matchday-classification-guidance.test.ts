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

test("os pontos abrem cada grupo e os resultados recentes são comuns aos três grupos", () => {
  const columns = component.slice(component.indexOf("const columns"), component.indexOf("function RecentForm"));
  assert.deepEqual(Array.from(columns.matchAll(/label: "(\w+)"/g), match => match[1]),
    ["Pts", "J", "V", "E", "D", "GM", "GS", "DG"]);
  assert.match(component, /split === "total" \? totalClassificationStats\(row\) : row\[split\]/);
  assert.match(component, /<RecentForm results=\{row.recentForm\}/);
  assert.match(css, /font-variant-numeric: tabular-nums/);
  assert.match(css, /\.table tbody tr:nth-child\(even\) \{[^}]*--row:/);
  assert.match(css, /\.table tbody tr:hover \{[^}]*--row:/);
});

test("os últimos resultados mantêm a letra, o recinto e o detalhe, com três fundos distintos", () => {
  assert.match(component, /const \[result, , venue\] = label/);
  assert.match(component, /<b>\{result\}<\/b><small>\{venue\}<\/small>/);
  assert.match(component, /title\.replace\(label, /);
  assert.match(component, /title=\{description\} role="img" aria-label=\{description\}/);
  assert.match(css, /\.form b \{[^}]*font-weight: 700;/);
  const fills = Array.from(css.matchAll(/\.form \[data-result="([VED])"\] b \{ background: (#[a-f0-9]+);/g));
  assert.deepEqual(fills.map(match => match[1]).sort(), ["D", "E", "V"]);
  assert.equal(new Set(fills.map(match => match[2])).size, 3);
});

test("no telemóvel os quatro resultados passam da última coluna para junto do clube fixo", () => {
  assert.match(component, /className=\{styles.mobileForm\}>Últimos 4/);
  assert.match(component, /className=\{styles.mobileForm\}><RecentForm results=\{row.recentForm\}/);
  assert.match(component, /<td className=\{styles.formColumn\}><RecentForm results=\{row.recentForm\}/);
  const [desktop, phone] = css.split("@media (max-width: 595px)");
  assert.match(desktop, /\.mobileForm \{ display: none; \}/);
  assert.match(phone, /\.table \.formColumn \{ display: none; \}/);
  assert.match(phone, /\.mobileForm \{\s*display: flex;/);
  assert.match(phone, /--form: 0px;/);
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

test("a coluna dos últimos quatro deixa de reservar espaço e a diferença de golos cabe a partir de 320px", () => {
  const phone = css.split("@media (max-width: 595px)")[1];
  // Hiding only the col leaves an empty colgroup, which still takes up one track.
  assert.match(component, /<colgroup className=\{styles.formColumn\}><col \/><\/colgroup>/);
  assert.match(phone, /\.table \.formColumn \{ display: none; \}/);
  const minWidth = Number(phone.match(/\.table \{ min-width: (\d+)px;/)?.[1]);
  assert.ok(minWidth <= 320 - 2 * 16);
  assert.match(phone, /@media \(max-width: 319px\) \{\s*\.guide span \{ display: inline;/);
});
