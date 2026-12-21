import { nextDataCacheFixture } from "./__fixtures__/public-matchday-structure/next-cache";
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { articleContextFixture, fixtureArticle, withArticleContextTransport } from "./__fixtures__/public-article-matchday-context/transport";
import { createPublicMatchdayStructuralReaders } from "./public-matchday-structural-context";
import { readPublicArticleMatchdayContext } from "./public-article-matchday-context";
import { getPublicCompetitionMenu } from "./public-competition-menu";
import { readClassificationMatches } from "./public-classification-matches";
import { readVersionedRpc } from "./supabase-versioned-read";
import { getAdminSeasonParticipants } from "./supabase";
import {
  readAdvertisement, readPrimarySideAdvertisement, readHorizontalAdvertisement,
  PRIMARY_SIDE_ADVERTISING_SLOT_KEY as side, HORIZONTAL_ADVERTISING_SLOT_KEY as horizontal,
} from "./site-advertising";

const id = (n: number) => "10000000-0000-4000-8000-" + String(n).padStart(12, "0");
const stamp = (n: number) => n.toString(16).padStart(32, "0");

test("news and menu share one fresh catalogue and reuse metadata, never scores", async () => {
  const data = articleContextFixture(), cache = nextDataCacheFixture();
  const render = () => cache.request(async () => {
    const structure = createPublicMatchdayStructuralReaders();
    return Promise.all([readPublicArticleMatchdayContext(fixtureArticle, structure.article), getPublicCompetitionMenu(structure.menu)]);
  });
  await withArticleContextTransport(data, async calls => {
    const baseline = await Promise.all([readPublicArticleMatchdayContext(fixtureArticle), getPublicCompetitionMenu()]);
    const original = calls.splice(0).length;
    assert.deepEqual(await render(), baseline);
    assert.equal(calls.length, original - 1);
    calls.splice(0);
    data.matches[1].home_score = 5;
    const [context] = await render();
    assert.equal(context?.matchesForMatchday.find(m => m.id === "match-b")?.home_score, 5);
    assert.equal(calls.length, original - 5);
    assert.deepEqual(calls.map(c => c.table).sort(),
      ["competitions", "matchdays", "matchdays", "matches", "season_teams", "seasons"]);
    data.competitions[0].is_active = false;
    assert.equal((await render())[0], null);
  });
});

test("advertising caches disabled slots separately, never errors or the editor's reads", async () => {
  const data = articleContextFixture(), cache = nextDataCacheFixture();
  data.site_advertising_slots = [{ slot_key: side, is_active: false }, { slot_key: horizontal, is_active: true }];
  let fail = true;
  await withArticleContextTransport(data, async calls => {
    assert.equal((await cache.request(readPrimarySideAdvertisement)).storageReady, false);
    fail = false;
    for (let i = 0; i < 2; i++) {
      assert.equal((await cache.request(readPrimarySideAdvertisement)).advertisement?.isActive, false);
      assert.equal((await cache.request(readHorizontalAdvertisement)).advertisement?.isActive, true);
    }
    assert.equal(calls.length, 3);
    data.site_advertising_slots[0].is_active = true;
    assert.equal((await readAdvertisement(side)).advertisement?.isActive, true);
    assert.equal(calls.length, 4);
    cache.advance(301);
    await cache.request(readPrimarySideAdvertisement);
    assert.equal((await cache.request(readPrimarySideAdvertisement)).advertisement?.isActive, true);
  }, async () => fail ? new Response("failed", { status: 500 }) : undefined);
});

test("manager skips source games and duplicate catalogues, participant editor keeps them", async () => {
  const saved = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "fixture-anon";
  try {
    await withArticleContextTransport(articleContextFixture(), async calls => {
      const full = await getAdminSeasonParticipants();
      assert.ok(full.participants.some(p => p.sourceMatches.length));
      calls.splice(0);
      const reduced = await getAdminSeasonParticipants({ includeSourceMatches: false, catalogue: full });
      assert.deepEqual(calls.map(c => c.table), ["season_teams", "teams"]);
      assert.deepEqual(reduced.participants, full.participants.map(p => ({ ...p, sourceMatches: [] })));
    });
  } finally {
    if (saved === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = saved;
  }
});

test("classification checks every revision and reflects corrections, null scores and day order", async () => {
  let score = 1;
  const read = () => readClassificationMatches(id(1), [id(6), id(4)], () => assert.fail("legacy read"));
  await withArticleContextTransport({}, async calls => {
    const games = await read();
    assert.equal(games[0].matchday_id, id(4));
    assert.equal(games[1].home_score, null);
    games[0].home_score = 99;
    assert.equal((await read())[0].home_score, 1);
    score = 3;
    assert.equal((await read())[0].home_score, 3);
    assert.deepEqual(calls.map(call => call.query.get("p_known")), [null, stamp(1), stamp(1)]);
    assert.ok(calls.every(call => call.cache === "no-store"));
  }, async ({ table, query }) => {
    assert.equal(table, "rpc/read_classification_matches_v1");
    assert.equal(query.get("p_day_ids"), "{" + id(6) + "," + id(4) + "}");
    const revision = stamp(score);
    return Response.json([{ revision, payload: query.get("p_known") === revision ? null : {
      teams: [id(2), id(3)], games: [[1, 0, 1, "2026-10-12", null, "finished", score, 2],
        [0, 1, 0, null, null, "scheduled", null, null]],
    } }]);
  });
});

test("only PGRST202 permits the legacy read. No stale fallback after a timeout, invalid revision or access failure", async () => {
  let response = () => Response.json([{ revision: stamp(7), payload: { title: "headline" } }]);
  await withArticleContextTransport({}, async calls => {
    const path = "rpc/fixture_read?p_day=1";
    assert.ok(await readVersionedRpc(path));
    response = () => Response.json([{ revision: stamp(8), payload: null }]);
    await assert.rejects(readVersionedRpc(path), /Unknown read revision/);
    for (const status of [403, 404, 500, 504]) {
      response = () => Response.json({ code: "other" }, { status });
      await assert.rejects(readVersionedRpc(path));
    }
    response = () => Response.json({ code: "PGRST202" }, { status: 404 });
    assert.equal(await readVersionedRpc(path), undefined);
    const count = calls.length;
    assert.equal(await readVersionedRpc(path), undefined);
    assert.equal(calls.length, count);
  }, async () => response());
});

test("desk tuple columns exactly match the SQL projection, including null positions", () => {
  const source = readFileSync("lib/editorial-matchday-profile-desk.ts", "utf8");
  const sql = readFileSync("supabase/migrations/20261221121025_jornada_public_egress.sql", "utf8");
  const keys = [...source.split("const trackingFields = [")[1].split("] as const")[0].matchAll(/"([a-z_]+)"/g)].map(m => m[1]);
  const projection = sql.split("create function public.read_desk_tracking_v1")[1].split("from public.read_matchday_live_desk_aggregate_tracking")[0];
  assert.equal(keys.length, 35);
  assert.deepEqual(keys, [...projection.matchAll(/\br\.([a-z_]+)/g)].map(m => m[1]));
});
