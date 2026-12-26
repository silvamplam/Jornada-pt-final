import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { publicTeamBadgeAsset } from "./public-team-badge-asset";

const origin = "https://fixture.supabase.co";
const base = origin + "/storage/v1/object/public/team-logos/teams/";
const source = base + "fc-porto/fc-porto-2026-af5d903d34e0.png";
const local = "/team-badges/fc-porto-2026-532108977ee2.webp";

test("a cópia só substitui a versão conhecida do emblema no projeto certo", () => {
  assert.equal(publicTeamBadgeAsset(source, null, origin), local);
  assert.equal(publicTeamBadgeAsset(source, null, origin + "/"), local);
  for (const url of [
    source.replace("fixture.", "outro."), source.replace("af5d903d34e0", "0123456789ab"),
    source + "?v=2", source + "#nova", source.replace("team-logos", "outro"), local,
  ]) {
    assert.equal(publicTeamBadgeAsset(url, null, origin), url);
  }
  assert.equal(publicTeamBadgeAsset(source, null, ""), source);
  assert.equal(publicTeamBadgeAsset(source, local, origin), source);
  assert.equal(publicTeamBadgeAsset(source, source, origin), source);
  assert.equal(publicTeamBadgeAsset(source, "/outro.webp", origin), local);
});

test("os 18 emblemas estáticos têm nomes versionados pelo conteúdo", async () => {
  const dir = new URL("../public/team-badges/", import.meta.url);
  const files = await readdir(dir);
  assert.equal(files.filter((file) => !file.includes("-compact-")).length, 18);
  assert.equal(files.filter((file) => file.includes("-compact-")).length, 11);
  for (const file of files) {
    const bytes = await readFile(new URL(file, dir));
    const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 12);
    assert.ok(["png", "webp", "svg"].some(ext => file.endsWith("-" + hash + "." + ext)), file);
  }
});

test("a barra e a classificação partilham a cópia pequena e preservam o original do placard", async () => {
  const small = publicTeamBadgeAsset(source, null, origin, true);
  assert.match(small, /^\/team-badges\/fc-porto-compact-[a-f0-9]{12}\.webp$/);
  assert.equal(publicTeamBadgeAsset(source, small, origin, true), source);
  assert.equal(publicTeamBadgeAsset(source, null, origin, false), local);
  assert.equal(publicTeamBadgeAsset(source + "?v=3", null, origin, true), source + "?v=3");
  const config = await readFile(new URL("./public-team-badge-asset.ts", import.meta.url), "utf8");
  const keys = [...config.matchAll(/\["([^"]+\/[^"]+)", "[^"]+"\]/g)].map((match) => match[1]);
  assert.equal(keys.length, 18);
  const paths = keys.map((key) => publicTeamBadgeAsset(base + key, null, origin, true));
  assert.equal(new Set(paths).size, 18);
  assert.equal(paths.filter((path) => path.includes("-compact-")).length, 11);
  const sizes = await Promise.all(paths.map(async (path) =>
    (await readFile(new URL("../public" + path, import.meta.url))).length));
  assert.ok(sizes.reduce((a, b) => a + b, 0) <= 410_000);
});
