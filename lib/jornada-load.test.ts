import test from "node:test";
import assert from "node:assert/strict";
import { monitorLiga, shouldDefer } from "./jornada-load.server";
import { reconcileAfterLiga } from "./jornada-classification.server";

test("uma só reconciliação em seis controlos normais e reconciliação no fecho", async () => {
  const calls: string[] = [];
  const send = async (path: string) => calls.push(path);
  const result = { consideredCount: 2, chronicles: 0, bodies: { changed: 1 }, clocks: 1, confirmed: 2 };
  for (let i=0; i<6; i++) await reconcileAfterLiga(i*30000, result, send);
  assert.deepEqual(calls, ["rpc/liga_flush_classifications_v1"]);
  await reconcileAfterLiga(180000, { ...result, consideredCount: 0 }, send);
  await reconcileAfterLiga(180000, { ...result, domesticCount: 0 }, send);
  assert.equal(calls.length, 1);
  await reconcileAfterLiga(60000, { ...result, chronicles: 1 }, send);
  assert.equal(calls.length, 2);
  await reconcileAfterLiga(60000, { ...result, chronicles: 1 }, async () => { throw Error("rollback"); });
});

test("dois atrasos seguidos adiam acessórios. O marcador continua e uma escrita falhada não se repete", async t => {
  let n = 0, now = Date.now();
  t.mock.method(Date, "now", () => now);
  const api = monitorLiga(async path => {
    n++;
    now += 1900;
    if (path === "failure") throw Error("57014");
    return [];
  });
  const post = { method: "POST" };
  await api.write("rpc/liga_desk_fixtures_v4", post);
  assert.equal(api.paused(), false);
  await api.write("rpc/liga_write_body_v1", post);
  assert.equal(api.paused(), true);
  assert.equal(await shouldDefer(), true);
  await api.write("matches", post);
  await assert.rejects(api.write("failure", post), /57014/);
  assert.equal(n,4);
  now += 90_001;
  assert.equal(await shouldDefer(), false);
});
