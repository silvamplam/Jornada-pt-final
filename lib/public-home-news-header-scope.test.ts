import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import test from "node:test";

const leagueNewsStylesPath = "components/public/PublicLeagueNewsHeader.module.css";
const leagueNewsStylesSpecifier = "PublicLeagueNewsHeader.module.css";

const styles = readFileSync(leagueNewsStylesPath, "utf8");

function desktopRule(selector: string) {
  const desktop = styles.split("@media")[0].replace(/\/\*[\s\S]*?\*\//g, "");
  const declarations = desktop.split("}").flatMap((rule) => {
    const [selectors, body] = rule.split("{");
    return selectors.split(",").some(value => value.trim() === selector) ? [body] : [];
  });
  assert.ok(declarations.length, selector);
  return declarations.join("\n");
}

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(entryPath);
    return entry.isFile() && /\.tsx?$/.test(entry.name) ? [entryPath] : [];
  });
}

function normalizedPath(path: string) {
  return relative(process.cwd(), path).replaceAll("\\", "/");
}

function consumersOf(specifier: string) {
  return [...sourceFiles("app"), ...sourceFiles("components")]
    .filter((path) => readFileSync(path, "utf8").includes(specifier))
    .map(normalizedPath)
    .sort();
}

function assertScopedConsumer(path: string, moduleName: string) {
  const source = readFileSync(path, "utf8");
  const escapedModuleName = moduleName.replaceAll(".", "\\.");
  const binding = source.match(
    new RegExp(`import\\s+([A-Za-z_$][\\w$]*)\\s+from\\s+"@/components/public/${escapedModuleName}"`)
  )?.[1];

  assert.ok(binding, `${path} importa a variante por default`);
  const markerIndex = source.indexOf("public-top-stack");
  const openingStart = source.lastIndexOf("<div", markerIndex);
  const openingEnd = source.indexOf(">", markerIndex);
  const openingTag = source.slice(openingStart, openingEnd + 1);

  assert.ok(markerIndex >= 0, `${path} mantém o contentor público existente`);
  assert.ok(openingStart >= 0 && openingEnd > markerIndex, `${path} tem um opening tag válido`);
  assert.ok(openingTag.includes(`${binding}.topStack`), `${path} aplica o scoping no contentor azul`);
}

test("a marca e os estilos do topo chegam a todas as páginas públicas sem duplicações", () => {
  assert.deepEqual(consumersOf(leagueNewsStylesSpecifier), ["components/public/PublicMasthead.tsx"]);
  assertScopedConsumer("components/public/PublicMasthead.tsx", leagueNewsStylesSpecifier);
  assert.deepEqual(consumersOf("<PublicMasthead").sort(), [
    "app/competicoes/[competitionSlug]/[seasonLabel]/jornadas/[matchdayNumber]/jogos/page.tsx",
    "app/competicoes/[competitionSlug]/[seasonLabel]/page.tsx",
    "app/conteudos/[slug]/page.tsx",
    "app/noticias/[slug]/page.tsx",
    "app/page.tsx",
    "components/SiteHeader.tsx",
    "components/public/PublicGamesPage.tsx",
    "components/public/PublicMatchdayHeader.tsx"
  ].sort());
  assert.deepEqual(consumersOf("<PublicWordmark"), [
    "app/admin/editorial/redacao-automatica/mesa/agenda/Agenda.tsx",
    "components/public/PublicContinuity.tsx",
    "components/public/PublicMasthead.tsx"
  ]);
  for (const path of ["app/competicao/[slug]/page.tsx", "app/competicao/[slug]/jornada/[matchday]/page.tsx"]) {
    assert.match(readFileSync(path, "utf8"), /<SiteHeader context=\{context\}/);
  }
  const homePage = readFileSync("app/page.tsx", "utf8");
  const header = homePage.slice(homePage.indexOf("<PublicMasthead"), homePage.indexOf("</PublicMasthead>"));
  assert.match(header, /public-home-games-transition-bar/);
  assert.doesNotMatch(header, /matchdayNumber|activeCompetitionSlug|a Jornada/);
});

