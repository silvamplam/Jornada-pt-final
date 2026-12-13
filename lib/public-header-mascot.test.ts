import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const componentUrl = new URL(
  "../components/public/PublicMatchdayNavigation.tsx",
  import.meta.url
);
const stylesUrl = new URL(
  "../components/public/PublicMatchdayNavigation.module.css",
  import.meta.url
);

const sharedStylesUrl = new URL(
  "../components/public/publicEditorialStyles.ts",
  import.meta.url
);

const integrationUrls = [
  "../app/competicoes/[competitionSlug]/[seasonLabel]/jornadas/[matchdayNumber]/page.tsx",
  "../app/competicoes/[competitionSlug]/[seasonLabel]/jornadas/[matchdayNumber]/jogos/page.tsx",
  "../app/noticias/[slug]/page.tsx",
  "../components/public/PublicGamesPage.tsx"
].map((path) => new URL(path, import.meta.url));

test("mantem o boneco com gravata e resposta imediata", async () => {
  const [componentSource, stylesSource] = await Promise.all([
    readFile(componentUrl, "utf8"),
    readFile(stylesUrl, "utf8")
  ]);

  assert.match(componentSource, /className=\{styles\.runner\}/);
  assert.match(componentSource, /className=\{styles\.tieKnot\}/);
  assert.match(componentSource, /className=\{styles\.tie\}/);
  assert.match(componentSource, /handleMatchdayClick/);
  assert.match(componentSource, /setPendingId\(item\.id\)/);
  assert.match(componentSource, /window\.location\.assign\(item\.href\)/);
  assert.doesNotMatch(componentSource, /className=\{styles\.letter\}/);
  assert.match(stylesSource, /\.tie,/);
  assert.match(stylesSource, /@keyframes journey-tie/);
  assert.match(stylesSource, /a\[data-active="true"\][\s\S]*?color:\s*#ffffff/);
});

test("a jornada e a notícia contextual usam a faixa compacta sem boneco", async () => {
  const [competitionSource, newsSource, header, masthead, sharedStylesSource] = await Promise.all([
    readFile(integrationUrls[0], "utf8"),
    readFile(integrationUrls[2], "utf8"),
    readFile(new URL("../components/public/PublicMatchdayHeader.tsx", import.meta.url), "utf8"),
    readFile(new URL("../components/public/PublicMasthead.tsx", import.meta.url), "utf8"),
    readFile(sharedStylesUrl, "utf8")
  ]);

  for (const source of [competitionSource, newsSource]) {
    assert.match(source, /<PublicMatchdayHeader\b/);
    assert.doesNotMatch(source, /PublicMatchdayNavigation|public-matchday-status-card|Jornada selecionada/);
  }
  assert.match(header, /<PublicMasthead\b/);
  assert.match(header, /public-season-context-card/);
  assert.match(header, /className="public-matchday-nav-compact"/);
  assert.match(header, /href=\{matchdayHref\(matchday\.number\)\}/);
  assert.match(header, /publicTopNavigationStyles/);
  assert.match(header, /dateLabel=\{selectedMatchdayDateContext\}/);
  assert.doesNotMatch(header, /PublicMatchdayNavigation|public-season-competition-emblem/);
  assert.match(masthead, /<PublicCompetitionNavigation\b/);
  assert.match(masthead, /showMessageTicker=\{false\}/);
  assert.match(masthead, /className=\{headerStyles\.date\}/);
  assert.doesNotMatch(masthead, /PublicMatchdayNavigation|public-season-competition-emblem/);
  assert.match(
    sharedStylesSource,
    /\.public-season-nav-bar\s*\{[\s\S]*?background:\s*#ffffff;[\s\S]*?color:\s*#202428/
  );
  assert.match(
    sharedStylesSource,
    /\.public-matchday-nav,[\s\S]*?\.public-matchday-nav-compact \{[\s\S]*?overflow-x:\s*auto/
  );
  assert.doesNotMatch(competitionSource, /public-season-competition-emblem/);
  assert.match(competitionSource, /<PublicMatchStrip/);
  assert.doesNotMatch(competitionSource, />Jogos<\/a>/);
});

test("as duas páginas de jogos mantêm o boneco, os destinos e a posição por competição e época", async () => {
  const [games, index] = await Promise.all([
    readFile(integrationUrls[1], "utf8"),
    readFile(integrationUrls[3], "utf8")
  ]);
  for (const source of [games, index]) {
    assert.match(source, /<PublicMasthead\b[\s\S]*?<PublicMatchdayNavigation\b[\s\S]*?<\/PublicMasthead>/);
    assert.match(source, /public-season-context-card/);
    assert.match(source, /href=\{firstLegHref\}/);
    assert.match(source, /href=\{secondLegHref\}/);
    assert.doesNotMatch(source, /public-matchday-status-card|Jornada selecionada/);
  }
  assert.match(games, /href: gamesPageHref\(matchday\.number\)/);
  assert.match(games, /dateLabel=\{selectedMatchdayDateContext\}/);
  assert.match(games, /storageKey=\{`public-matchday-nav:\$\{context\.competition\.slug\}:\$\{context\.season\.label\}:games`\}/);
  assert.match(index, /href: navigationMatchdayHref\(item\.number\)/);
  assert.match(index, /dateLabel=\{[^}]*navigationDateContext/);
  assert.match(index, /storageKey=\{`public-matchday-nav:\$\{activeCompetitionSlug \?\? "global"\}:\$\{season\?\.label \?\? "sem-epoca"\}:games-index`\}/);
});
