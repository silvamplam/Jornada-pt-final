import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { load } from "cheerio";
import { horizontalAdvertisingStyles } from "../components/public/PublicHorizontalAdvertisement";
import { sideAdvertisingStyles } from "../components/public/PublicSideAdvertisement";

const header = readFileSync("components/public/PublicLeagueNewsHeader.module.css", "utf8");
const layout = readFileSync("components/public/PublicEditorialLayout.tsx", "utf8");

function mediaBlock(source: string, width: number) {
  const marker = `@media (max-width: ${width}px)`;
  const start = source.indexOf(marker);
  assert.ok(start >= 0, `missing ${width}px breakpoint`);
  let depth = 0;
  const opening = source.indexOf("{", start);
  for (let i = opening; i < source.length; i += 1) {
    if (source[i] === "{") depth += 1;
    if (source[i] === "}" && --depth === 0) return source.slice(opening + 1, i);
  }
  assert.fail("unclosed media block");
}

function rule(source: string, selector: string) {
  const direct = source.indexOf(`${selector} {`);
  const start = direct < 0 ? source.indexOf(`${selector},`) : direct;
  assert.ok(start >= 0, `missing ${selector}`);
  return source.slice(source.indexOf("{", start) + 1, source.indexOf("}", start));
}

test("mobile masthead contains both season rows and stays in document flow above games", () => {
  const phone = mediaBlock(header, 620);
  const stack = ".topStack:global(.public-top-stack)";
  assert.match(rule(header, stack), /position:\s*sticky/);
  assert.match(rule(mediaBlock(header, 760), stack), /position:\s*relative/);
  assert.match(rule(mediaBlock(header, 888), stack), /--season-height:\s*44px/);
  const compact = mediaBlock(header, 799);
  assert.match(rule(compact, '.topStack :global(nav[aria-label="Navegação pública"])'), /grid-area:\s*2 \/ 1/);
  assert.match(rule(compact, ".topStack .matchdayBrand"), /grid-area:\s*1 \/ 1 \/ 2 \/ -1/);
  assert.match(rule(compact, ".number"), /grid-row:\s*2/);
  assert.match(rule(phone, ".topStack :global(.public-season-nav-inner)"), /grid-template-columns:\s*minmax\(0, 1fr\)/);
  const rounds = rule(phone, ".topStack :global(.public-matchday-nav-compact)");
  assert.match(rounds, /grid-row:\s*2;/);
  assert.match(rounds, /scroll-snap-type:\s*x proximity/);
  assert.match(rule(phone, ".topStack :global(.public-matchday-nav-compact a)"), /flex-basis:\s*44\.8px/);
  assert.match(rule(header, ".topStack :global(.public-season-select)"), /min-height:\s*44px/);
  assert.match(rule(header, ".topStack :global(.public-matchday-leg-nav a)"), /min-height:\s*var\(--season-height\)/);
  assert.equal(header.match(/@media \(max-width: 760px\)/g)?.length, 1);
  assert.doesNotMatch(header, /@media \(max-width: 520px\)/);
});

test("the league picker and classification remain reachable alongside a single column of mobile results", () => {
  const selector = readFileSync("components/public/PublicCompetitionNavigation.module.css", "utf8");
  const phone = mediaBlock(selector, 620);
  for (const target of [".trigger", ".classificationLink"]) {
    assert.match(rule(selector, target), /min-height:\s*44px/);
  }
  assert.match(rule(phone, ".navigation"), /justify-content:\s*space-between/);
  assert.match(rule(phone, '.competitionGroup[data-searchable="true"] .options'), /grid-template-columns:\s*minmax\(0, 1fr\)/);
  assert.match(rule(phone, ".competitionLink"), /min-height:\s*48px/);
});

test("the small league logo keeps an accessible label at every width, with text fallback", () => {
  const component = readFileSync("components/public/PublicMasthead.tsx", "utf8");
  assert.match(component, /className=\{headerStyles\.competitionIdentity\}[^>]*aria-label=\{competition\.label\}/);
  assert.match(component, /competitionLogo \? \(\s*<img\s+alt=""[^>]*\/>\s*\) : competition\.label/);
  assert.match(rule(header, ".competitionIdentity img"), /width:\s*82\.4px/);
  assert.match(rule(header, ".competitionIdentity img"), /object-fit:\s*contain/);
  assert.match(rule(mediaBlock(header, 799), ".competitionIdentity img"), /width:\s*68px/);
});