test("a variante Liga + Notícias não atravessa a fronteira da barra branca", () => {
  const protectedHooks = [
    ".public-home-games-transition-bar",
    ".public-home-match-strip-static",
    ".public-league-match-strip-scroll",
    ".matchStrip",
    "[data-public-match-carousel",
    "--public-match-strip-",
    "PublicMatchStrip.module.css"
  ];

  for (const protectedHook of protectedHooks) {
    assert.equal(styles.includes(protectedHook), false, `${protectedHook} fica fora da variante azul`);
  }

  assert.match(styles, /\.topStack:global\(\.public-top-stack\)\s*\{/);
  assert.equal(
    styles.split(/\r?\n/).some((line) => /^\s*:global\(/.test(line)),
    false,
    "nenhum seletor global escapa a uma classe local"
  );
  assert.doesNotMatch(styles, /border-image:|box-shadow|backdrop-filter|50vw/);
  assert.doesNotMatch(styles, /--stadium|--league-sky|estadio\.svg|\.tribune|gradient\(/);
  assert.doesNotMatch(readFileSync("components/public/PublicMasthead.tsx", "utf8"), /headerStyles\.tribune/);
  const stack = desktopRule(".topStack:global(.public-top-stack)");
  assert.match(stack, /background:\s*transparent/);
  assert.match(stack, /border:\s*0;/);
  assert.match(stack, /--league-masthead-height:\s*124px/);
  assert.match(styles, /@media \(max-width: 1144px\)[^{]*\{[^{]*\{[^}]*--league-masthead-height:\s*113\.6px/);
  assert.match(styles, /@media \(max-width: 888px\)[^{]*\{[^{]*\{[^}]*--league-masthead-height:\s*107\.2px/);
  assert.match(stack, /--season-height:\s*46\.4px/);
  assert.match(stack, /--league-header-background:\s*#052243/);
  const premier = desktopRule('.topStack[data-competition="premier-league"]:global(.public-top-stack)');
  const liga = desktopRule('.topStack[data-competition="la-liga"]:global(.public-top-stack)');
  assert.match(premier, /--league-header-background:\s*#37003c/);
  assert.match(premier, /--league-header-season:\s*#29002d/);
  assert.match(premier, /--wordmark-suffix:\s*#bd96c4/);
  assert.match(liga, /--league-header-background:\s*#d63f39/);
  assert.match(liga, /--league-header-season:\s*#b23130/);
  assert.match(liga, /--wordmark-suffix:\s*#531818/);
  assert.match(stack, /--league-header-season:\s*#021730/);
  const masthead = desktopRule(".topStack :global(.public-site-topbar)");
  const season = desktopRule(".topStack :global(.public-season-nav-bar)");
  for (const band of [masthead, season]) {
    assert.match(band, /max-width:\s*1232px/);
    assert.match(band, /margin:\s*0 auto/);
  }
  assert.match(masthead, /background:\s*var\(--league-header-background\)/);
  assert.doesNotMatch(masthead, /background-image:/);
  assert.match(masthead, /z-index:\s*[1-9]/, "a lista de ligas fica acima da barra de jornadas");
  assert.doesNotMatch(masthead, /overflow:\s*(hidden|clip)/);
  assert.doesNotMatch(season, /gradient|--stadium|--league-sky/);
  assert.match(season, /background:\s*var\(--league-header-season\)/);
  assert.doesNotMatch(styles, /(?:^|[^\d])(?:1540|155|61)px/);
  assert.doesNotMatch(styles, /--league-header-accent|#c1172f|#ff5756/);

  const newsPage = readFileSync("app/noticias/[slug]/page.tsx", "utf8");
  assert.doesNotMatch(newsPage, /public-site-search|>Entrar</);

  const matchdayPage = readFileSync(
    "app/competicoes/[competitionSlug]/[seasonLabel]/jornadas/[matchdayNumber]/page.tsx",
    "utf8"
  );
  assert.match(matchdayPage, /public-league-match-strip-scroll \$\{styles\.matchStrip\}/);
});

test("só a jornada ativa recebe fundo de destaque na faixa da época de cada liga", () => {
  function rule(selector: string, pseudo = "") {
    return desktopRule(`.topStack :global(${selector})${pseudo}`);
  }

  const season = rule(".public-season-select");
  assert.match(season, /border:\s*0;/);
  assert.match(season, /background:\s*transparent;/);
  assert.match(rule(".public-season-select-wrap", "::after"), /pointer-events:\s*none;/);
  const divider = rule(".public-matchday-leg-nav", "::before");
  assert.match(divider, /background:\s*#ffffff35;/);
  assert.match(divider, /width:\s*1px;/);
  for (const selector of [".public-matchday-leg-nav a", ".public-matchday-nav-compact a"]) {
    const links = rule(selector);
    assert.match(links, /border:\s*0;/);
    assert.doesNotMatch(links, /background:/);
    assert.match(links, /color:\s*var\(--league-header-muted\);/);
  }
  const current = rule('.public-matchday-leg-nav a[aria-current="true"]');
  assert.match(current, /font-weight:\s*700;/);
  assert.match(current, /text-decoration:\s*underline 1\.6px;/);
  assert.doesNotMatch(current, /background:/);
  assert.match(rule(".public-season-nav-bar a:focus-visible"), /outline:\s*2px solid #fff;/);
  assert.match(rule('.public-matchday-nav-compact a[aria-current="page"]'), /background:\s*var\(--league-header-active\);/);
});

test("a luz parte da jornada selecionada e não interceta a navegação", () => {
  const projection = readFileSync("components/public/PublicHeaderProjection.tsx", "utf8");
  assert.match(projection, /brand: 0\.51, number: 0\.41, date: 0\.42/);
  assert.doesNotMatch(projection, /shadowBlur|blur\(|getImageData\(/);
  assert.match(projection, /prefers-reduced-motion: no-preference/);
  assert.match(styles, /@media \(prefers-reduced-motion: no-preference\)[^@]+animation: projectionPass 5s ease-in-out infinite alternate/);
  assert.ok(projection.includes('a[aria-current="page"]'));
  assert.match(desktopRule(".projection"), /pointer-events:\s*none/);
});

test("a marca fica centrada, o número à direita e o ponto herda a cor de pt em todos os cabeçalhos", () => {
  const wordmark = readFileSync("components/public/PublicWordmark.module.css", "utf8");
  const svg = readFileSync("components/public/PublicWordmark.tsx", "utf8");
  assert.match(wordmark, /\.suffix\s*\{\s*color:\s*var\(--wordmark-suffix, #7897b8\)/);
  assert.match(svg, /<g className=\{styles\.suffix\}>\s*<circle [^>]*fill="currentColor"[^>]*\/>\s*<g [^>]*stroke="currentColor"/);
  assert.doesNotMatch(styles + wordmark, /--league-header-indicator|\bcircle\s*\{/);
  assert.match(desktopRule(".number"), /grid-column:\s*2;/);
  assert.match(desktopRule(".context"), /grid-area:\s*1 \/ 3;/);
  assert.match(desktopRule('.number:has(~ .context [data-projection="date"])::after'), /width:\s*1px;/);
  assert.doesNotMatch(desktopRule(".number"), /border/);
  const brand = desktopRule(".topStack .matchdayBrand");
  assert.match(brand, /top:\s*50%/);
  assert.match(brand, /left:\s*50%/);
  assert.match(brand, /transform:\s*translate\(-50%, -53%\)/);
  assert.doesNotMatch(styles, /--brand-shift/);
  const mobile = styles.slice(styles.indexOf("@media (max-width: 799px)"));
  assert.match(mobile, /\.topStack \.matchdayBrand\s*\{[^}]*justify-self:\s*center;[^}]*transform:\s*translateY\(-5%\)/);
  assert.match(brand, /width:\s*calc\(100% \* 45 \/ 154\)/);
  const defaults = desktopRule(".topStack:global(.public-top-stack)");
  assert.match(defaults, /--wordmark-suffix:\s*#97b7d6/);
  assert.doesNotMatch(styles, /stroke-width/);
});

test("notícias, conteúdos e editoriais partilham o antetítulo azul sobre o fundo da página", () => {
  const edition = readFileSync("components/public/PublicMatchdayEdition.module.css", "utf8");
  assert.match(edition, /\.edition,\s*\.articleKicker\s*\{\s*--edition-ink:\s*#123457;/);
  assert.match(edition, /\.articleKicker\s*\{[^}]*color:\s*var\(--edition-ink\);[^}]*background:\s*transparent;/);
  for (const path of [
    "app/noticias/[slug]/page.tsx",
    "app/conteudos/[slug]/page.tsx",
    "app/competicoes/[competitionSlug]/[seasonLabel]/jornadas/[matchdayNumber]/editorial/page.tsx",
  ]) {
    const page = readFileSync(path, "utf8");
    assert.match(page, /className=\{[^>]*editionStyles\.articleKicker/, path);
    assert.doesNotMatch(page, /#ffe04f/i, path);
  }
});
