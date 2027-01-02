import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { publicLiveOpeningStyles } from "../components/public/publicLiveOpeningStyles";

const layout = readFileSync("components/public/PublicEditorialLayout.tsx", "utf8");
const sharedStyles = readFileSync("components/public/publicEditorialStyles.ts", "utf8");
const contextPostTitle = readFileSync("components/public/PublicContextPostTitle.tsx", "utf8");

test("a grelha identifica semanticamente qual zona lateral existe", () => {
  assert.match(layout, /data-has-latest=\{hasLatestNews \? "true" : "false"\}/);
  assert.match(layout, /data-has-context=\{hasSideBlock \? "true" : "false"\}/);
  assert.match(layout, /data-top-columns=\{topColumnCount\}/);
});

test("o estado completo preserva a geometria aprovada", () => {
  assert.match(
    layout,
    /public-matchday-lead-grid\[data-top-columns="3"\] \{\s*grid-template-columns: minmax\(0, 1fr\) minmax\(220px, 235px\) minmax\(190px, 205px\);/,
  );
  assert.match(layout, /grid-template-columns: minmax\(250px, 1fr\) minmax\(0, 420px\);/);
  assert.match(layout, /height: 300px;\s*max-height: 300px;/);
  assert.match(layout, /font-size: clamp\(30px, 1\.9vw, 34px\);/);
  assert.doesNotMatch(layout, /data-top-columns="3"[^}]*?public-editorial-main-image/);
});

test("sem Contexto cresce a coluna principal e mantém Últimas na largura aprovada", () => {
  assert.match(
    layout,
    /data-top-columns="2"\]\[data-has-latest="true"\]\[data-has-context="false"\] \{\s*grid-template-columns: minmax\(0, 1fr\) minmax\(220px, 235px\);/,
  );
  assert.match(layout, /data-top-columns="2"\] \.public-editorial-main-image \{\s*height: 285px;\s*max-height: 285px;/);
});

test("sem Últimas crescem moderadamente a coluna principal e o Contexto", () => {
  assert.match(
    layout,
    /data-top-columns="2"\]\[data-has-latest="false"\]\[data-has-context="true"\] \{\s*grid-template-columns: minmax\(0, 1fr\) minmax\(280px, 330px\);/,
  );
  assert.match(
    layout,
    /data-top-columns="2"\] \.public-cover-headline \{\s*grid-template-columns: minmax\(240px, 0\.76fr\) minmax\(480px, 1\.24fr\);\s*min-height: 285px;/,
  );
});

