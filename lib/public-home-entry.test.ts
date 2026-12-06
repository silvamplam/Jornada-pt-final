import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { withArticleContextTransport } from "./__fixtures__/public-article-matchday-context/transport";
import { readPublicHomeEntry } from "./public-home-entry";

function season(label: string, current: boolean, managed: number[]) {
  return { label, starts_on: null, ends_on: null, is_current: current, managed: managed.map(number => ({ number })) };
}

test("abre a jornada gerida da época corrente com uma leitura fresca e limitada", async () => {
  let calls = 0;
  const target = await readPublicHomeEntry(async path => {
    calls++;
    const query = new URL(path, "https://fixture.test/").searchParams;
    assert.match(query.get("select") ?? "", /desk:matchday_editorial_desk_control!matchday_editorial_desk_control_matchday_id_fkey!inner\(\)/);
    assert.equal(query.get("competitions.slug"), "eq.liga-portugal");
    assert.equal(query.get("competitions.is_active"), "is.true");
    assert.equal(query.get("managed.desk.is_managed"), "is.true");
    assert.equal(query.get("managed.order"), "number.desc.nullslast");
    assert.equal(query.get("managed.limit"), "1");
    return [season("2030/31", false, [2]), season("2029/30", true, [18])];
  });
  assert.equal(calls, 1);
  assert.equal(target, "/competicoes/liga-portugal/2029-30/jornadas/18");
});

test("sem Mesa na época escolhida, entra pela época mesmo que outra tenha jornadas geridas", async () => {
  const rows = [season("2028/29", true, []), season("2027/28", false, [34])];
  assert.equal(await readPublicHomeEntry(async () => rows), "/competicoes/liga-portugal/2028-29");
});

test("sem época atual, usa a mesma preferência do menu pela janela de calendário", async () => {
  const rows = [season("Anterior", false, [34]), {
    ...season("Em curso", false, [5]), starts_on: "2000-01-01", ends_on: "2100-12-31"
  }];
  assert.equal(await readPublicHomeEntry(async () => rows), "/competicoes/liga-portugal/Em curso/jornadas/5");
});

test("catálogo vazio ou indisponível permite à página usar a entrada anterior", async () => {
  assert.equal(await readPublicHomeEntry(async () => []), null);
  await assert.rejects(readPublicHomeEntry(async () => { throw new Error("temporary"); }), /temporary/);
});

test("a Home real conserva a entrada da época se o pedido rápido falhar e volta à jornada quando recupera", async () => {
  const localRequire = createRequire(import.meta.url);
  const previousCss = localRequire.extensions[".css"];
  localRequire.extensions[".css"] = module => { module.exports = {}; };
  try {
    const home = localRequire("../app/page.tsx").default;
    const current = { ...season("2030/31", true, [17]), id: "season-1", competition_id: "liga" };
    let available = false;
    await withArticleContextTransport({
      competitions: [{ id: "liga", slug: "liga-portugal", name: "Liga Portugal", is_active: true, logo_url: null }],
      seasons: [current],
    }, async calls => {
      await assert.rejects(home(), { digest: "NEXT_REDIRECT;replace;/competicoes/liga-portugal/2030-31;307;" });
      assert.deepEqual(calls.map(call => call.table), ["seasons", "competitions", "seasons"]);
      calls.length = 0;
      available = true;
      await assert.rejects(home(), { digest: "NEXT_REDIRECT;replace;/competicoes/liga-portugal/2030-31/jornadas/17;307;" });
      assert.deepEqual(calls.map(call => [call.table, call.cache]), [["seasons", "no-store"]]);
    }, async call => {
      if (call.query.has("managed.limit")) {
        return available ? Response.json([current]) : new Response("temporary", { status: 503 });
      }
    });
  } finally {
    if (previousCss) localRequire.extensions[".css"] = previousCss;
    else delete localRequire.extensions[".css"];
  }
});
