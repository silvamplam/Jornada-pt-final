import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import { load } from "cheerio";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  resolveActivePublicCompetition,
  resolvePublicCompetitionMastheadLogoPresentation,
  resolvePublicCompetitionLogoPresentation,
  resolvePublicCompetitionLogoUrl
} from "./public-competition-navigation";

Object.assign(globalThis, { React });
const require = createRequire(import.meta.url);
// Keep CSS module names truthy so the masthead renders its leading number in tests too.
require.extensions[".css"] = (module) => {
  module.exports = { __esModule: true, default: new Proxy({}, { get: (_, name) => name }) };
};
const { default: PublicCompetitionNavigation } = require("../components/public/PublicCompetitionNavigation") as typeof import("../components/public/PublicCompetitionNavigation");
const { default: PublicMatchdayHeader } = require("../components/public/PublicMatchdayHeader") as typeof import("../components/public/PublicMatchdayHeader");
const { default: PublicMasthead } = require("../components/public/PublicMasthead") as typeof import("../components/public/PublicMasthead");

const componentUrl = new URL(
  "../components/public/PublicCompetitionNavigation.tsx",
  import.meta.url
);
const stylesUrl = new URL(
  "../components/public/PublicCompetitionNavigation.module.css",
  import.meta.url
);
const menuUrl = new URL("./public-competition-menu.ts", import.meta.url);

const sharedStylesUrl = new URL(
  "../components/public/publicEditorialStyles.ts",
  import.meta.url
);
const matchdayHeaderUrl = new URL("../components/public/PublicMatchdayHeader.tsx", import.meta.url);
const mastheadUrl = new URL("../components/public/PublicMasthead.tsx", import.meta.url);

const integrationUrls = [
  "../app/page.tsx",
  "../app/competicoes/[competitionSlug]/[seasonLabel]/page.tsx",
  "../app/competicoes/[competitionSlug]/[seasonLabel]/jornadas/[matchdayNumber]/page.tsx",
  "../app/competicoes/[competitionSlug]/[seasonLabel]/jornadas/[matchdayNumber]/jogos/page.tsx",
  "../app/noticias/[slug]/page.tsx",
  "../components/public/PublicGamesPage.tsx"
].map((path) => new URL(path, import.meta.url));

const competitionFixtures = [
  {
    label: "Competição Norte",
    slug: "competicao-norte",
    href: "/competicoes/competicao-norte/epoca",
    logoUrl: " /emblemas/norte.svg "
  },
  {
    label: "Competição Sul",
    slug: "competicao-sul",
    href: "/competicoes/competicao-sul/epoca",
    logoUrl: "/emblemas/sul.svg"
  }
];

