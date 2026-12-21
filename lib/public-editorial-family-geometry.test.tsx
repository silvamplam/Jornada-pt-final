import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import { createPublicFlexibleZone, PublicFlexibleZoneContent } from "@/components/public/PublicFlexibleZoneRenderers";
import { PublicHierarchicalLiveLayouts } from "@/components/public/PublicHierarchicalComposition";
import { HEADLINE_TITLE_COLOR_BY_CLASSIFICATION } from "./editorial-classifications";
import { EDITORIAL_VISUAL_FAMILIES, editorialVisualFamilyCapacity, type EditorialVisualFamily } from "./editorial-visual-families";

Object.assign(globalThis, { React });
const require = createRequire(`${process.cwd()}/geometry-test.cjs`);
require.extensions[".css"] = (module) => { module.exports = { frame: "section-frame" }; };
const { default: ColumnRun, publicEditorialColumnRunStyles: columnsCSS } = require("./components/public/PublicEditorialColumnRunLayout") as typeof import("@/components/public/PublicEditorialColumnRunLayout");

function zone(key: string, family: EditorialVisualFamily, count: number, title = key) {
  return createPublicFlexibleZone({ key, publicTitle: title, visualFamily: family,
    items: Array.from({ length: count }, (_, i) => ({ id: `${key}-${i}`, sourceId: `${key}-${i}`,
      sortOrder: i + 1, label: "JORNADA", title: `Notícia ${i + 1}`, subtitle: `Pós-título ${i + 1}`,
      imageUrl: `/imagem-${i}.jpg`, linkUrl: `/noticias/${i}`, publishedAt: null })) });
}

