import assert from "node:assert/strict";
import test from "node:test";

import { load } from "cheerio";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import HierarchicalCompositionInterpretivePreview from "../components/admin/HierarchicalCompositionInterpretivePreview";
import PublicHierarchicalComposition from "../components/public/PublicHierarchicalComposition";
import PublicBeyondMatchdayNews, { type PublicBeyondMatchdayNewsItem } from "../components/public/PublicBeyondMatchdayNews";
import {
  HIERARCHICAL_COMPOSITION_SLOT_KEYS,
  type HierarchicalCompositionSlot,
} from "./editorial-hierarchical-composition";

const slots: HierarchicalCompositionSlot[] = HIERARCHICAL_COMPOSITION_SLOT_KEYS.map((slotKey) => ({
  id: `slot-${slotKey}`,
  composition_id: "composition-visual-grammar",
  slot_key: slotKey,
  bank_item_id: `bank-${slotKey}`,
  source_identity: `source:${slotKey}`,
  label_snapshot: `Antetítulo ${slotKey}`,
  title_snapshot: `Título editorial suficientemente longo para validar a variante ${slotKey}`,
  subtitle_snapshot: `Pós-título exclusivo da posição ${slotKey}`,
  image_url_snapshot: "https://example.test/image.jpg",
  link_url_snapshot: `/noticias/${slotKey}`,
}));

const beyondMatchdayItems: PublicBeyondMatchdayNewsItem[] = Array.from({ length: 5 }, (_, index) => ({
  id: `beyond-${index + 1}`,
  label: `Atualidade ${index + 1}`,
  title: `Título para lá da jornada ${index + 1}`,
  subtitle: `Pós-título para lá da jornada ${index + 1}`,
  imageUrl: `https://example.test/beyond-${index + 1}.jpg`,
  linkUrl: `/noticias/beyond-${index + 1}`,
}));

const editorial = {
  title: "Editorial autónomo da Jornada",
  excerpt: "Excerto editorial para a capa.",
  text: "Primeiro parágrafo livre.\n\nSegundo parágrafo livre.",
  author: "Direção editorial",
};

(globalThis as typeof globalThis & { React: typeof React }).React = React;

const publicMarkup = renderToStaticMarkup(
  <PublicHierarchicalComposition
    beyondMatchdayItems={beyondMatchdayItems}
    editorial={editorial}
    matchdayNumber={1}
    slots={slots}
  />,
);

const previewMarkup = renderToStaticMarkup(
  <HierarchicalCompositionInterpretivePreview
    beyondMatchdayItems={beyondMatchdayItems}
    editorial={editorial}
    matchdayNumber={1}
    slots={slots}
  />,
);

function cssFrom(markup: string) {
  const $ = load(markup);
  return $("style").map((_, element) => $(element).text()).get().join("\n");
}

function cssRule(css: string, selector: string) {
  const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp(`(?:^|})\\s*${escapedSelector}\\s*\\{([^}]*)\\}`));
  assert.ok(match, `regra CSS em falta: ${selector}`);
  return match[1];
}

function assertDeclaration(rule: string, property: string, value: string) {
  const escapedProperty = property.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const escapedValue = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  assert.match(rule, new RegExp(`${escapedProperty}:\\s*${escapedValue}(?:;|\\s*$)`));
}

test("público e pré-visualização preservam os 15 lugares e reservam entradas para os destaques e a abertura", () => {
  const withEntry = new Set([
    "dominant_main", "other_chronicle_1", "other_chronicle_2", "other_chronicle_3",
    "secondary_strong_1", "secondary_3", "secondary_4",
  ]);
  for (const markup of [publicMarkup, previewMarkup]) {
    const $ = load(markup);
    for (const slot of slots) {
      const article = $(`article[data-slot="${slot.slot_key}"]`);
      assert.equal(article.length, 1, slot.slot_key);
      assert.equal(article.find("h3 a").text(), slot.title_snapshot);
      assert.equal(article.find("h3 a").attr("href"), slot.link_url_snapshot);
      assert.equal(article.find("img").attr("src"), slot.image_url_snapshot);
      assert.equal(article.find(".composition-interpretive-subtitle").text(),
        withEntry.has(slot.slot_key) ? slot.subtitle_snapshot : "", slot.slot_key);
    }
  }
});

test("arquivo fixo e pré-visualização distinguem a cor da manchete, os destaques dos clubes e as peças secundárias", () => {
  for (const order of [undefined, ["zone_2", "opening", "zone_1", "beyond", "video"] as const]) {
    const props = {
      slots, zone1Title: "Sporting", zone2Title: "FC Porto", headlineTitleColor: "#B4232C",
      blockOrder: order ? [...order] : undefined,
    };
    for (const Component of [PublicHierarchicalComposition, HierarchicalCompositionInterpretivePreview]) {
      const $ = load(renderToStaticMarkup(<Component {...props} />));
      assert.equal($(".composition-interpretive-dominant h3").attr("style"), "color:#B4232C");
      assert.equal($(".composition-left-lead-main h3").attr("style"), "color:#146B3A");
      assert.equal($(".composition-two-leads-featured h3").attr("style"), "color:#1E4F91");
      assert.equal($("article h3[style]").length, 3);
      assert.equal($("[data-left-lead] h2").text(), "Sporting");
      assert.equal($("[data-two-leads] h2").text(), "FC Porto");
      if (Component === HierarchicalCompositionInterpretivePreview && order) {
        assert.equal($("[data-left-lead]").attr("style"), "order:2");
        assert.equal($("[data-two-leads]").attr("style"), "order:0");
      }
    }
  }
});

