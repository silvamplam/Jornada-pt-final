import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { after, test } from "node:test";
import { MESA_WINDOW_SIZE, validMesaIds } from "./newsroom-mesa-window-contract";

const id = (n: number) => "10000000-0000-4000-8000-" + String(n).padStart(12, "0");
const ids = Array.from({ length: 501 }, (_, i) => id(i + 1));
const spec = { view: "new", filter: "all", sourceCode: null } as const;
const origin = "https://mesa.invalid";
const previous = { fetch: globalThis.fetch, url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY };
process.env.NEXT_PUBLIC_SUPABASE_URL = origin;
process.env.SUPABASE_SERVICE_ROLE_KEY = "local-test";
const hooks = registerHooks({
  resolve(name, context, next) {
    return next(name === "server-only" ? "node:module" : name, context);
  },
});
after(() => {
  hooks.deregister();
  globalThis.fetch = previous.fetch;
  if (previous.url === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  else process.env.NEXT_PUBLIC_SUPABASE_URL = previous.url;
  if (previous.key === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  else process.env.SUPABASE_SERVICE_ROLE_KEY = previous.key;
});

function mockRead(read: (rpc: string, args: Record<string, unknown>) => unknown) {
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.origin, origin);
    assert.equal(init?.method, "POST");
    return Response.json(read(url.pathname.split("/").pop()!, JSON.parse(String(init.body))));
  };
}

test("a ordem do índice não depende da chegada de novas fontes entre lotes", async () => {
  const { readMesaIndex } = await import("./newsroom-mesa-window");
  const current = [...ids];
  let reads = 0;
  mockRead((rpc) => {
    reads++;
    assert.equal(rpc, "newsroom_mesa_index_v2");
    return [{ totals: [["new", null, current.length]], entries: current.map(key => [key, null]) }];
  });
  const result = await readMesaIndex(spec, "");
  current.unshift(id(502));
  const collected = [];
  for (let i = 0; i < result.ids.length; i += MESA_WINDOW_SIZE) {
    collected.push(...result.ids.slice(i, i + MESA_WINDOW_SIZE));
  }
  assert.equal(reads, 1);
  assert.deepEqual(collected, ids);
  assert.equal(result.counts.new.total, 501);
  assert.equal((await readMesaIndex(spec, "")).ids[0], id(502));
});

test("pesquisa sem resultados não lê detalhes e a pesquisa no texto conserva a ordem da Mesa", async () => {
  const { loadMesaPageReadModel } = await import("./newsroom-mesa-page-read-model");
  const { readMesaIndex } = await import("./newsroom-mesa-window");
  const calls: string[] = [];
  mockRead((name, args) => {
    calls.push(name);
    if (name === "newsroom_mesa_index_v2") return [{ totals: [["new", null, ids.length]], entries: ids.map(key => [key, null]) }];
    assert.equal(name, "newsroom_mesa_search_v2");
    assert.deepEqual(args.p_ids, ids);
    const matches = args.p_term === "famalicao" ? [id(421), id(12)].map(key => ({
      id: key, source_code: "record", normalized_url: "https://record.invalid/" + key,
      title: "Notícia", subtitle: null, summary: null, plain_text: "Venceu o Famalicão", published_at: "2026-12-24T11:00:00Z",
    })) : [];
    return [{ matches }];
  });
  const empty = await loadMesaPageReadModel({ lifecycle: "new", classification: { mode: "all" }, sourceCode: null,
    pagination: { offset: 0, limit: 24 }, progressive: { query: "Inexistente" } });
  assert.equal(empty.ok, true);
  assert.deepEqual(empty.value.sources, []);
  assert.deepEqual(calls, ["newsroom_mesa_index_v2", "newsroom_mesa_search_v2"]);
  assert.deepEqual((await readMesaIndex(spec, "Famalicão")).ids, [id(12), id(421)]);
});

test("arquivo admite fontes posteriores à centésima e pede no máximo cem fichas por lote", async () => {
  const { loadMesaArchiveReadModel, readMesaArchiveBatch } = await import("./newsroom-mesa-archive-read-model");
  const reads: string[][] = [];
  mockRead((name, args) => {
    if (name === "newsroom_mesa_index_v2") return [{ totals: [["archive", null, ids.length]], entries: ids.map(key => [key, null]) }];
    assert.equal(name, "newsroom_mesa_archive_rows_v2");
    const keys = args.p_ids as string[];
    reads.push(keys);
    return [...keys].reverse().map(key => ({ id: key, source_code: "record", decision: "seen",
      classification_key: null, first_detected_at: "2026-12-21T11:00:00Z", snapshot_id: id(900) }));
  });
  const result = await loadMesaArchiveReadModel({ sourceCode: null, classification: { mode: "all" }, query: "" });
  assert.equal(result.ok, true);
  assert.equal(result.value.total, ids.length);
  assert.deepEqual(result.value.sources.map(r => r.newsroomArticleId), ids.slice(0, 100));
  const archive = { ...spec, view: "archive" as const };
  assert.deepEqual((await readMesaArchiveBatch(archive, ids.slice(500))).map(x => x.newsroomArticleId), [id(501)]);
  await assert.rejects(readMesaArchiveBatch(archive, ids.slice(0, 101)));
  await assert.rejects(readMesaArchiveBatch(archive, [id(1), id(1)]));
  assert.equal(validMesaIds(["invalido"]), false);
  assert.deepEqual(reads, [ids.slice(0, 100), [id(501)]]);
});

test("as funções da Mesa são só de leitura e a pesquisa considera exclusivamente a versão mais recente", () => {
  const sql = readFileSync("supabase/migrations/20261226023130_newsroom_mesa_progressive_reads_v2.sql", "utf8");
  assert.doesNotMatch(sql, /\b(insert into|update|delete from|alter table|truncate)\b/i);
  assert.equal(sql.match(/stable security invoker set search_path = ''/g)?.length, 3);
  assert.equal(sql.match(/from public, anon, authenticated;/g)?.length, 3);
  assert.equal(sql.match(/to service_role;/g)?.length, 3);
  assert.match(sql, /newsroom_mesa_source_candidates_v1/);
  assert.match(sql, /order by s\.extracted_at desc, s\.created_at desc, s\.id desc limit 1/);
  assert.match(sql, /s\.id = r\.reviewed_snapshot_id/);
});
