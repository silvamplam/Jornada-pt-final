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

test("os últimos quatro jogos têm coluna própria, com o clube identificado ao deslizar", () => {
  const [desktop, phone] = css.split("@media (max-width: 595px)");
  assert.doesNotMatch(component, /mobileForm/);
  assert.equal(component.match(/<RecentForm results=\{row.recentForm\}/g)?.length, 1);
  assert.match(component, /<td className=\{styles.formColumn\}>[\s\S]*?styles.formClub[\s\S]*?row.publicName[\s\S]*?<RecentForm/);
  assert.match(desktop, /\.formClub \{ display: none; \}/);
  assert.doesNotMatch(phone, /\.formColumn \{[^}]*display: none/);
  assert.match(phone, /\.formClub \{\s*display: flex;/);
  assert.match(phone, /\.scroll \{ scroll-snap-type: x proximity; \}/);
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

test("a primeira vista inclui a diferença de golos até aos 320px e a segunda contém a forma recente", () => {
  const phone = css.split("@media (max-width: 595px)")[1];
  assert.match(component, /<colgroup className=\{styles.formColumn\}><col \/><\/colgroup>/);
  assert.match(phone, /--form: 50%;/);
  const widths = phone.match(/\.table \{\s*width: (\d+)%;\s*min-width: (\d+)px;/);
  assert.ok(widths);
  assert.equal(Number(widths[1]) / 2, 100);
  assert.ok(Number(widths[2]) / 2 <= 320 - 2 * 16);
  assert.match(phone, /\.guide span \{ display: inline;/);
});