function rule(css: string, selector: string) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const body = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`))?.[1];
  assert.ok(body, `Missing CSS rule: ${selector}`);
  return body;
}

function familyCSS(family: EditorialVisualFamily, count: number) {
  const $ = load(renderToStaticMarkup(<PublicFlexibleZoneContent zone={zone("teste", family, count)} matchdayNumber={7} />));
  return $("style").map((_, element) => $(element).text()).get().join("\n");
}

for (const lines of [[1, 1, 1, 1, 1], [1, 2, 1, 3, 1], [2, 4, 1, 2, 3], [4, 4, 4, 4, 4]]) {
  test(`column headings ${lines.join("/")} remain complete and share intrinsic rows in SSR`, () => {
    const zones = lines.map((n, i) => zone(`coluna-${i}`, "five_news_column", 5, Array(n).fill("Futebol internacional").join(" ")));
    for (const publicTitle of ["Histórias", undefined]) {
      const $ = load(renderToStaticMarkup(<ColumnRun zones={zones} publicTitle={publicTitle} matchdayNumber={7} />));
      assert.deepEqual($(".public-five-news-column-heading").map((_, h) => $(h).text()).get(), zones.map(z => z.publicTitle));
      assert.equal($(".public-five-news-column-image").length, 5);
      assert.equal($("article").length, 25);
      assert.equal($("[data-public-editorial-flow]").length, 1, "one unchanged section boundary");
    }
    const heading = rule(columnsCSS, ".public-five-news-column-heading");
    assert.doesNotMatch(heading, /(?:^|;)\s*(?:(?:min|max)-)?height\s*:|line-clamp|overflow:\s*hidden/);
    assert.match(columnsCSS, /@media \(min-width: 681px\)[\s\S]*?\.public-editorial-column-run > \.public-five-news-column \{[^}]*grid-template-rows: subgrid;[^}]*grid-row: span 2;/);
    assert.match(rule(columnsCSS, ".public-editorial-column-run > .public-five-news-column > .public-five-news-column-stories"), /grid-row: 2; align-self: start/);
    assert.match(columnsCSS, /grid-row: 1 \/ 4/, "untitled first row still reserves the shared separator");
  });
}

test("column transitions keep a separator and air on both sides without changing image-to-title spacing", () => {
  assert.match(rule(columnsCSS, ".public-five-news-column-stories"), /gap: 12px/);
  assert.match(rule(columnsCSS, ".public-five-news-column-stories article + article"), /padding-top: 10px; border-top: 1px solid/);
  assert.match(rule(columnsCSS, ".public-five-news-column-image"), /aspect-ratio: 16 \/ 9; margin-bottom: 14px/);
  assert.match(rule(columnsCSS, ".public-editorial-column-run"), /repeat\(5, minmax\(0, 1fr\)\)/);
  assert.match(rule(columnsCSS, ".public-editorial-column-run"), /gap: 40px 36px/);
  assert.match(rule(columnsCSS, ".public-five-news-column::before"), /left: -18px;.*border-left: 1px solid/);
  assert.match(columnsCSS, /@media \(max-width: 680px\)[\s\S]*?grid-template-columns: minmax\(0, 1fr\); gap: 36px/);
});

test("tiered lead shares the lower row's columns and retains the previous height at every desktop width", () => {
  const css = familyCSS("six_news_1_2_3", 6);
  const desktop = css.match(/@media \(min-width: 681px\) \{([\s\S]*?)\n  \}/)?.[1];
  assert.ok(desktop);
  const card = rule(desktop, '.public-six-news-tiered-row[data-editorial-tier="lead"] .public-six-news-tiered-card');
  const middle = rule(css, '.public-six-news-tiered-row[data-editorial-tier="middle"]');
  const leadColumns = card.match(/grid-template-columns: ([^;]+)/)?.[1];
  assert.equal(leadColumns, middle.match(/grid-template-columns: ([^;]+)/)?.[1]);
  assert.equal(card.match(/gap: ([^;]+)/)?.[1], rule(css, ".public-six-news-tiered-row").match(/gap: ([^;]+)/)?.[1]);
  assert.match(card, /container-type: inline-size/);
  const media = rule(desktop, '.public-six-news-tiered-row[data-editorial-tier="lead"] .public-six-news-tiered-media');
  const height = media.match(/height: calc\(\(100cqi - ([\d.]+)px\) \/ ([\d.]+)\)/);
  assert.ok(height, "height must use the row's SSR CSS geometry");
  for (const width of [681, 728, 976, 1200]) {
    const oldWidth = (width - 28) * .48;
    const newWidth = (width - 32) / 2;
    const newHeight = (width - Number(height[1])) / Number(height[2]);
    assert.ok(Math.abs(newHeight - oldWidth / 2.64) < .001, `unchanged height at ${width}`);
    assert.ok(newWidth > oldWidth);
    assert.equal(width - newWidth, (width + 32) / 2, "left matches the lower right article");
  }
  assert.match(media, /aspect-ratio: auto/);
  assert.doesNotMatch(media, /\b(?:top|bottom|right|transform)\s*:/);
  assert.match(rule(css, ".public-six-news-tiered-media img"), /object-fit: cover/);
  assert.match(rule(css, '.public-six-news-tiered-row[data-editorial-tier="final"]'), /repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(rule(css, ".public-six-news-tiered-row + .public-six-news-tiered-row"), /margin-top: 24px;\s*padding-top: 24px/);
  assert.match(css, /@media \(max-width: 680px\)[\s\S]*?data-editorial-tier="lead"[^}]*grid-template-columns: minmax\(0, 1fr\); gap: 18px/);
});

const historicalKeys = ["historical:zone", "historical-preview:zone"];

test("Reações e arbitragem usa o destaque à esquerda e mantém os resultados sem atribuir um clube à zona", () => {
  for (const key of historicalKeys) {
    const original = zone(key, "six_news", 6, "Reações e arbitragem");
    const slots = original.slots.map((slot, i) => ({
      ...slot, item: { ...slot.item!, label: i ? "ARBITRAGEM | Porto 3-2 Estrela da Amadora" : "REAÇÕES | Benfica 3-2 Braga" },
    }));
    const $ = load(renderToStaticMarkup(<PublicFlexibleZoneContent
      zone={{ ...original, slots }} matchdayNumber={14} />));
    const grid = $("[data-left-lead] .composition-left-lead-grid");
    assert.equal(grid.find(".composition-left-lead-main .composition-interpretive-label span").text(), "Benfica 3-2 Braga");
    assert.equal(grid.find(".composition-interpretive-subtitle").text(), "Pós-título 1");
    assert.equal(grid.find("h3[style]").length, 0);
    assert.deepEqual(grid.find("article").map((_, el) => $(el).attr("data-slot")).get(), slots.map(slot => slot.key));
    assert.deepEqual(grid.find("h3 a").map((_, el) => $(el).attr("href")).get(), slots.map(slot => slot.item.linkUrl));
    assert.deepEqual(grid.find("img").map((_, el) => $(el).attr("src")).get(), slots.map(slot => slot.item.imageUrl));
  }
});

test("six_news na viva mantém as seis posições e só a entrada principal, independentemente da jornada", () => {
  const original = zone("nova-zona", "six_news", 6, "Sporting");
  const labels = ["TAÇA | Sporting-Atlético", "MUNDIAL 2030 | Sporting", "Gil Vicente 0-4 Sporting",
    "SPORTING | Mercado", "SPORTING | 1ª LIGA", "Hóquei em patins | Sporting 2-4 Porto"];
  const sporting = { ...original, slots: original.slots.map((slot, i) => ({
    ...slot, item: { ...slot.item!, label: labels[i] },
  })) };
  for (const number of [1, 15, 34]) {
    const $ = load(renderToStaticMarkup(<PublicFlexibleZoneContent zone={sporting} matchdayNumber={number} />));
    const grid = $("[data-left-lead] .composition-left-lead-grid");
    const css = $("style").map((_, el) => $(el).text()).get().join("\n");
    for (const [part, span, count] of [["main", 5, 1], ["center", 4, 3], ["side", 3, 2]] as const) {
      assert.match(css, new RegExp(`^\\s*\\.composition-left-lead-${part}\\s*\\{[^}]*grid-column: span ${span};`, "m"));
      assert.equal(grid.find(".composition-left-lead-" + part + " h3").length, count);
    }
    assert.deepEqual(grid.find("article").map((_, el) => $(el).attr("data-slot")).get(), sporting.slots.map(s => s.key));
    assert.deepEqual(grid.find("h3 a").map((_, el) => $(el).attr("href")).get(), sporting.slots.map(s => s.item.linkUrl));
    assert.deepEqual(grid.find("img").map((_, el) => $(el).attr("src")).get(), sporting.slots.map(s => s.item.imageUrl));
    assert.equal(grid.find(".composition-interpretive-subtitle").length, 1);
    assert.equal(grid.find(".composition-interpretive-subtitle").text(), "Pós-título 1");
    assert.deepEqual(grid.find(".composition-interpretive-label").map((_, el) => $(el).text()).get(),
      ["TAÇA Sporting-Atlético", "MUNDIAL 2030", "Gil Vicente 0-4 Sporting", "Mercado", "1ª LIGA", "Hóquei em patins Sporting 2-4 Porto"]);
  }
});

const leadFamilies = EDITORIAL_VISUAL_FAMILIES.filter(family => family !== "four_news");

test("só a notícia dominante recebe a cor da zona do clube, mesmo com cabeçalho partilhado", () => {
  const colors = HEADLINE_TITLE_COLOR_BY_CLASSIFICATION;
  for (const family of leadFamilies) {
    const count = editorialVisualFamilyCapacity(family);
    for (const [name, expected] of [["SPORTING", colors.sporting], ["Sporting CP", colors.sporting],
      ["Benfica", colors.benfica], ["SL Benfica", colors.benfica], ["Porto", colors.fc_porto],
      [" FC  Porto ", colors.fc_porto], ["Atualidade", null], ["Braga", null], ["", null]] as const) {
      const section = zone("zona", family, count, name);
      for (const showTitle of [true, false]) {
        const title = showTitle ? "O dérbi regressa 49 anos depois" : "O Sporting vence no Porto";
        const slots = section.slots.map((slot, i) => i === 0 ? { ...slot, item: { ...slot.item!, title } } : slot);
        const $ = load(renderToStaticMarkup(<PublicFlexibleZoneContent zone={{ ...section, slots }}
          showTitle={showTitle} matchdayNumber={showTitle ? 15 : 2} />));
        const titles = $("article h3");
        assert.equal(titles.length, count);
        assert.equal(titles.first().text(), title);
        assert.equal(titles.first().attr("style"), expected ? "color:" + expected : undefined, family + " " + name);
        assert.equal(titles.slice(1).filter("[style]").length, 0);
      }
    }
  }
});

test("a histórica e a sua pré-visualização usam a mesma cor e a mesma hierarquia da viva nos cinco modelos", () => {
  for (const family of leadFamilies) {
    for (const title of ["Sporting CP", "Benfica", "FC Porto", "Reações e arbitragem", ""]) {
      const section = zone("zona", family, editorialVisualFamilyCapacity(family), title);
      for (const showTitle of [true, false]) {
        const render = (key: string) => {
          const $ = load(renderToStaticMarkup(<PublicFlexibleZoneContent
            zone={{ ...section, key }} matchdayNumber={14} showTitle={showTitle} />));
          return $("article").map((_, el) => ({
            title: $(el).find("h3").text(), color: $(el).find("h3").attr("style"),
            entry: $(el).find("p").text(), link: $(el).find("h3 a").attr("href"),
          })).get();
        };
        const live = render("zona");
        assert.equal(live.length, section.slots.length);
        for (const key of historicalKeys) assert.deepEqual(render(key), live, family + " " + key + " " + title);
      }
    }
  }
});

test("um lugar de destaque vazio e uma grelha sem dominante não atribuem a cor a uma secundária", () => {
  for (const key of ["zona", ...historicalKeys]) {
    for (const family of leadFamilies) {
      const section = zone(key, family, editorialVisualFamilyCapacity(family), "Benfica");
      const slots = section.slots.map(slot => slot.position === 1 ? { ...slot, item: null } : slot);
      const $ = load(renderToStaticMarkup(<PublicFlexibleZoneContent zone={{ ...section, slots }} matchdayNumber={14} />));
      assert.equal($("article [style*='color:']").length, 0, family + " " + key);
    }
    const $ = load(renderToStaticMarkup(<PublicFlexibleZoneContent
      zone={zone(key, "four_news", 4, "Sporting")} matchdayNumber={8} />));
    assert.equal($(".public-four-news-title").length, 4);
    assert.equal($(".public-four-news-title[style]").length, 0);
  }
});

test("cada coluna usa o seu clube e mantém a cor editorial do cabeçalho", () => {
  const zones = ["Sporting", "FC Porto", "Benfica", "Mercado"].map((title, i) => ({
    ...zone("clube-" + i, "five_news_column", 5, title), publicTitleColor: "#234567",
  }));
  const $ = load(renderToStaticMarkup(<ColumnRun zones={zones} publicTitle="Futebol" matchdayNumber={9} />));
  const colors = HEADLINE_TITLE_COLOR_BY_CLASSIFICATION;
  $(".public-five-news-column").each((i, section) => {
    const color = [colors.sporting, colors.fc_porto, colors.benfica, null][i];
    assert.equal($(section).find("h2").attr("style"), "color:#234567");
    assert.equal($(section).find("h3").first().attr("style"), color ? "color:" + color : undefined);
  });
});

test("um lugar vazio não promove outra notícia e o modelo 1+2+3 continua autónomo", () => {
  const section = zone("qualquer", "six_news", 6, "Benfica");
  const slots = section.slots.map((slot, index) => index === 0 ? { ...slot, item: null } : slot);
  const $ = load(renderToStaticMarkup(<PublicFlexibleZoneContent zone={{ ...section, slots }} matchdayNumber={7} />));
  assert.equal($(".composition-left-lead-main").text(), "");
  assert.equal($("h3").length, 5);
  assert.equal($("h3[style], .composition-interpretive-subtitle").length, 0);
  const tiered = load(renderToStaticMarkup(<PublicFlexibleZoneContent zone={zone("zone", "six_news_1_2_3", 6, "Benfica")}
    matchdayNumber={7} />));
  assert.equal(tiered("[data-left-lead]").length, 0);
  assert.equal(tiered(".public-six-news-tiered-subtitle").length, 1);
  assert.equal(tiered("[data-editorial-tier=lead] .public-six-news-tiered-subtitle").text(), "Pós-título 1");
  assert.doesNotMatch(rule(tiered("style").text(), ".public-six-news-tiered-subtitle"), /line-clamp|overflow:\s*hidden/);
});

test("Dois destaques conserva o topo só na fotografia principal, seja qual for o tema", () => {
  for (const [key, title] of [["atualidade", "Atualidade"], ["clube", "Sporting"], ["historical:zone", "1ª Liga"], ["historical-preview:zone", ""]]) {
    const $ = load(renderToStaticMarkup(<PublicFlexibleZoneContent
      zone={zone(key, "five_news_balanced", 5, title)} matchdayNumber={15} />));
    const images = $("[data-two-leads] article img");
    assert.deepEqual(images.map((_, img) => $(img).attr("style")).get(), [
      "object-position:center top",
      ...Array(4).fill("object-position:center 38%"),
    ]);
  }
});

test("cinco equilibradas na viva usam sempre dois destaques e três complementares", () => {
  for (const [number, heading, showTitle] of [[1, "Atualidade", true], [15, "", true], [34, "Braga", false]] as const) {
    const original = zone("zona-" + number, "five_news_balanced", 5, heading);
    const slots = original.slots.map((slot, i) => ({ ...slot, item: { ...slot.item!,
      label: i === 0 ? "FPF | Canal 11" : "JORNADA",
      title: i === 0 ? "A direção do Canal 11 responde" : "A notícia " + (i + 1),
    } }));
    const $ = load(renderToStaticMarkup(<PublicFlexibleZoneContent zone={{ ...original, slots }}
      showTitle={showTitle} matchdayNumber={number} />));
    const grid = $("[data-two-leads] .composition-two-leads-grid");
    assert.equal(grid.length, 1);
    assert.equal($("h2").length, heading && showTitle ? 1 : 0);
    assert.deepEqual(grid.find("article").map((_, el) => $(el).attr("data-slot")).get(), slots.map(s => s.key));
    assert.deepEqual(grid.find("h3").map((_, el) => $(el).text()).get(), slots.map(s => s.item.title));
    assert.deepEqual(grid.find("h3 a").map((_, el) => $(el).attr("href")).get(), slots.map(s => s.item.linkUrl));
    assert.deepEqual(grid.find("img[loading=lazy]").map((_, el) => $(el).attr("src")).get(), slots.map(s => s.item.imageUrl));
    assert.equal(grid.find(".composition-interpretive-label span").text(), "Canal 11");
    assert.equal(grid.find("h3 span").text(), "Canal 11");
    assert.deepEqual(grid.find(".composition-interpretive-subtitle").map((_, el) => $(el).text()).get(),
      ["Pós-título 1", "Pós-título 2"]);
    assert.equal(grid.find(".composition-two-leads-compact-column h3").length, 3);
    assert.equal(grid.find(".composition-two-leads-compact-column p").length, 0);
  }
  const css = familyCSS("five_news_balanced", 5);
  assert.match(css, /^\s*\.composition-two-leads-left\s*\{[^}]*grid-column: span 7;/m);
  assert.match(css, /^\s*\.composition-two-leads-compact-column\s*\{[^}]*grid-column: span 5;/m);
  assert.match(rule(css, ".composition-two-leads-left .composition-interpretive-subtitle"), /overflow: visible/);
  assert.match(css, /@container two-leads \(max-width: 548px\)[\s\S]*?\.composition-two-leads-second-featured \.composition-interpretive-subtitle \{ display: none/);
});

test("o percurso direto da viva usa os mesmos dois destaques e preserva as posições incompletas", () => {
  const slots = (["secondary_3", "secondary_4", "closing_1", "closing_2", "closing_3"] as const).map(slot_key => ({
    id: slot_key, composition_id: "", slot_key, bank_item_id: null, source_identity: slot_key,
    title_snapshot: "Título " + slot_key, label_snapshot: null, subtitle_snapshot: "Entrada " + slot_key,
    image_url_snapshot: "/imagem.jpg", link_url_snapshot: "/noticias/" + slot_key,
  }));
  const full = load(renderToStaticMarkup(<PublicHierarchicalLiveLayouts slots={slots} />));
  assert.equal(full("[data-two-leads] .composition-interpretive-subtitle").length, 2);
  assert.equal(full(".composition-interpretive-label").length, 0);
  const partial = load(renderToStaticMarkup(<PublicHierarchicalLiveLayouts allowPartialSlots slots={slots.slice(1)} />));
  assert.equal(partial("[data-slot=secondary_3]").is(":empty"), true);
  assert.equal(partial(".composition-interpretive-subtitle").text(), "Entrada secondary_4");
  assert.equal(partial(".composition-two-leads-compact h3").length, 3);
});

test("a histórica usa dois destaques e três complementares apenas no modelo equilibrado", () => {
  for (const key of historicalKeys) {
    const $ = load(renderToStaticMarkup(<PublicFlexibleZoneContent
      zone={zone(key, "five_news_balanced", 5, "Benfica")} matchdayNumber={14} />));
    const grid = $("[data-two-leads] .composition-two-leads-grid");
    assert.equal(grid.find(".composition-two-leads-left h3").length, 2);
    assert.equal(grid.find(".composition-two-leads-compact h3").length, 3);
    assert.equal(grid.find(".composition-interpretive-subtitle").length, 2);
    assert.equal(grid.find(".composition-two-leads-compact p").length, 0);
    assert.equal(grid.find(".composition-two-leads-second-featured h3[style]").length, 0);
  }
  for (const family of ["five_news_secondary", "five_news_column", "six_news"] as const) {
    assert.doesNotMatch(familyCSS(family, family === "six_news" ? 6 : 5), /composition-two-leads/);
  }
});

test("Grelha limpa na viva mantém as cinco fotografias e apenas a entrada do destaque", () => {
  for (const [number, heading, showTitle] of [[1, "Atualidade", true], [15, "Benfica", false], [34, "", true]] as const) {
    const original = zone("zona-" + number, "five_news_secondary", 5, heading);
    const slots = original.slots.map((slot, i) => ({ ...slot, item: { ...slot.item!,
      label: i === 0 ? "FPF | Canal 11" : "JORNADA",
      title: i === 0 ? "A direção do Canal 11 responde" : "Notícia " + (i + 1),
    } }));
    const $ = load(renderToStaticMarkup(<PublicFlexibleZoneContent zone={{ ...original, slots }}
      showTitle={showTitle} matchdayNumber={number} />));
    const grid = $("[data-clean-grid] .public-beyond-matchday-grid");
    assert.equal(grid.length, 1);
    assert.equal($("h2").length, heading && showTitle ? 1 : 0);
    assert.deepEqual(grid.find("article").map((_, el) => $(el).attr("data-public-slot-position")).get(),
      ["1", "2", "3", "4", "5"]);
    assert.deepEqual(grid.find("h3").map((_, el) => $(el).text()).get(), slots.map(s => s.item.title));
    assert.deepEqual(grid.find("h3 a").map((_, el) => $(el).attr("href")).get(), slots.map(s => s.item.linkUrl));
    assert.deepEqual(grid.find("img[loading=lazy]").map((_, el) => $(el).attr("src")).get(), slots.map(s => s.item.imageUrl));
    assert.equal(grid.find(".public-beyond-matchday-label span").text(), "Canal 11");
    assert.equal(grid.find("h3 span").text(), "Canal 11");
    assert.equal(grid.find(".public-beyond-matchday-lead img").attr("style"), "object-position:center top");
    assert.equal(grid.find(".public-beyond-matchday-secondary-card img").first().attr("style"), "object-position:center 38%");
    assert.equal(grid.find(".public-beyond-matchday-subtitle").text(), "Pós-título 1");
    assert.equal(grid.find(".public-beyond-matchday-secondary-grid h3").length, 4);
    assert.equal(grid.find(".public-beyond-matchday-secondary-grid p").length, 0);
  }
  const css = familyCSS("five_news_secondary", 5);
  assert.match(rule(css, "[data-clean-grid] .public-beyond-matchday-secondary-grid"), /repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(rule(css, "[data-clean-grid] .public-beyond-matchday-subtitle"), /overflow: visible/);
  assert.match(css, /@container clean-grid \(max-width: 820px\)[\s\S]*?grid-template-columns: minmax\(0, 1fr\)/);
});

test("a grelha respeita posições por preencher e o percurso direto da viva", () => {
  const original = zone("flex", "five_news_secondary", 5);
  const slots = original.slots.map(slot => [1, 3].includes(slot.position) ? { ...slot, item: null } : slot);
  const partial = load(renderToStaticMarkup(<PublicFlexibleZoneContent zone={{ ...original, slots }} matchdayNumber={2} />));
  assert.equal(partial("[data-clean-grid] article").length, 3);
  assert.equal(partial(".public-beyond-matchday-lead, .public-beyond-matchday-subtitle").length, 0);
  assert.equal(partial("[data-public-slot-position='3']").hasClass("public-beyond-matchday-slot-empty"), true);
  assert.equal(partial("[data-public-slot-position='5'] h3").text(), "Notícia 5");

  const items = original.slots.map(slot => ({ ...slot.item!, label: null }));
  const direct = load(renderToStaticMarkup(<PublicHierarchicalLiveLayouts slots={[]} beyondMatchdayItems={items} />));
  assert.equal(direct("[data-clean-grid] h3").length, 5);
  assert.equal(direct(".public-beyond-matchday-subtitle").text(), "Pós-título 1");
  assert.equal(direct(".public-beyond-matchday-label").length, 0);
});

test("a grelha limpa na histórica guarda as cinco imagens e apenas a entrada da primeira peça", () => {
  for (const key of historicalKeys) {
    const $ = load(renderToStaticMarkup(<PublicFlexibleZoneContent
      zone={zone(key, "five_news_secondary", 5, "Porto")} matchdayNumber={14} />));
    assert.equal($("[data-clean-grid] article img").length, 5);
    assert.equal($(".public-beyond-matchday-secondary-card h3").length, 4);
    assert.equal($(".public-beyond-matchday-subtitle").text(), "Pós-título 1");
    assert.equal($(".public-beyond-matchday-lead img").attr("style"), "object-position:center top");
    assert.equal($(".public-beyond-matchday-secondary-card img").first().attr("style"), "object-position:center 38%");
  }
  assert.doesNotMatch(familyCSS("five_news_balanced", 5), /clean-grid/);
});

test("these family renderers remain independent of browser geometry and mount effects", () => {
  for (const file of ["PublicEditorialColumnRunLayout", "PublicSixNewsTiered", "PublicHierarchicalComposition", "PublicBeyondMatchdayNews"]) {
    const source = readFileSync(`components/public/${file}.tsx`, "utf8");
    assert.doesNotMatch(source, /ResizeObserver|getBoundingClientRect|useLayoutEffect|useEffect|style\.setProperty|window\./);
  }
});
