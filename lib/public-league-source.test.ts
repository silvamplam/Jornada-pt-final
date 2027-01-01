import assert from "node:assert/strict";
import test from "node:test";
import { readLeagueArchive, readLeagueSource } from "./public-league-source.server";
import type { PublicMatchdayPhysicalSnapshot } from "./public-matchday-physical";

const id = "00000001-0000-4000-8000-000000000001";
const season = {
  label: "2026/27", starts_on: null, ends_on: null, is_current: true,
  managed: [{ id, number: 16 }],
};
const past = { ...season, label: "2001/02", starts_on: "2001-08-01", ends_on: "2002-05-30", is_current: false };
const layout: PublicMatchdayPhysicalSnapshot = {
  kind: "physical", authority: "physical", stateToken: "rev",
  opening: { slots: [] }, faixa: { publicTitle: "", slots: [] }, zones: [], blocks: [],
  latest: { mode: "latest_news", destination: { kind: "headline" }, title: "", titleColor: null },
  video: { active: false, roundupHeading: "", highlightSectionTitle: "", highlight: null },
  settings: { headlineTitleColor: null },
};

test("lê só a jornada gerida da época da capa e o respetivo RPC público, com prazo comum", async () => {
  const paths: string[] = [];
  const signals: (AbortSignal | undefined)[] = [];
  const source = await readLeagueSource(async <T>(path: string, signal?: AbortSignal) => {
    paths.push(path);
    signals.push(signal);
    return (paths.length === 1 ? [past, season] : []) as T[];
  }, async (round, deps) => {
    await deps!.fetchTable!(`rpc/read_public_layout_v1?p_matchday_id=${round}`);
    await deps!.fetchTable!("rpc/read_matchday_live_layout_workspace_v22");
    return layout;
  }, AbortSignal.timeout(1500), async () => []);
  assert.equal(source, layout);
  assert.equal(paths.length, 2);
  const query = new URLSearchParams(paths[0].split("?")[1]);
  assert.equal(query.get("competitions.slug"), "eq.liga-portugal");
  assert.equal(query.get("managed.desk.is_managed"), "is.true");
  assert.equal(query.get("managed.limit"), "1");
  assert.match(query.get("select")!, /managed:matchdays\(id,number,/);
  assert.equal(paths[1], `rpc/read_public_layout_v1?p_matchday_id=${id}`);
  assert.ok(signals[0] && signals[0] === signals[1]);
});

test("não procura na histórica quando falta a viva e não aceita uma composição inválida", async () => {
  let calls = 0;
  for (const rows of [[past], [past, { ...season, managed: [] }], []]) {
    assert.equal(await readLeagueSource(async <T>() => rows as T[], async () => {
      calls++;
      return layout;
    }), null);
  }
  assert.equal(calls, 0);
  const read = async <T>() => [season] as T[];
  assert.equal(await readLeagueSource(read, async () => ({ kind: "legacy_candidate" })), null);
  assert.equal(await readLeagueSource(read, async () => ({ kind: "invalid_physical_snapshot", reason: "draft" })), null);
  assert.equal(await readLeagueSource(async () => { throw new Error("sem ligação"); }), null);
});

test("o suplemento termina mesmo que o leitor não responda ao cancelamento", async () => {
  const controller = new AbortController();
  const pending = readLeagueSource(async <T>() => [season] as T[], async () => {
    controller.abort();
    return new Promise<never>(() => {});
  }, controller.signal);
  assert.equal(await pending, null);
});

test("as duas leituras usam a mesma jornada e a segunda só transfere alterações", async () => {
  const prior = { ...process.env };
  try {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://league-archive.test";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "local-test";
    const revision = "a".repeat(32);
    const payload = [["a", "Reforço", "Benfica", null, ["slb"]]];
    const path = "rpc/read_public_league_archive_v1?p_matchday_id=" + id;
    const paths: string[] = [];
    const read = async <T>(url: string, signal?: AbortSignal) => {
      if (url.startsWith("seasons?")) return [season] as T[];
      assert.ok(signal);
      paths.push(url);
      return [{ revision, payload: url === path ? payload : null }] as T[];
    };
    const source = await readLeagueSource(read, async round => {
      assert.equal(round, id);
      return layout;
    });
    assert.deepEqual(source?.archive, payload);
    assert.deepEqual(await readLeagueArchive(id, read), payload);
    assert.deepEqual(paths, [path, path + "&p_known=" + revision]);
    const failed = async <T>(): Promise<T[]> => { throw new Error("offline"); };
    assert.deepEqual(await readLeagueArchive(id, failed), []);
    assert.deepEqual(await readLeagueArchive(id, read, AbortSignal.abort()), []);
    assert.equal(paths.length, 2);
    assert.equal("archive" in layout, false);
  } finally {
    for (const key of ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]) {
      if (prior[key] === undefined) delete process.env[key];
      else process.env[key] = prior[key];
    }
  }
});