test("sem ambas a coluna principal e a imagem usam a largura editorial disponível", () => {
  assert.match(layout, /public-matchday-lead-grid\[data-top-columns="1"\] \{\s*grid-template-columns: minmax\(0, 1fr\);/);
  assert.match(
    layout,
    /data-top-columns="1"\] \.public-cover-headline \{\s*grid-template-columns: minmax\(280px, 0\.7fr\) minmax\(580px, 1\.3fr\);\s*min-height: 295px;/,
  );
  assert.match(layout, /data-top-columns="1"\] \.public-editorial-main-image \{\s*height: 295px;\s*max-height: 295px;/);
});

test("Manchete e Destaques continuam dentro da mesma coluna principal", () => {
  const functionStart = layout.indexOf("export function PublicEditorialLayout");
  const source = layout.slice(functionStart);
  const mainStart = source.indexOf('<div className="public-matchday-main-column">');
  const headline = source.indexOf("<PublicHeadlineBlock", mainStart);
  const highlights = source.indexOf("<PublicHighlightsSection", headline);
  const mainEnd = source.indexOf("</div>", highlights);
  const latest = source.indexOf("<PublicLatestNewsBlock", highlights);

  assert.ok(mainStart >= 0);
  assert.ok(headline > mainStart);
  assert.ok(highlights > headline);
  assert.ok(mainEnd > highlights);
  assert.ok(latest > mainEnd);
  assert.match(layout, /\.public-matchday-main-column \{\s*grid-template-columns: minmax\(0, 1fr\);/);
  assert.match(
    layout,
    /\.public-matchday-main-column > \.public-matchday-editorial,[\s\S]*?\.public-matchday-main-column > \.public-editorial-highlights-section,[\s\S]*?width: 100%;\s*min-width: 0;\s*box-sizing: border-box;/,
  );
  assert.match(
    layout,
    /\.public-matchday-main-column > \.public-editorial-highlights-section \{\s*padding-right: 0;\s*padding-left: 0;/,
  );
  assert.match(sharedStyles, /\.public-below-headline-highlights \.public-cover-story \{[\s\S]*?padding: 0;/);
  assert.match(sharedStyles, /\.public-below-headline-highlights \.public-highlight-image \{[\s\S]*?width: 100%;/);
});

test("o Contexto fecha a coluna pelo crescimento da imagem sem deformação", () => {
  assert.match(
    layout,
    /data-top-columns="2"\]\[data-has-latest="false"\]\[data-has-context="true"\] > \.public-side-editorial-block \{\s*grid-template-rows: minmax\(0, 1fr\);\s*align-content: stretch;/,
  );
  assert.match(layout, /grid-template-rows: minmax\(0, 1fr\) auto;/);
  assert.match(layout, /> \.public-side-editorial-image \{\s*height: 100%;\s*min-height: 0;\s*aspect-ratio: auto;/);
  assert.match(sharedStyles, /\.public-side-editorial-image img \{[\s\S]*?height: 100%;[\s\S]*?object-fit: cover;/);
  assert.doesNotMatch(layout, /data-top-columns="3"[^}]*?grid-template-rows: minmax\(0, 1fr\)/);
});

test("a abertura viva alinha a entrada lateral com os títulos dos destaques, sem incluir a margem inferior", () => {
  const withHighlights = ":has(.public-below-headline-highlights)";
  const rules = publicLiveOpeningStyles.replace(/\s+/g, " ").split("@media (min-width: 841px)")[1];
  const [columns, desktop] = rules.split("@media (min-width: 1181px)");
  assert.ok(columns.includes(withHighlights + " .public-below-headline-highlights { padding-bottom: 0;"));
  assert.ok(columns.includes(withHighlights + " > .public-side-editorial-block .public-side-editorial-image { contain: size;"));
  assert.ok(columns.includes(withHighlights + " { margin-bottom: 14px;"));
  assert.ok(desktop.includes(withHighlights + " { margin-bottom: 16px;"));

  const side = " > .public-side-editorial-block .public-side-editorial-inner";
  const flexible = desktop.indexOf(withHighlights + side + " {");
  assert.ok(flexible > desktop.indexOf(side + " {"));
  const lastRule = desktop.slice(flexible).split("}")[0];
  assert.match(lastRule, /grid-template-rows: minmax\(var\(--opening-photo-height\), 1fr\) auto;/);
  assert.doesNotMatch(publicLiveOpeningStyles.split("@media (max-width: 760px)")[1], /contain: size/);
});

test("as variantes são só da Jornada desktop e preservam os três breakpoints", () => {
  assert.match(layout, /@media \(min-width: 1181px\)/);
  assert.match(layout, /data-editorial-scope="matchday"/);
  assert.match(layout, /@media \(max-width: 1180px\)/);
  assert.match(layout, /@media \(max-width: 840px\)/);
  assert.match(layout, /@media \(max-width: 680px\)/);
  assert.doesNotMatch(layout, /data-editorial-scope="home"[^\n]*data-top-columns/);
});

test("PublicContextPostTitle mantém o limite visual dos Destaques", () => {
  assert.match(contextPostTitle, /data-editorial-slot="destaques-da-manchete"/);
  const sync = contextPostTitle.slice(contextPostTitle.indexOf("const syncClamp"), contextPostTitle.indexOf("const observer"));
  assert.ok(sync.indexOf("resetClamp();") >= 0 && sync.indexOf("resetClamp();") < sync.indexOf("getBoundingClientRect()"));
  assert.match(contextPostTitle, /editorialBoundary\.getBoundingClientRect\(\)\.bottom - paragraph\.getBoundingClientRect\(\)\.top/);
  assert.match(contextPostTitle, /paragraph\.style\.setProperty\("-webkit-line-clamp"/);
  assert.match(contextPostTitle, /window\.matchMedia\("\(max-width: 1180px\)"\)/);
});

test("a manchete em papel começa a 30 px do topo, mesmo com uma entrada curta", () => {
  const paper = publicLiveOpeningStyles.match(/\.public-editorial-main-image > img\) > \.public-cover-headline-copy \{([^}]+)\}/)?.[1] ?? "";
  assert.match(paper, /--opening-title-top: calc\(30px \/ 1\.25\)/);
  assert.match(paper, /--paper-start: [^;]*var\(--opening-ink-offset/);
  assert.match(paper, /padding-block: var\(--paper-start\)/);
  assert.match(paper, /align-content: start/);
});

test("a fusão só atinge a foto e deixa o placar na metade opaca da manchete", () => {
  const score = readFileSync("components/public/PublicOpeningScore.module.css", "utf8");
  assert.match(publicLiveOpeningStyles, /\.public-editorial-main-image > img\) > \.public-editorial-main-image > img \{[^}]*mask-image: var\(--paper-mask\)/);
  assert.doesNotMatch(publicLiveOpeningStyles, /\.public-editorial-main-image > img:only-child/);
  const desktop = score.split("@media (min-width: 1051px)")[1];
  assert.match(desktop, /\[data-top-columns="3"\] :global\(\.public-editorial-main-image\) > \.board > \.panel \{[^}]*left: auto;[^}]*right: 4\.1cqw;/);
});

test("Papel e Fusão partilham a serifa e o alinhamento da barra de destaques", () => {
  const headings = [...publicLiveOpeningStyles.matchAll(/([^{\n]+ > \.public-opening-highlights-title) \{([^}]*)\}/g)];
  const base = headings.find(([, , body]) => body.includes("background: rgb(5 35 64 / 8%);"));
  const fusion = headings.find(([, , body]) => body.includes("background: rgb(5 35 64 / 85%);"));
  assert.ok(base && fusion);
  assert.doesNotMatch(base[1], /data-headline-format/);
  assert.match(base[2], /min-height: 32px;/);
  assert.match(base[2], /font: 700 [^;]*"Jornada Papel Titulo", Georgia, serif;/);
  assert.match(base[2], /color: #102a40;/);
  assert.match(base[2], /padding-inline: var\(--highlights-start\) var\(--highlights-end\);/);
  assert.doesNotMatch(publicLiveOpeningStyles, /\.public-opening-highlights-title::after/);
  assert.match(fusion[1], /data-headline-format="fusion"/);
  assert.match(fusion[2], /color: #fff;/);
  assert.doesNotMatch(fusion[2], /font(?:-family)?:|padding(?:-inline)?:/);
});

test("Edição · título partilhado, 16 px até à lista e retrato adaptável", () => {
  assert.match(publicLiveOpeningStyles, /grid-template-areas: "main heading heading" "main latest context"/);
  assert.match(publicLiveOpeningStyles, /grid-template-areas: "main main" "heading heading" "latest context"/);
  assert.match(publicLiveOpeningStyles, /--filete-gap: 16px/);
  assert.match(publicLiveOpeningStyles, /--side-min-gap: 6\.4px;[^}]+var\(--filete-gap\) \+ var\(--side-top-adjust, 0px\) - var\(--side-lift/);
  assert.match(publicLiveOpeningStyles, /--side-frame-height:[^;]+213px\)/);
  assert.match(publicLiveOpeningStyles, /grid-template-rows: var\(--side-frame-height\) auto/);
});

test("o segundo assunto das Últimas muda de linha por inteiro e o ponto fica no intervalo", () => {
  const latest = readFileSync("components/public/PublicLatestNewsBlock.tsx", "utf8");
  // The clock cannot reserve a column on a wrapped line in the live opening.
  assert.match(publicLiveOpeningStyles, /\.public-news-meta \{[^}]*display: flex;[^}]*flex-wrap: wrap;[^}]*overflow: hidden;/);
  assert.match(publicLiveOpeningStyles, /\.public-news-context \{[^}]*display: contents;/);
  assert.match(publicLiveOpeningStyles, /\.public-news-context > span:first-child \{[^}]*font-weight: 700;/);
  assert.match(latest, /\.public-news-meta \.public-news-context \{[^}]*display: flex;[^}]*flex-wrap: wrap;[^}]*overflow: hidden;/);
  assert.match(latest, /\.public-news-context > span \+ span::before \{[^}]*position: absolute;[^}]*inset-inline-start: -/);
  assert.doesNotMatch(publicLiveOpeningStyles, /\.public-news-context \{[^}]*(display: block|overflow: visible)/);
  assert.doesNotMatch(publicLiveOpeningStyles, /\.public-news-context > span \+ span::before \{[^}]*position: static/);
  assert.match(publicLiveOpeningStyles, /\.public-news-context > span \{[^}]*flex: 0 1 max-content;[^}]*max-inline-size: 100%;/);
});

