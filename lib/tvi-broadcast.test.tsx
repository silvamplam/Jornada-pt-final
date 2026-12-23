import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { load } from "cheerio";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { canonicalAgendaChannelKey } from "./matchday-agenda-tv-sync";
import { resolveAgendaChannel } from "./matchday-agenda-tv-channel";
import { getPublicBroadcastMatchMetaScale, resolveBroadcastChannelLogoPresentation } from "./public-broadcast-channel-logo";

Object.assign(globalThis, { React });
const require = createRequire(import.meta.url);
require.extensions[".css"] = (module) => { module.exports = {}; };
const { default: Strip } = require("../components/public/PublicMatchStrip") as typeof import("../components/public/PublicMatchStrip");
const aliases = ["TVI / V+", "TVI/V+", "tvi ou v+", "TVI e V+", "TVI / V+ TVI", "TVI / V Mais", "V+ / TVI", "TVI + V+"];
const channels = new Map(["TVI", "TVI / V+", "V+"].map(name =>
  [canonicalAgendaChannelKey(name), { id: name, name }]));

test("a agenda conserva a indicação conjunta da Liga e a barra apresenta só a TVI", () => {
  assert.equal(channels.size, 3);
  const approved = resolveBroadcastChannelLogoPresentation("TVI", null);
  assert(approved.kind === "image");
  assert.equal(createHash("sha256").update(readFileSync("public" + approved.logoUrl)).digest("hex"),
    "cbde41758fe2d6f3004053168927787f7192eb9f654aee495da8ccece2ca06cc");
  for (const channel of aliases) {
    const result = resolveAgendaChannel({ official: { channel, label: "Liga" }, guides: [], channels, currentChannel: null });
    assert.equal(result.channelId, "TVI / V+");
    assert.equal(result.reportedChannel, channel);
    assert.deepEqual(resolveBroadcastChannelLogoPresentation(channel, null), approved);
    assert.equal(getPublicBroadcastMatchMetaScale(channel), getPublicBroadcastMatchMetaScale("TVI"));
  }
  for (const name of ["V+", "V+ TVI", "TVI Reality", "TVI Ficção", "BTV"]) {
    assert.deepEqual(resolveBroadcastChannelLogoPresentation(name, null), { kind: "fallback", name });
  }
});

test("mesmo símbolo e recorte em todas as barras antes do jogo, em direto e ao intervalo", () => {
  for (const variant of ["clean", "home", "default"] as const) {
    const matches = ["scheduled", "live", "halftime", "finished"].map((status, i) => ({
      id: status, status, scheduled_date: "2027-01-03", kickoff_at: "2027-01-03T15:30:00Z",
      matchdayNumber: 16, homeTeam: { name: "Casa" }, awayTeam: { name: "Fora" },
      home_score: i ? 1 : null, away_score: i ? 0 : null,
      broadcastChannel: { name: aliases[i], logo_url: null },
    }));
    const $ = load(renderToStaticMarkup(<Strip variant={variant} matches={matches} />));
    const cards = $("[data-public-match-card]");
    assert.equal(cards.length, 4);
    for (const i of [0, 1, 2]) {
      const card = cards.eq(i);
      const logo = card.find('svg[data-public-broadcast-logo-visual] image, img[alt="TVI"]');
      assert.equal(logo.length, 1, variant + i);
      assert.equal(logo.attr("href") ?? logo.attr("src"), "/brand/broadcast/tvi-cbde41758fe2.png");
      assert(!card.text().includes("V+"));
    }
    assert.equal(cards.eq(3).find("[data-public-broadcast-logo-visual]").length, 0);
  }
});