function cssRule(source: string, selector: string) {
  const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return source.match(new RegExp(`${escapedSelector}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
}

test("mantem uma unica navegacao sem Jogos, Jornadas ou separador", async () => {
  const [componentSource, stylesSource] = await Promise.all([
    readFile(componentUrl, "utf8"),
    readFile(stylesUrl, "utf8")
  ]);

  assert.equal(
    componentSource.match(/<nav\b/g)?.length,
    1,
    "o componente deve continuar a produzir uma única barra de navegação"
  );
  assert.match(componentSource, /aria-label="Competições"/);
  assert.match(componentSource, /<span>Classificação<\/span>/);
  assert.doesNotMatch(componentSource, /\bJogos\b/);
  assert.doesNotMatch(componentSource, /\bJornadas\b/);
  assert.doesNotMatch(componentSource, /gamesHref|activeArea|PublicCompetitionArea/);
  assert.doesNotMatch(componentSource, /separator|contextCluster|contextGroup|areaLink/);
  assert.doesNotMatch(stylesSource, /\.separator|\.contextCluster|\.contextGroup|\.areaLink/);
});

test("um só seletor apresenta as ligas disponíveis, com pesquisa apenas acima de seis opções", () => {
  for (const count of [6, 7]) {
    const competitions = Array.from({ length: count }, (_, index) => ({
      label: `Liga ${index}`, slug: `liga-${index}`, href: `/competicoes/liga-${index}/2026-27`, logoUrl: null
    }));
    const $ = load(renderToStaticMarkup(React.createElement(PublicMasthead, { competitions })));
    const nav = $("header nav");
    assert.equal(nav.length, 1);
    const trigger = nav.find("button[aria-controls]");
    assert.equal(trigger.length, 1);
    assert.equal(trigger.attr("aria-expanded"), "false");
    assert.equal(trigger.text().trim(), "Ligas");
    const panel = nav.find('[role="group"][aria-label="Competições"]');
    assert.equal(panel.length, 1);
    assert.ok(panel.attr("id"));
    assert.equal(trigger.attr("aria-controls"), panel.attr("id"));
    assert.ok(panel.is("[hidden]"));
    assert.equal(panel.find('input[type="search"]').length, count > 6 ? 1 : 0);
    assert.deepEqual(panel.find("a").map((_, a) => $(a).attr("href")).get(), competitions.map(c => c.href));
    assert.deepEqual(panel.find("a").map((_, a) => $(a).text().trim()).get(), competitions.map(c => c.label));
    assert.equal(nav.find("a").length, count);
    assert.equal(nav.find('[aria-current]').length, 0);
  }
});

test("resolve dinamicamente a competicao ativa e troca o respetivo emblema", async () => {
  const [componentSource, menuSource, navigationSource] = await Promise.all([
    readFile(componentUrl, "utf8"),
    readFile(menuUrl, "utf8"),
    readFile(new URL("./public-competition-navigation.ts", import.meta.url), "utf8")
  ]);

  const north = resolveActivePublicCompetition(
    competitionFixtures,
    "competicao-norte"
  );
  const south = resolveActivePublicCompetition(
    competitionFixtures,
    "competicao-sul"
  );

  assert.equal(north?.label, "Competição Norte");
  assert.equal(resolvePublicCompetitionLogoUrl(north), "/emblemas/norte.svg");
  assert.equal(south?.label, "Competição Sul");
  assert.equal(resolvePublicCompetitionLogoUrl(south), "/emblemas/sul.svg");
  assert.notEqual(
    resolvePublicCompetitionLogoUrl(north),
    resolvePublicCompetitionLogoUrl(south)
  );
  assert.equal(
    resolveActivePublicCompetition(competitionFixtures, "inexistente"),
    null
  );

  assert.match(menuSource, /select=id,name,slug,logo_url,is_active/);
  assert.match(menuSource, /logoUrl:\s*competition\.logo_url/);
  assert.match(
    componentSource,
    /resolveActivePublicCompetition\(\s*competitions,\s*activeCompetitionSlug\s*\)/
  );
  assert.match(
    componentSource,
    /resolvePublicCompetitionLogoPresentation\(activeCompetition\)/
  );
  assert.match(componentSource, /src=\{activeCompetitionLogo\.logoUrl\}/);
  assert.match(
    componentSource,
    /data-variant=\{activeCompetitionLogo\.variant\}/
  );
  assert.doesNotMatch(
    componentSource,
    /liga-portugal|la-liga|premier-league|https?:\/\//
  );
  assert.match(
    navigationSource,
    /const OFFICIAL_COMPETITION_NAVIGATION_LOGOS/
  );


  const officialFixtures = [
    {
      ...competitionFixtures[0],
      slug: "liga-portugal",
      logoUrl: "https://database.example/logo.svg"
    },
    {
      ...competitionFixtures[0],
      slug: "la-liga",
      logoUrl: "https://database.example/logo.svg"
    },
    {
      ...competitionFixtures[0],
      slug: "premier-league",
      logoUrl: "https://database.example/logo.svg"
    }
  ];

  assert.deepEqual(
    officialFixtures.map(resolvePublicCompetitionLogoUrl),
    [
      "/brand/competitions/navigation/liga-portugal-betclic-horizontal.png",
      "/brand/competitions/navigation/laliga-horizontal.png",
      "/brand/competitions/navigation/premier-league-lockup.svg"
    ]
  );
  assert.deepEqual(
    officialFixtures.map(resolvePublicCompetitionLogoPresentation),
    [
      {
        logoUrl:
          "/brand/competitions/navigation/liga-portugal-betclic-horizontal.png",
        variant: "liga-portugal-horizontal",
        intrinsicWidth: 200,
        intrinsicHeight: 38
      },
      {
        logoUrl: "/brand/competitions/navigation/laliga-horizontal.png",
        variant: "laliga-horizontal",
        intrinsicWidth: 2881,
        intrinsicHeight: 688
      },
      {
        logoUrl:
          "/brand/competitions/navigation/premier-league-lockup.svg",
        variant: "premier-league-lockup",
        intrinsicWidth: 400,
        intrinsicHeight: 167
      }
    ]
  );

  assert.deepEqual(
    officialFixtures.map((competition) => resolvePublicCompetitionMastheadLogoPresentation(competition)?.logoUrl),
    [
      "/brand/competitions/navigation/liga-portugal-betclic-horizontal.svg",
      "/brand/competitions/navigation/laliga-lockup-negative.svg",
      "/brand/competitions/navigation/premier-league-negative.svg"
    ]
  );
  assert.equal(resolvePublicCompetitionMastheadLogoPresentation(null), null);
  assert.deepEqual(
    resolvePublicCompetitionMastheadLogoPresentation(competitionFixtures[0]),
    resolvePublicCompetitionLogoPresentation(competitionFixtures[0])
  );

  const [ligaPortugalAsset, laligaAsset, premierLeagueAsset] =
    await Promise.all([
      readFile(
        new URL(
          "../public/brand/competitions/navigation/liga-portugal-betclic-horizontal.png",
          import.meta.url
        )
      ),
      readFile(
        new URL(
          "../public/brand/competitions/navigation/laliga-horizontal.png",
          import.meta.url
        )
      ),
      readFile(
        new URL(
          "../public/brand/competitions/navigation/premier-league-lockup.svg",
          import.meta.url
        )
      )
    ]);

  assert.equal(ligaPortugalAsset.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.equal(laligaAsset.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.match(premierLeagueAsset.toString("utf8", 0, 200), /<svg\b/);
});

test("os sete cabeçalhos usam vetores horizontais autónomos, sem miniaturas nem deformação", async () => {
  const styles = await readFile(new URL("../components/public/PublicLeagueNewsHeader.module.css", import.meta.url), "utf8");
  for (const slug of ["liga-portugal", "liga-portugal-2", "premier-league", "la-liga", "serie-a", "bundesliga", "ligue-1"]) {
    const mark = resolvePublicCompetitionMastheadLogoPresentation({ ...competitionFixtures[0], slug })!;
    assert.match(mark.logoUrl, /^\/brand\/competitions\/navigation\/[\w-]+\.svg$/);
    const asset = await readFile(new URL("../public" + mark.logoUrl, import.meta.url), "utf8");
    const svg = load(asset, { xml: true });
    assert.equal(svg("svg").length, 1, slug);
    assert.ok(svg("path").length, slug);
    assert.equal(svg("image, script, foreignObject, text").length, 0, slug);
    assert.doesNotMatch(asset, /(?:href\s*=\s*["'](?!#)|url\(\s*["']?(?:https?:|data:))/i);
    const [, , width, height] = svg("svg").attr("viewBox")!.trim().split(/[\s,]+/).map(Number);
    assert.ok(width / height > 2, slug);
    assert.ok(Math.abs((mark.intrinsicWidth / mark.intrinsicHeight) / (width / height) - 1) < 0.001, slug);
    const style = cssRule(styles, `.competitionIdentity img[data-variant="${mark.variant}"]`);
    const display = Number(style.match(/--mark-width:\s*(\d+)px/)?.[1]);
    assert.ok(display >= 86 && display * height / width <= 40, slug);
  }
});

test("faz fallback para texto e esconde apenas imagens vazias ou com erro", async () => {
  const componentSource = await readFile(componentUrl, "utf8");
  const withoutLogo = {
    ...competitionFixtures[0],
    logoUrl: null
  };
  const blankLogo = {
    ...competitionFixtures[0],
    logoUrl: "   "
  };

  assert.equal(resolvePublicCompetitionLogoUrl(withoutLogo), null);
  assert.equal(resolvePublicCompetitionLogoUrl(blankLogo), null);
  assert.equal(resolvePublicCompetitionLogoUrl(null), null);
  assert.equal(resolvePublicCompetitionLogoPresentation(withoutLogo), null);
  assert.deepEqual(resolvePublicCompetitionLogoPresentation(competitionFixtures[0]), {
    logoUrl: "/emblemas/norte.svg",
    variant: "fallback",
    intrinsicWidth: 115,
    intrinsicHeight: 36
  });
  assert.match(
    componentSource,
    /\{showCompetitionEmblem && activeCompetitionLogo \? \(\s*<img[\s\S]*?\) : null\}/
  );
  assert.match(componentSource, /onError=\{\(event\) => \{/);
  assert.match(componentSource, /event\.currentTarget\.hidden = true/);
  assert.doesNotMatch(componentSource, /onLoad|naturalWidth|naturalHeight/);
  assert.doesNotMatch(componentSource, /MIN_EMBLEM_SOURCE_LONG_EDGE/);
});

test("mantém o emblema disponível e a classificação na mesma ligação acessível", () => {
  for (const logoUrl of [competitionFixtures[0].logoUrl, null, "   "]) {
    const competition = { ...competitionFixtures[0], logoUrl };
    const $ = load(renderToStaticMarkup(React.createElement(PublicCompetitionNavigation, {
      competitions: [competition],
      activeCompetitionSlug: competition.slug,
      classificationHref: "#classificacao"
    })));
    const link = $('nav a[href="#classificacao"]');
    assert.equal(link.length, 1);
    assert.equal(link.attr("aria-label"), `Classificação da ${competition.label}`);
    assert.equal(link.text(), "Classificação");
    if (logoUrl?.trim()) {
      assert.equal(link.find('img[alt=""][aria-hidden="true"]').attr("src"), logoUrl.trim());
    } else {
      assert.equal($("nav img").length, 0, "sem emblema, a ligação contém apenas texto");
    }
  }
});

test("os cabeçalhos usam marcas locais com contraste e cores próprias", async () => {
  const css = await readFile(new URL("../components/public/PublicLeagueNewsHeader.module.css", import.meta.url), "utf8");
  const backgrounds = new Set<string>();
  for (const slug of ["liga-portugal-2", "serie-a", "bundesliga", "ligue-1"]) {
    const competition = { slug, label: slug, href: "/", logoUrl: "/fallback.png" };
    const masthead = resolvePublicCompetitionMastheadLogoPresentation(competition)!;
    const positive = resolvePublicCompetitionLogoPresentation(competition)!;
    for (const mark of [positive, masthead]) {
      assert.match(mark.logoUrl, /^\/brand\/competitions\/navigation\//);
      assert.ok((await readFile(new URL("../public" + mark.logoUrl, import.meta.url))).length);
      assert.notEqual(mark.variant, "fallback");
    }
    if (slug === "ligue-1") assert.notEqual(positive.logoUrl, masthead.logoUrl);
    const theme = cssRule(css, `.topStack[data-competition="${slug}"]:global(.public-top-stack)`);
    const color = theme.match(/--league-header-background:\s*(#[\da-f]{6});/i)?.[1];
    assert.ok(color && color !== "#052243");
    backgrounds.add(color);
    assert.match(theme, /--league-header-season:/);
    assert.match(theme, /--league-header-active:/);
  }
  assert.equal(backgrounds.size, 4);
});

test("cada liga mostra um só emblema, a data e a classificação da jornada selecionada", () => {
  for (const [slug, country] of [
    ["liga-portugal", "Portugal"], ["la-liga", "Espanha"], ["premier-league", "Inglaterra"],
    ["liga-portugal-2", "Portugal"], ["serie-a", "Itália"], ["bundesliga", "Alemanha"], ["ligue-1", "França"]
  ]) {
    const href = `/competicoes/${slug}/2026-27/jornadas/14`;
    const current = { label: "Liga de teste", slug, href, logoUrl: null };
    const context = {
      competition: { name: current.label, slug, logo_url: null },
      season: { label: "2026/27" },
      seasons: [{ id: "s1", label: "2026/27" }],
      matchday: { id: "j14", number: 14, starts_on: "2026-12-11", ends_on: "2026-12-14" },
      matchdays: [{ id: "j14", number: 14 }],
      activeParticipantCount: 18,
      matchesForMatchday: []
    };
    const $ = load(renderToStaticMarkup(React.createElement(PublicMatchdayHeader, {
      context,
      competitions: competitionFixtures,
      classificationHref: `${href}#classificacao`
    })));

    const local = load(renderToStaticMarkup(React.createElement(PublicMatchdayHeader, {
      context, competitions: competitionFixtures,
      sectionLinks: [{ id: "zona-na-margem", label: "Na margem" }],
    })));
    const shortcuts = local('nav[aria-label="Secções da jornada"]');
    assert.equal(shortcuts.length, 1);
    const anchors = shortcuts.find('a[href^="#"]');
    assert.deepEqual(anchors.map((_, a) => local(a).text()).get(), ["Capa", "Na margem"]);
    assert.equal(anchors.last().attr("href"), "#zona-na-margem");
    const signature = shortcuts.find('a[aria-label="Jornada.pt"][href="/"]');
    assert.equal(signature.length, 1);
    assert.equal(signature.find("svg").length, 1, "a marca compacta não repete o número da jornada");
    assert.equal(signature.find("svg").attr("viewBox"), local("header a[href='/'] svg").attr("viewBox"));
    assert.equal(local('.public-top-stack canvas').length, 0);
    const archive = load(renderToStaticMarkup(React.createElement(PublicMatchdayHeader, {
      context, competitions: competitionFixtures,
    })));
    assert.equal(archive('nav[aria-label="Secções da jornada"]').length, 0);
    assert.equal(shortcuts.find("button, [role=menu]").length, 0);
    assert.equal($('nav[aria-label="Secções da jornada"]').length, 0, "a notícia não tem secções da capa");

    const stack = $(".public-top-stack");
    assert.equal(stack.attr("data-competition"), slug);
    const top = stack.find("header.public-site-topbar");
    const brand = top.find('a[aria-label="Jornada.pt — Jornada 14"][href="/"]');
    assert.equal(brand.length, 1);
    assert.equal(brand.find("svg").length, 1, "o número já não aparece debaixo da marca");
    assert.equal(brand.find("svg circle").length, 1);
    assert.equal(top.children('[aria-hidden="true"]').find("svg path").length, 2, "os dois algarismos ficam separados da marca");
    assert.equal(top.find("img").length, 1);
    const emblem = top.find('a[aria-label="Liga de teste"]');
    assert.equal(emblem.attr("href"), href);
    assert.match(top.text(), /11 a 14 de dezembro de 2026/);
    assert.equal(top.find("canvas").length, 0, "a faixa da liga não desenha luz");
    for (const target of ["brand", "number", "date"]) {
      assert.equal(top.find('[data-edition-part="' + target + '"]').length, 1);
    }
    assert.equal(emblem.find("img").attr("src"), resolvePublicCompetitionMastheadLogoPresentation(current)?.logoUrl);

    const nav = top.find('nav[aria-label="Navegação pública"]');
    assert.equal(nav.length, 1);
    assert.equal(nav.find('[role="note"]').length, 0);
    assert.equal(nav.find("img").get(0), emblem.find("img").get(0));
    assert.equal(nav.find("button[aria-controls]").text().trim(), current.label);
    const selected = nav.find('a[aria-current="page"]');
    assert.equal(selected.length, 1);
    assert.equal(selected.attr("href"), href);
    assert.ok(selected.text().includes(country));
    assert.equal(selected.find("svg").length, 1);
    const classification = nav.find('a[aria-label="Classificação da Liga de teste"]');
    assert.equal(classification.attr("href"), `${href}#classificacao`);
    assert.equal(classification.text(), "Classificação");
    assert.equal(classification.closest("[hidden]").length, 0);
    assert.equal(stack.find('.public-matchday-nav-compact a[aria-current="page"]').text(), "J14");
  }
});

