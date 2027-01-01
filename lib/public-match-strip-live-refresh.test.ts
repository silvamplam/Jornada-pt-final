import assert from "node:assert/strict";
import { GET } from "../app/api/public/matches/live/route";
import test from "node:test";

import {
  PUBLIC_MATCH_STRIP_MAX_MATCH_IDS,
  publicLiveMatchIds,
  PUBLIC_MATCH_STRIP_LIVE_INTERVAL_MS,
  PUBLIC_MATCH_STRIP_REFRESH_INTERVAL_MS,
  mergePublicMatchStripLiveUpdates,
  parsePublicMatchStripMatchIds,
  type PublicMatchStripLiveUpdate
} from "@/lib/public-match-strip-live-refresh";

const firstId = "11111111-1111-4111-8111-111111111111";
const secondId = "22222222-2222-4222-8222-222222222222";

function update(
  id: string,
  overrides: Partial<PublicMatchStripLiveUpdate> = {}
): PublicMatchStripLiveUpdate {
  return {
    id,
    live_revision: 0,
    status: "scheduled",
    minute: null,
    live_started_at: null,
    live_base_minute: null,
    is_clock_running: false,
    home_score: null,
    away_score: null,
    ...overrides
  };
}

test("o relógio local e a leitura em direto têm cadências independentes", () => {
  assert.equal(PUBLIC_MATCH_STRIP_REFRESH_INTERVAL_MS, 15_000);
  assert.equal(PUBLIC_MATCH_STRIP_MAX_MATCH_IDS, 50);
  assert.equal(PUBLIC_MATCH_STRIP_LIVE_INTERVAL_MS, 3_000);
});

test("ids publicos aceitam apenas UUID, removem repetidos e preservam ordem", () => {
  assert.deepEqual(
    parsePublicMatchStripMatchIds(`${firstId},invalid,${secondId},${firstId.toUpperCase()}`),
    [firstId, secondId]
  );
});

test("merge atualiza apenas estado dinamico e preserva dados editoriais", () => {
  const matches = [{
    ...update(firstId),
    scheduled_date: "2026-08-08",
    homeTeam: { name: "Casa" }
  }];

  const merged = mergePublicMatchStripLiveUpdates(matches, [update(firstId, {
    status: "live",
    minute: 31,
    live_revision: 1,
    live_started_at: "2026-08-08T20:31:00.000Z",
    live_base_minute: 30,
    is_clock_running: true,
    home_score: 1,
    away_score: 0
  })]);

  assert.notEqual(merged, matches);
  assert.equal(merged[0].status, "live");
  assert.equal(merged[0].home_score, 1);
  assert.equal(merged[0].scheduled_date, "2026-08-08");
  assert.deepEqual(merged[0].homeTeam, { name: "Casa" });
});

test("merge preserva referências quando a resposta não traz alterações", () => {
  const matches = [update(firstId, { status: "live", minute: 12 })];
  const merged = mergePublicMatchStripLiveUpdates(matches, [update(firstId, {
    status: "live",
    minute: 12
  })]);

  assert.equal(merged, matches);
  assert.equal(merged[0], matches[0]);
});

test("só jogos em curso, ao intervalo ou perto da hora prevista partilham a chave da barra", () => {
  const now = Date.parse("2026-12-14T20:15Z");
  const input = (minutes: number, status = "scheduled") => ({
    ...update(firstId, { status }), kickoff_at: new Date(now + minutes * 60_000).toISOString()
  });
  const halftime = update(secondId, { status: "halftime" });
  assert.equal(publicLiveMatchIds([input(-50, "live"), halftime], now), [firstId, secondId].join(","));
  assert.equal(publicLiveMatchIds([halftime, input(2)], now), [firstId, secondId].join(","));
  assert.equal(publicLiveMatchIds([input(3), input(-200), input(-500, "live"),
    input(-75, "finished"), input(0, "postponed"), update(firstId)], now), "");
});

