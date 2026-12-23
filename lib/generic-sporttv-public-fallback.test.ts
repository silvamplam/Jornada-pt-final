import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

import {
  getPublicBroadcastMatchMetaScale,
  isSportTvBroadcastChannel,
  publicBroadcastChannelDisplayName,
  resolveBroadcastChannelLogoPresentation,
} from "@/lib/public-broadcast-channel-logo";

test("Sport TV tem símbolo próprio, mesmo quando o catálogo contém o canal 1 ou está vazio", () => {
  const numberedLogo = "https://cdn.example.test/canal-1.svg";
  const logoUrl = "/brand/broadcast/sport-tv-b7641227af19.svg";
  const original = readFileSync(path.join(process.cwd(),"public",logoUrl),"utf8");
  assert.match(original, /<svg [^>]+viewBox="0 0 151\.123 30\.7611"/);
  assert.doesNotMatch(original, /<script|<image|href=|onload=/i);
  for (const name of ["SportTV", "Sport TV", "SPORT.TV"]) {
    assert.equal(publicBroadcastChannelDisplayName(name), "Sport TV");
    assert.equal(isSportTvBroadcastChannel(name), true);
    for (const logo of [null, numberedLogo]) {
      assert.deepEqual(
        resolveBroadcastChannelLogoPresentation(name, logo),
        { kind: "image", name: "Sport TV", logoUrl, opticalScale: 1.14, contrastMode: "light-logo", slotMinWidth: 64 },
      );
      assert.equal(getPublicBroadcastMatchMetaScale(name), 0.79);
    }
  }
});

test("canais específicos mantêm o seu nome e logótipo e o canal por definir fica vazio", () => {
  for (const name of ["Sport TV 1", "Sport TV 2", "Sport TV+"]) {
    const logo = "https://cdn.example.test/canal.svg";
    const presentation = resolveBroadcastChannelLogoPresentation(name, logo);
    assert.equal(presentation.kind, "image");
    if (presentation.kind === "image") {
      assert.equal(presentation.name, name);
      assert.equal(presentation.logoUrl, logo);
    }
  }
  assert.equal(publicBroadcastChannelDisplayName("BTV"), "BTV");
  assert.deepEqual(
    resolveBroadcastChannelLogoPresentation(null, "https://cdn.example.test/canal.svg"),
    { kind: "hidden" },
  );
});

test("backfill guarda SportTV genérico e fica limitado à Jornada 09 da Liga 2026/27", () => {
  const migration = readFileSync(path.join(
    process.cwd(),
    "supabase/migrations/20261017131500_generic_sporttv_public_fallback.sql",
  ), "utf8");

  assert.match(migration, /values\s*\(\s*'SportTV'/i);
  assert.doesNotMatch(migration, /set\s+broadcast_channel_id\s*=\s*[^;]*Sport TV 1/i);
  assert.match(migration, /competition\.slug\s*=\s*'liga-portugal'/i);
  assert.match(migration, /season\.label\s*=\s*'2026\/27'/i);
  assert.match(migration, /matchday\.number\s*=\s*9/i);
  assert.match(migration, /match_row\.broadcast_channel_id\s+is\s+null/i);
  assert.match(migration, /lower\(coalesce\(match_row\.status,\s*''\)\)\s*=\s*'scheduled'/i);
});