test("a data da bancada mantém os dois extremos e suporta dias únicos e datas em aberto", () => {
  for (const [label, expected] of [
    ["9 de agosto de 2026", "9 de agosto de 2026"],
    ["28 de fevereiro–2 de março de 2027", "28 fev. a 2 mar. 2027"],
    ["30 de dezembro de 2026 – 2 de janeiro de 2027", "30 dez. a 2 jan. 2026–2027"],
    ["Data por definir", "Data por definir"],
  ]) {
    const $ = load(renderToStaticMarkup(React.createElement(PublicMasthead, {
      competitions: [], dateLabel: label, matchdayNumber: 1
    })));
    const date = $('header [data-edition-part="date"]');
    const abbreviated = date.find('[aria-hidden="true"]');
    if (abbreviated.length) {
      assert.equal(date.find(".joiner").text(), label);
      assert.equal(abbreviated.map((_, line) => $(line).text()).get().join(" "), expected);
    } else {
      assert.equal(date.text(), expected);
    }
  }
});

test("sem jornada, o cabeçalho não inventa um número nem uma classificação", () => {
  const competition = { ...competitionFixtures[0], logoUrl: null };
  const $ = load(renderToStaticMarkup(React.createElement(PublicMasthead, {
    competitions: [competition],
    activeCompetitionSlug: competition.slug
  })));
  assert.equal($('header a[href="/"][aria-label="Jornada.pt"]').length, 1);
  assert.equal($('header a[aria-label="Competição Norte"]').text(), competition.label);
  assert.equal($("header > [aria-hidden=true] svg").length, 0);
  assert.equal($('header img, header [role="note"], header a[aria-label^="Classificação"], .public-season-nav-bar').length, 0);
});