test("Para Lá apresenta as cinco imagens e uma entrada no público e na pré-visualização", () => {
  for (const markup of [publicMarkup, previewMarkup]) {
    const $ = load(markup);
    assert.equal($(".public-beyond-matchday-lead .public-beyond-matchday-subtitle").length, 1);
    assert.equal($("[data-secondary-presentation='image']").length, 4);
    assert.equal($("[data-clean-grid] .public-beyond-matchday-secondary-card h3").length, 4);
    assert.equal($("[data-secondary-presentation='image'] .public-beyond-matchday-subtitle").length, 0);
    assert.equal($("[data-secondary-presentation='text']").length, 0);
    for (const [index, item] of beyondMatchdayItems.entries()) {
      const card = $(`.public-beyond-matchday [data-public-slot-position='${index + 1}']`);
      assert.equal(card.find("img").length, 1);
      assert.equal(card.find("img").attr("src"), item.imageUrl);
      assert.equal(card.find(".public-beyond-matchday-media").attr("href"), item.linkUrl);
    }
  }
});

test("Para Lá usa a identidade Jornada quando a imagem falta e preserva os slots vazios", () => {
  const items = beyondMatchdayItems.map((item, index) => ({
    ...item,
    imageUrl: index === 0 ? null : index === 3 ? "   " : item.imageUrl,
  }));
  const $ = load(renderToStaticMarkup(
    <PublicBeyondMatchdayNews items={items} contextLabel="" />,
  ));
  assert.equal($(".public-beyond-matchday img").length, 5);
  assert.equal($("img[data-editorial-image-fallback='true']").length, 2);
  assert.equal($("[data-public-slot-position='1'] img").attr("src"), "/assets/jornada-logo-original.png");
  assert.equal($("[data-public-slot-position='4'] img").attr("src"), "/assets/jornada-logo-original.png");
  assert.equal($("[data-public-slot-position='5'] img").attr("src"), items[4].imageUrl);

  const partial = load(renderToStaticMarkup(
    <PublicBeyondMatchdayNews items={[items[0], null, items[2], null, items[4]]} contextLabel="" />,
  ));
  assert.equal(partial("article").length, 3);
  assert.equal(partial(".public-beyond-matchday-slot-empty").length, 2);
  assert.equal(partial("[data-public-slot-position='5'] img").attr("src"), items[4].imageUrl);
});

test("os formatos das fotografias são os mesmos na histórica e na pré-visualização", () => {
  const sharedExpectedRatios = new Map([
    [".composition-interpretive-dominant .composition-interpretive-media", "3 / 2"],
    [".composition-interpretive-chronicle .composition-interpretive-media", "16 / 9"],
    [".composition-left-lead-main .composition-interpretive-media", "1.92"],
    [".composition-left-lead-medium .composition-interpretive-media", "4 / 3"],
    [".composition-left-lead-side-item .composition-interpretive-media", "2.43"],
    [".composition-two-leads-featured .composition-interpretive-media", "860 / 286"],
    [".composition-two-leads-second-featured .composition-interpretive-media", "1.61"],
    [".composition-two-leads-compact .composition-interpretive-media", "1.43"],
  ]);

  for (const css of [cssFrom(publicMarkup), cssFrom(previewMarkup)]) {
    for (const [selector, ratio] of sharedExpectedRatios) {
      assertDeclaration(cssRule(css, selector), "aspect-ratio", ratio);
    }
    assertDeclaration(cssRule(css, ".public-beyond-matchday-lead .public-beyond-matchday-media"), "aspect-ratio", "16 / 9");
    assertDeclaration(cssRule(css, "[data-clean-grid] .public-beyond-matchday-secondary-card .public-beyond-matchday-media"), "aspect-ratio", "16 / 9");
  }
});