for (const count of [1, 2, 9]) {
  test(`${count} jogo(s) em simultâneo, lotes desordenados, golo anulado e fim`, () => {
    const initial = Array.from({ length: count }, (_, i) => update(firstId.slice(0, -1) + i, {
      status: "live", live_revision: 10, home_score: 0, away_score: 0
    }));
    const goals: PublicMatchStripLiveUpdate[] = initial.map((row, i) => ({ ...row, home_score: i + 1, live_revision: 11 }));
    const current = mergePublicMatchStripLiveUpdates(initial, [...goals].reverse().concat(initial));
    assert.deepEqual(current, goals);
    assert.equal(mergePublicMatchStripLiveUpdates(current, initial), current);
    assert.equal(mergePublicMatchStripLiveUpdates(current, goals), current);
    const decisions = goals.map((row, i) => i === 0
      ? { ...row, home_score: 0, live_revision: 12 }
      : { ...row, status: "finished", live_revision: 12 });
    const after = mergePublicMatchStripLiveUpdates(current, [...goals, ...decisions]);
    assert.deepEqual(after, decisions);
    assert.equal(mergePublicMatchStripLiveUpdates(after, goals), after);
    assert.equal(mergePublicMatchStripLiveUpdates(after, [
      { ...goals[0], live_revision: undefined }, { ...goals[0], live_revision: 12 },
      { ...goals[0], live_revision: 15, minute: undefined },
      { ...goals[0], live_revision: 16, away_score: null },
      { ...goals[0], live_revision: NaN }, { ...goals[0], id: secondId, live_revision: 17 }
    ]), after);
  });
}

test("uma revisão sem diferença visível também protege o marcador de um golo já anulado", () => {
  const initial = [update(firstId, { status: "live", live_revision: 2, home_score: 0, away_score: 0 })];
  const cancelled = mergePublicMatchStripLiveUpdates(initial, [{ ...initial[0], live_revision: 4 }]);
  assert.equal(cancelled[0].live_revision, 4);
  assert.equal(mergePublicMatchStripLiveUpdates(cancelled, [{ ...initial[0], live_revision: 3, away_score: 1 }]), cancelled);
});

test("reconcilia nova página com dados ao vivo sem perder o texto, a ordem ou um jogo novo", () => {
  const old = [{ ...update(firstId, { status: "live", live_revision: 8, home_score: 2, away_score: 1 }), title: "Antigo" }];
  const props = [{ ...update(secondId), title: "Novo" }, { ...update(firstId, { live_revision: 7 }), title: "Atual" }];
  const after = mergePublicMatchStripLiveUpdates(props, old);
  assert.equal(after[0], props[0]);
  assert.deepEqual(after[1], { ...old[0], title: "Atual" });
});

test("rota agrupa leitores, valida IDs, revalida com 304 e não guarda falhas", async (t) => {
  const previous = process.env;
  process.env = { ...previous, NEXT_PUBLIC_SUPABASE_URL: "https://live-test.invalid", SUPABASE_SERVICE_ROLE_KEY: "local-test" };
  t.after(() => { process.env = previous; });
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  let calls = 0;
  let fail = false;
  const read = (ids: string, etag = "") => GET(new Request("https://local.invalid/api/public/matches/live?ids=" + ids,
    { headers: { "if-none-match": etag } }));
  const rows = [update(firstId), update(secondId)];
  t.mock.method(globalThis, "fetch", async (input: string) => {
    calls++;
    const url = new URL(input);
    assert.equal(url.host, "live-test.invalid");
    assert.equal(url.searchParams.get("select"), "id,status,minute,live_started_at,live_base_minute,is_clock_running,home_score,away_score,live_revision,premier_goals");
    if (fail) return new Response("private failure", { status: 500 });
    return Response.json([...rows].reverse());
  });
  assert.deepEqual(await (await read("invalid")).json(), { matches: [] });
  assert.equal(calls, 0);
  const responses = await Promise.all(Array.from({ length: 100 }, (_, i) =>
    read(i % 2 ? firstId + "," + secondId : secondId + "," + firstId)));
  assert.equal(calls, 1);
  assert.deepEqual(await responses[0].json(), { matches: rows });
  assert.match(responses[0].headers.get("cache-control")!, /public, max-age=0, s-maxage=/);
  const validated = await read(firstId + "," + secondId, responses[0].headers.get("etag")!);
  assert.equal(validated.status, 304);
  assert.equal(await validated.text(), "");
  assert.equal(calls, 1);
  fail = true;
  const failure = await read(firstId);
  assert.equal(failure.status, 503);
  assert.match(failure.headers.get("cache-control")!, /no-store/);
  assert.deepEqual(await failure.json(), { error: "live-refresh-unavailable" });
  fail = false;
  assert.deepEqual(await (await read(firstId)).json(), { matches: [rows[0]] });
  assert.equal(calls, 3);
  now += PUBLIC_MATCH_STRIP_LIVE_INTERVAL_MS;
  rows[0] = update(firstId, { status: "live", live_revision: 3, home_score: 1, away_score: 0 });
  const changed = await read(firstId + "," + secondId, responses[0].headers.get("etag")!);
  assert.equal(changed.status, 200);
  assert.notEqual(changed.headers.get("etag"), responses[0].headers.get("etag"));
  assert.deepEqual(await changed.json(), { matches: rows });
  assert.equal(calls, 4);
});
