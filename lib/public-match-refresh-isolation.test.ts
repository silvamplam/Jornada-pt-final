import assert from "node:assert/strict";
import test from "node:test";
import {
  mergePublicMatchStripLiveUpdates,
  pendingPublicationIds,
  reconcileLiveBatch,
  type PublicMatchStripLiveUpdate
} from "./public-match-strip-live-refresh";

const a = "aaaaaaaa-0000-4000-8000-000000000001";
const b = "bbbbbbbb-0000-4000-8000-000000000002";
const t = Date.parse("2026-12-30T20:31:00Z");
function score(id: string, revision: number, goals: number): PublicMatchStripLiveUpdate {
  return {
    id, live_revision: revision, status: "live", minute: 16,
    live_started_at: null, live_base_minute: 16, is_clock_running: false,
    home_score: goals, away_score: 0
  };
}

test("uma resposta parcial atualiza o jogo válido e preserva a última hora do outro", () => {
  const games = [score(a, 1, 1), score(b, 1, 0)];
  const start = reconcileLiveBatch([a,b], games, new Map(), t);
  const partial = reconcileLiveBatch([a,b], [score(a, 2, 2)], start.confirmed, t + 3000);
  const displayed = mergePublicMatchStripLiveUpdates(games, partial.updates);
  assert.equal(displayed[0].home_score, 2);
  assert.equal(displayed[1], games[1]);
  assert.deepEqual(partial.interrupted, { [b]: t });

  const outage = reconcileLiveBatch([a,b], [], partial.confirmed, t + 6000);
  assert.deepEqual(outage.interrupted, { [a]: t + 3000, [b]: t });
  assert.deepEqual(outage.updates, []);

  const recovered = reconcileLiveBatch([a,b], [score(b, 1, 0), score(a, 3, 1)], outage.confirmed, t + 21000);
  assert.deepEqual(recovered.interrupted, {});
  assert.equal(recovered.confirmed.get(b)?.at, t + 21000);
  assert.equal(mergePublicMatchStripLiveUpdates(displayed, recovered.updates)[0].home_score, 1);
});

test("uma revisão antiga, um jogo estranho e dados incompletos não confirmam resultados", () => {
  const start = reconcileLiveBatch([a,b], [score(a, 4, 2), score(b, 1, 1)], new Map(), t);
  const failed = reconcileLiveBatch([a,b], [
    score(a, 3, 3), { ...score(b, 2, 0), home_score: null }, score("other", 9, 0)
  ], start.confirmed, t + 3000);
  assert.deepEqual(failed.interrupted, { [a]: t, [b]: t });
  assert.deepEqual(failed.updates, []);
  const recovered = reconcileLiveBatch([a,b], [
    score(a.toUpperCase(), 5, 1), score(a, 4, 2)
  ], failed.confirmed, t + 18000);
  assert.deepEqual(recovered.interrupted, { [b]: t });
  assert.equal(recovered.updates.length, 1);
  assert.equal(recovered.updates[0].live_revision, 5);
});

test("a crónica em falta entra no pedido partilhado mesmo se o resumo chegou antes da visita", () => {
  const final = {
    id: a, status: "finished", summary: {}, kickoff_at: new Date(t - 135 * 60000).toISOString()
  };
  const missing = { ...final, chronicleHref: null };
  const published = { ...final, chronicleHref: "/noticias/cronica" };
  assert.equal(pendingPublicationIds([missing], t), a);
  assert.equal(pendingPublicationIds([published], t), "");
  assert.equal(pendingPublicationIds([final], t), "");
  assert.equal(pendingPublicationIds([missing], t, undefined, undefined, undefined, [], new Set([a])), "");
  assert.equal(pendingPublicationIds([missing], t + 165 * 60000), "");
  assert.equal(pendingPublicationIds([missing, { ...published, id: b, summary: null }], t), a + "," + b);
});