test("one-column mobile highlight rule reaches three stories without affecting the Home scope", () => {
  const mobile = mediaBlock(layout, 760);
  const selector = mobile.slice(0, mobile.indexOf("{")).trim();
  assert.match(rule(mobile, selector), /grid-template-columns:\s*minmax\(0, 1fr\)/);
  for (const scope of ["matchday", "home"]) {
    for (const count of [1, 2, 3]) {
      const $ = load(`<section class="public-editorial-layout-panel" data-editorial-scope="${scope}"><section class="public-below-headline-highlights" data-highlight-count="${count}"><div class="public-cover-story-strip"></div></section></section>`);
      assert.equal($(selector).length, scope === "matchday" ? 1 : 0, `${scope}: ${count} stories`);
    }
  }
  assert.match(rule(mobile, '.public-editorial-layout-panel[data-editorial-scope="matchday"] .public-below-headline-highlights .public-cover-story > span'), /display:\s*block/);
});

test("side advertisements retain their intrinsic proportion and cannot upscale to column width on mobile", () => {
  const mobile = mediaBlock(sideAdvertisingStyles, 760);
  const image = rule(mobile, "a[data-public-side-advertisement] img");
  assert.match(image, /width:\s*auto;/);
  assert.match(image, /height:\s*auto;/);
  assert.match(image, /object-fit:\s*contain;/);
  assert.match(image, /max-height:\s*198px;/);
  assert.match(image, /max-width:\s*min\(100%, 90px\);/);
  assert.match(rule(mobile, "a[data-public-side-advertisement]"), /margin:\s*8px auto;/);
  const source = readFileSync("components/public/PublicSideAdvertisement.tsx", "utf8");
  assert.match(source, /<a\s+className=\{className\}\s+data-public-side-advertisement/);
  const desktopImage = rule(sideAdvertisingStyles, "a[data-public-side-advertisement] img");
  assert.match(desktopImage, /width:\s*auto;/);
  assert.match(desktopImage, /max-width:\s*100%;/);
});

test("horizontal formats cap measured geometry without cropping or upscaling", () => {
  const mobile = mediaBlock(horizontalAdvertisingStyles, 760);
  const slim = rule(horizontalAdvertisingStyles, '.public-horizontal-advertisement[data-format="slim"] img');
  assert.match(slim, /max-width:\s*100%;/);
  assert.match(slim, /max-height:\s*120px;/);
  assert.match(rule(horizontalAdvertisingStyles, '.public-horizontal-advertisement[data-format="slim"] img[data-ad-measured]'), /width:\s*min\(100%, var\(--ad-natural-width\), var\(--ad-slim-desktop-width\)\);/);
  assert.match(rule(horizontalAdvertisingStyles, '.public-horizontal-advertisement[data-format="tall"] img'), /max-height:\s*320px;/);
  assert.match(rule(mobile, ".public-horizontal-advertisement img"), /max-height:\s*100px;/);
  assert.match(rule(mobile, '.public-horizontal-advertisement[data-format="slim"] img'), /max-height:\s*100px;/);
  assert.match(rule(mobile, '.public-horizontal-advertisement[data-format="tall"] img'), /max-height:\s*180px;/);
  assert.match(rule(mobile, '.public-horizontal-advertisement[data-format="slim"] img[data-ad-measured]'), /width:\s*min\(100%, var\(--ad-natural-width\), var\(--ad-slim-mobile-width\)\);/);
  const base = rule(horizontalAdvertisingStyles, ".public-horizontal-advertisement img");
  assert.match(base, /width:\s*auto;/);
  assert.match(base, /height:\s*auto;/);
  assert.match(base, /object-fit:\s*contain;/);
  assert.doesNotMatch(mobile, /display:\s*none/);
});

test("white masthead text has at least 4.5:1 contrast on every league background", () => {
  const theme = rule(header, ".topStack:global(.public-top-stack)");
  assert.match(theme, /color:\s*#fff(?:fff)?;/);
  for (const palette of [
    theme,
    rule(header, '.topStack[data-competition="premier-league"]:global(.public-top-stack)'),
    rule(header, '.topStack[data-competition="la-liga"]:global(.public-top-stack)'),
  ]) {
    const hex = palette.match(/--league-header-background:\s*#([a-f\d]{6});/i)?.[1];
    assert.ok(hex);
    const linear = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const luminance = linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
    assert.ok(1.05 / (luminance + 0.05) >= 4.5);
  }
});
