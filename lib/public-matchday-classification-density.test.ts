import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const page = readFileSync(
  "app/competicoes/[competitionSlug]/[seasonLabel]/jornadas/[matchdayNumber]/page.tsx",
  "utf8",
);
const css = readFileSync("components/public/PublicMatchdayClassification.module.css", "utf8");
const editorial = readFileSync("components/public/PublicEditorialLayout.tsx", "utf8");

test("a classificação ocupa a largura editorial e mantém as linhas compactas com os emblemas", () => {
  assert.match(page, /#classificacao \{\s*width: min\(100%, 1200px\);\s*max-width: 1200px;/);
  assert.match(page, /badge: <TeamBadge team=\{team\} variant="compact" \/>/);
  assert.match(css, /\.badge \{[^}]*height: 28px;/);
  assert.match(css, /\.table tbody th \{[^}]*height: 30px;/);
  assert.match(css, /\.table tr > td \{[^}]*padding: 1px 2px;[^}]*border: 0;/);
  assert.doesNotMatch(css, /translateY/);
});

test("posição e clube mantêm os mesmos recuos ao percorrer a tabela no telemóvel", () => {
  const mobile = css.slice(css.indexOf("@media (max-width: 639px)"));
  assert.match(css, /\.scroll \{[^}]*overflow-x: auto/);
  assert.match(css, /\.table \.rank \{ width: var\(--position\)/);
  assert.match(mobile, /\.rank,\s*\.table tr > \.club \{[^}]*position: sticky;[^}]*left: 0;/);
  assert.match(mobile, /\.table tr > \.club \{\s*left: var\(--position\)/);
  assert.match(mobile, /\.name \{[^}]*white-space: normal/);
});

test("o Destaque da Jornada admite um parágrafo visível", () => {
  assert.match(
    editorial,
    /\.public-complement-body p \{[\s\S]*?-webkit-line-clamp: 3;[\s\S]*?line-clamp: 3;/,
  );
});