test("sem opções disponíveis, o topo conserva a marca e não oferece escolhas fictícias", () => {
  const $ = load(renderToStaticMarkup(React.createElement(PublicMasthead, {
    competitions: [], activeCompetitionSlug: "inexistente", classificationHref: "#classificacao"
  })));
  assert.equal($('header a[href="/"][aria-label="Jornada.pt"]').length, 1);
  assert.equal($("header nav button, header nav a, header nav input").length, 0);
});

test("distingue a liga ativa e a classificação sem traço vermelho no seletor", async () => {
  const [componentSource, stylesSource] = await Promise.all([
    readFile(componentUrl, "utf8"),
    readFile(stylesUrl, "utf8")
  ]);

  assert.match(
    componentSource,
    /aria-current=\{classificationHashIsActive \? "page" : undefined\}/
  );
  assert.match(cssRule(stylesSource, '.competitionLink[aria-current="page"]'), /color:\s*#033d77/);
  assert.match(cssRule(stylesSource, '.classificationLink[aria-current="page"] span'), /text-decoration:\s*underline/);
  assert.doesNotMatch(stylesSource, /#c40012|#b51220|\.trigger::?after/);
  assert.doesNotMatch(cssRule(stylesSource, ".trigger"), /border-bottom|text-decoration:\s*underline/);
  const label = cssRule(stylesSource, ".triggerLabel");
  assert.match(label, /padding:\s*0?\.3em\s+2px/, "há espaço para as descendentes em Liga Portugal");
  assert.match(label, /text-overflow:\s*ellipsis/);
});

test("ativa Classificacao apenas quando o hash pertence a pagina atual", async () => {
  const componentSource = await readFile(componentUrl, "utf8");

  assert.match(componentSource, /target\.pathname === window\.location\.pathname/);
  assert.match(componentSource, /target\.search === window\.location\.search/);
  assert.match(componentSource, /target\.hash === "#classificacao"/);
  assert.match(componentSource, /window\.location\.hash === target\.hash/);
  assert.match(componentSource, /addEventListener\("hashchange"/);
});

test("mantem navegacao horizontal e as proporcoes atuais dos emblemas", async () => {
  const [stylesSource, sharedStylesSource] = await Promise.all([
    readFile(stylesUrl, "utf8"),
    readFile(sharedStylesUrl, "utf8")
  ]);

  const navigationRule = cssRule(stylesSource, ".navigation");
  const classificationRule = cssRule(stylesSource, ".classificationLink");
  const emblemRule = cssRule(stylesSource, ".competitionEmblem");
  const ligaPortugalEmblemRule = cssRule(
    stylesSource,
    '.competitionEmblem[data-variant="liga-portugal-horizontal"]'
  );
  const laligaEmblemRule = cssRule(
    stylesSource,
    '.competitionEmblem[data-variant="laliga-horizontal"]'
  );
  const premierLeagueEmblemRule = cssRule(
    stylesSource,
    '.competitionEmblem[data-variant="premier-league-lockup"]'
  );

  assert.match(navigationRule, /display:\s*flex/);
  assert.doesNotMatch(navigationRule, /overflow(?:-[xy])?:\s*(?:auto|hidden|clip)|flex-wrap:\s*wrap/);
  assert.match(cssRule(stylesSource, ".triggerLabel"), /white-space:\s*nowrap/);
  assert.match(classificationRule, /white-space:\s*nowrap/);
  assert.match(cssRule(stylesSource, ".competitionGroup"), /position:\s*absolute/);
  assert.match(cssRule(stylesSource, ".options"), /overflow:\s*auto/);

  assert.match(emblemRule, /width:\s*auto/);
  assert.match(emblemRule, /height:\s*30px/);
  assert.match(emblemRule, /max-width:\s*100px/);
  assert.match(emblemRule, /flex-shrink:\s*0/);
  assert.match(emblemRule, /object-fit:\s*contain/);

  assert.match(ligaPortugalEmblemRule, /width:\s*88px/);
  assert.match(ligaPortugalEmblemRule, /height:\s*30px/);
  assert.match(ligaPortugalEmblemRule, /max-width:\s*88px/);
  assert.match(ligaPortugalEmblemRule, /padding:\s*5px 4px/);
  assert.match(ligaPortugalEmblemRule, /background:\s*#00235a/);

  assert.match(laligaEmblemRule, /width:\s*84px/);
  assert.match(laligaEmblemRule, /height:\s*auto/);
  assert.match(laligaEmblemRule, /max-width:\s*84px/);

  assert.match(premierLeagueEmblemRule, /height:\s*30px/);
  assert.match(premierLeagueEmblemRule, /max-width:\s*100px/);

  assert.match(
    stylesSource,
    /@media \(max-width: 704px\)[\s\S]*?\.competitionEmblem,[\s\S]*?premier-league-lockup[\s\S]*?height:\s*25px[\s\S]*?max-width:\s*84px[\s\S]*?liga-portugal-horizontal[\s\S]*?width:\s*76px[\s\S]*?height:\s*26px[\s\S]*?laliga-horizontal[\s\S]*?width:\s*72px/
  );

  assert.match(
    sharedStylesSource,
    /\.public-site-topbar\s*\{[\s\S]*?gap:\s*20px/
  );
  assert.match(
    sharedStylesSource,
    /\.public-site-menu,[\s\S]*?\.public-site-actions\s*\{[\s\S]*?gap:\s*16px/
  );
  assert.match(
    sharedStylesSource,
    /@media \(max-width: 1180px\)[\s\S]*?\.public-site-topbar\s*\{[\s\S]*?gap:\s*14px[\s\S]*?\.public-site-actions\s*\{[\s\S]*?gap:\s*10px/
  );
});

test("a Home remove o ticker e conserva a transicao minima antes do carrossel", async () => {
  const [homeSource, componentSource, sharedStylesSource, masthead] = await Promise.all([
    readFile(integrationUrls[0], "utf8"),
    readFile(componentUrl, "utf8"),
    readFile(sharedStylesUrl, "utf8"),
    readFile(mastheadUrl, "utf8")
  ]);

  assert.match(homeSource, /<PublicMasthead\s+competitions=\{competitionLinks\}\s+actions=\{/);
  assert.match(homeSource, /<Link href="\/admin\/login">Entrar<\/Link>/);
  assert.match(masthead, /showMessageTicker=\{false\}/);
  assert.match(masthead, /className="public-site-actions"[^>]*>\{actions\}/);
  assert.match(componentSource, /showMessageTicker = true/);
  assert.match(componentSource, /\{showMessageTicker \? \(/);
  assert.match(componentSource, /className=\{styles\.messageTicker\}/);

  const headerIndex = homeSource.indexOf("<PublicMasthead");
  const headerEndIndex = homeSource.indexOf("</PublicMasthead>");
  const transitionBarIndex = homeSource.indexOf(
    '<div aria-hidden="true" className="public-home-games-transition-bar" />'
  );
  const matchStripIndex = homeSource.indexOf("<PublicMatchStrip", transitionBarIndex);
  const editorialIndex = homeSource.indexOf("<PublicEditorialLayout");

  assert.ok(headerIndex >= 0);
  assert.ok(headerIndex < transitionBarIndex);
  assert.ok(transitionBarIndex < headerEndIndex);
  assert.ok(headerEndIndex < matchStripIndex);
  assert.ok(matchStripIndex < editorialIndex);

  const transitionBarRule = cssRule(
    sharedStylesSource,
    ".public-home-games-transition-bar"
  );

  assert.match(transitionBarRule, /height:\s*2px/);
  assert.match(transitionBarRule, /max-width:\s*1232px/);
  assert.match(transitionBarRule, /margin:\s*-1px auto 0/);
  assert.match(transitionBarRule, /background:\s*#25292d/);
  assert.doesNotMatch(
    sharedStylesSource,
    /\.public-home-games-transition-bar::(?:before|after)/
  );
});

test("noticias contextuais reutilizam o mesmo contrato central de navegacao", async () => {
  const [header, newsSource, sharedStylesSource] = await Promise.all([
    readFile(matchdayHeaderUrl, "utf8"),
    readFile(integrationUrls[4], "utf8"),
    readFile(sharedStylesUrl, "utf8")
  ]);

  for (const source of [header, newsSource]) {
    assert.match(
      source,
      /import \{ publicTopNavigationStyles \} from "@\/components\/public\/publicEditorialStyles"/
    );
    assert.match(source, /<style>\{publicTopNavigationStyles\}<\/style>/);
    assert.doesNotMatch(source, /PublicMatchdayNavigation/);
  }
  assert.match(header, /style=\{\{ "--public-season-accent": competitionBarColor \} as CSSProperties\}/);
  assert.match(header, /<nav className="public-matchday-nav-compact"/);
  assert.doesNotMatch(newsSource, /public-matchday-nav-compact|buildPublicMatchdayLegNavigation/);

  assert.match(
    sharedStylesSource,
    /\.public-season-nav-bar\s*\{[\s\S]*?background:\s*#ffffff;[\s\S]*?color:\s*#202428;/
  );
  assert.match(
    sharedStylesSource,
    /\.public-matchday-leg-nav a\[aria-current="true"\],[\s\S]*?\.public-matchday-nav-compact a\[aria-current="page"\]\s*\{[\s\S]*?border-bottom-color:\s*var\(--public-season-accent, #b51220\)/
  );

  assert.match(
    newsSource,
    /articleContext \? \(\s*<PublicMatchdayHeader\s+context=\{articleContext\}\s+competitions=\{publicCompetitionMenuBase\}\s+classificationHref=\{classificationHref\}/
  );
  assert.match(newsSource, /<PublicMasthead competitions=\{publicCompetitionMenuBase\} \/>/);
  assert.match(
    newsSource,
    /articleMatches\.length > 0 \? \([\s\S]*?aria-label="Jogos da jornada associados a esta notícia"[\s\S]*?<PublicMatchStrip[\s\S]*?carouselLayout="fluid-peek"[\s\S]*?variant="clean"/
  );
  assert.doesNotMatch(
    newsSource,
    /<PublicMatchStrip[\s\S]*?competitionSlug=\{articleContext\?\.competition\.slug\}/
  );
});

test("integracoes preservam a competicao ativa no link de Classificacao", async () => {
  const sources = await Promise.all(integrationUrls.map(url => readFile(url, "utf8")));
  const [, season, matchday, games, news, gamesIndex] = sources;
  const [header, masthead, model] = await Promise.all([
    readFile(matchdayHeaderUrl, "utf8"),
    readFile(mastheadUrl, "utf8"),
    readFile(new URL("./public-matchday-header.ts", import.meta.url), "utf8")
  ]);

  for (const source of [...sources, header]) {
    assert.match(source, /<Public(?:Masthead|MatchdayHeader)\b/);
    assert.doesNotMatch(source, /<PublicCompetitionNavigation|<nav className="public-site-menu"/);
    assert.doesNotMatch(source, /gamesHref=|activeArea=/);
  }
  assert.equal(masthead.match(/<PublicCompetitionNavigation\b/g)?.length, 1);
  assert.match(masthead, /public-top-stack \$\{headerStyles\.topStack\}/);
  assert.match(masthead, /showCompetitionEmblem=\{false\}/);
  assert.match(masthead, /<PublicWordmark\b/);
  assert.match(season, /activeCompetitionSlug=\{competitionSlug\}/);
  assert.match(matchday, /import styles from "\.\/page\.module\.css"/);
  assert.match(matchday, /<PublicMatchdayHeader context=\{context\} competitions=\{publicCompetitionMenuBase\}/);
  assert.match(header, /classificationHref = "#classificacao"/);
  assert.match(games, /<PublicMasthead\s+competitions=\{publicCompetitionMenu\}/);
  assert.match(header, /<PublicMasthead\s+competitions=\{edition \? publicCompetitionMenu\.map\(.*toRound\(item\.href\).* : publicCompetitionMenu\}/);
  for (const source of [header, games]) {
    assert.match(source, /activeCompetitionSlug=\{context\.competition\.slug\}/);
    assert.match(source, /classificationHref=\{classificationHref\}/);
    assert.match(source, /matchdayNumber=\{context\.matchday\.number\}/);
  }
  assert.ok(games.includes('const classificationHref = `${currentMatchdayHref}#classificacao`'));
  assert.ok(news.includes('/competicoes/${articleContext.competition.slug}/${seasonLabelToUrlSegment(articleContext.season.label)}/jornadas/${articleContext.matchday.number}#classificacao'));
  assert.match(gamesIndex, /activeCompetitionSlug && seasonLabel && matchdayNumber/);
  assert.match(gamesIndex, /activeCompetitionSlug=\{navigationCompetitionSlug\}/);
  assert.match(gamesIndex, /classificationHref=\{classificacaoHref\}/);

  for (const source of [season, model, games]) {
    assert.match(source, /logoUrl:\s*[\s\S]*?\.logo_url/);
  }
});