test("os títulos de Últimas na Jornada não são cortados por line-clamp", () => {
  assert.match(
    layout,
    /data-editorial-scope=\"matchday\"\] \.public-news-title \{\s*display: block;\s*-webkit-box-orient: initial;\s*-webkit-line-clamp: unset;\s*overflow: visible;\s*text-overflow: clip;/,
  );
  assert.doesNotMatch(
    layout,
    /data-editorial-scope=\"matchday\"\] \.public-news-title \{\s*-webkit-line-clamp: 4;/,
  );
});

test("os títulos editoriais públicos da Jornada não são truncados", () => {
  assert.match(layout, /public-below-headline-highlights \.public-cover-story strong \{[\s\S]*?-webkit-line-clamp: unset;/);
  assert.match(layout, /public-side-editorial-copy strong \{[\s\S]*?-webkit-line-clamp: unset;/);
  assert.match(layout, /public-complement-body strong \{[\s\S]*?-webkit-line-clamp: unset;/);
  assert.doesNotMatch(layout, /public-below-headline-highlights \.public-cover-story strong \{[^}]*-webkit-line-clamp: 3;/);
  assert.doesNotMatch(layout, /public-side-editorial-copy strong \{\s*-webkit-line-clamp: 6;/);
  assert.doesNotMatch(layout, /public-complement-body strong \{\s*-webkit-line-clamp: 2;/);
});

test("a Faixa da Jornada também mostra os títulos completos", () => {
  const horizontal = readFileSync("components/public/PublicHorizontalNewsStrip.tsx", "utf8");

  assert.match(
    horizontal,
    /public-horizontal-news\[data-editorial-scope=\"matchday\"\] \.public-horizontal-news-title \{[^}]*-webkit-line-clamp: unset;/,
  );
  assert.doesNotMatch(
    horizontal,
    /public-horizontal-news\[data-editorial-scope=\"matchday\"\] \.public-horizontal-news-title \{[^}]*-webkit-line-clamp: 3;/,
  );
});

test("Edição · abertura alinhada nas duas jornadas sem deslocar a barra", () => {
  const styles = readFileSync("components/public/PublicMatchdayEdition.module.css", "utf8");
  const rule = styles.split("}").find(s => s.includes("--edition-opening-inset: 24px;")) ?? "";
  assert.match(rule, /\.edition :global\(\.public-league-match-strip-scroll\).*\[data-live-opening\]/);
  assert.match(rule, /\.historical :global\(\.public-league-match-strip-scroll\)[^{]+\.composition-interpretive-opening/);
  assert.match(rule, /padding-block-start: var\(--edition-opening-inset\)/);
  assert.doesNotMatch(publicLiveOpeningStyles, /--opening-drop|--opening-lead-offset/);
  assert.match(publicLiveOpeningStyles, /row-gap: var\(--edition-opening-inset, 24px\)/);
  assert.match(styles, /\.historical :global\(\.composition-interpretive-editorial-kicker\)::after \{[^}]+width: 36px/);
});