test("as zonas deixam os títulos completos e conservam as regras próprias da abertura", () => {
  const titleClamps = new Map([
    [".composition-interpretive-dominant .composition-interpretive-title", "4"],
    [".composition-interpretive-chronicle .composition-interpretive-title", "4"],
  ]);

  const subtitleClamps = new Map([
    [".composition-interpretive-dominant .composition-interpretive-subtitle", "6"],
    [".composition-interpretive-chronicle .composition-interpretive-subtitle", "3"],
  ]);

  const publicCss = cssFrom(publicMarkup);
  const previewCss = cssFrom(previewMarkup);
  const previewTitleRule = cssRule(previewCss, ".composition-interpretive-section .composition-interpretive-title");
  assertDeclaration(previewTitleRule, "display", "block");
  assertDeclaration(previewTitleRule, "overflow", "visible");
  for (const css of [publicCss, previewCss]) {
    for (const selector of [".composition-left-lead-main .composition-interpretive-subtitle",
      ".composition-two-leads-left .composition-interpretive-subtitle", "[data-clean-grid] .public-beyond-matchday-subtitle"]) {
      assertDeclaration(cssRule(css, selector), "overflow", "visible");
    }
  }

  for (const [selector, lines] of titleClamps) {
    assertDeclaration(
      cssRule(previewCss, selector),
      "-webkit-line-clamp",
      lines,
    );
  }

  for (const [selector, lines] of subtitleClamps) {
    for (const css of [publicCss, previewCss]) {
      assertDeclaration(
        cssRule(css, selector),
        "-webkit-line-clamp",
        lines,
      );
    }
  }

  const publicTitleRule = cssRule(
    publicCss,
    ".composition-interpretive-title",
  );

  assertDeclaration(publicTitleRule, "display", "block !important");
  assertDeclaration(publicTitleRule, "overflow", "visible !important");
  assertDeclaration(publicTitleRule, "text-overflow", "clip !important");
  assertDeclaration(publicTitleRule, "-webkit-box-orient", "initial !important");
  assertDeclaration(publicTitleRule, "-webkit-line-clamp", "unset !important");

  assertDeclaration(
    cssRule(previewCss, ".composition-interpretive-title"),
    "text-overflow",
    "ellipsis",
  );

  for (const css of [publicCss, previewCss]) {
    assertDeclaration(
      cssRule(css, ".composition-interpretive-subtitle"),
      "text-overflow",
      "ellipsis",
    );
    assertDeclaration(
      cssRule(css, ".public-beyond-matchday-title"),
      "text-overflow",
      "clip",
    );
    assertDeclaration(
      cssRule(css, ".public-beyond-matchday-lead .public-beyond-matchday-title"),
      "-webkit-line-clamp",
      "unset",
    );
    assertDeclaration(
      cssRule(css, ".public-beyond-matchday-secondary-card .public-beyond-matchday-title"),
      "-webkit-line-clamp",
      "unset",
    );
    assertDeclaration(
      cssRule(css, ".public-beyond-matchday-subtitle"),
      "-webkit-line-clamp",
      "4",
    );
    assertDeclaration(
      cssRule(
        css,
        ".public-beyond-matchday-secondary-card[data-secondary-presentation=\"image\"] .public-beyond-matchday-subtitle",
      ),
      "-webkit-line-clamp",
      "2",
    );
  }
});

test("os dois destaques têm entradas e os três complementares distribuem o espaço sem alturas fixas", () => {
  for (const markup of [publicMarkup, previewMarkup]) {
    const $ = load(markup);
    const css = cssFrom(markup);
    assert.equal($(".composition-two-leads-left .composition-interpretive-subtitle").length, 2);
    assert.equal($(".composition-two-leads-compact h3").length, 3);
    assert.equal($(".composition-two-leads-compact p").length, 0);
    const secondSubtitle = cssRule(css, ".composition-two-leads-second-featured .composition-interpretive-subtitle");
    assert.doesNotMatch(secondSubtitle, /max-height|line-clamp/);
    const compact = cssRule(css, ".composition-two-leads-compact-column");
    assertDeclaration(compact, "grid-template-rows", "auto minmax(35.2px, 1fr) auto minmax(35.2px, 1fr) auto");
    assert.doesNotMatch(compact, /(?:min-|max-)?height:/);
  }
});

test("o Editorial continua livre e Para Lá equilibra as linhas sem alturas fixas", () => {
  for (const markup of [publicMarkup, previewMarkup]) {
    const $ = load(markup);
    assert.equal($(".composition-interpretive-editorial-body .composition-interpretive-editorial-copy").length, 1);
    assert.equal(
      $(".composition-interpretive-editorial-body .composition-interpretive-editorial-copy").text(),
      editorial.excerpt,
    );
    assert.equal($(".composition-interpretive-editorial-signature").text(), editorial.author);
    const css = cssFrom(markup);
    const editorialBody = cssRule(css, ".composition-interpretive-editorial-body");
    assert.doesNotMatch(editorialBody, /line-clamp|max-height|overflow/);
    const secondaryGrid = cssRule(css, "[data-clean-grid] .public-beyond-matchday-secondary-grid");
    assertDeclaration(secondaryGrid, "grid-auto-rows", "auto");
    assertDeclaration(secondaryGrid, "align-content", "space-between");
    assert.doesNotMatch(secondaryGrid, /(?:min-|max-)?height:/);
    assert.equal($("[data-clean-grid] .public-beyond-matchday-secondary-card h3").length, 4);
    assert.equal($("[data-secondary-presentation='image'] .public-beyond-matchday-subtitle").length, 0);
  }
});
