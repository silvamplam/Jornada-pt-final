import assert from "node:assert/strict";
import test from "node:test";

import { POST } from "../app/api/admin/gestor/route";

test("o gestor recusa formulários antigos e deteta uma mudança entre leitura e gravação", async (t) => {
  const previous = process.env;
  process.env = { ...previous, NEXT_PUBLIC_SUPABASE_URL: "https://gestor.invalid", SUPABASE_SERVICE_ROLE_KEY: "local-test" };
  t.after(() => { process.env = previous; });

  const match = { id: "m", status: "live", live_revision: 5, home_score: 1, away_score: 0 };
  let patches = 0;
  let changedDuringWrite = false;
  t.mock.method(globalThis, "fetch", async (input: string, init: RequestInit) => {
    const url = new URL(input);
    assert.equal(url.host, "gestor.invalid");
    if (init.method !== "PATCH") return Response.json([match]);
    patches++;
    assert.equal(url.searchParams.get("id"), "eq.m");
    assert.equal(url.searchParams.get("live_revision"), "eq.5");
    assert.equal(url.searchParams.get("select"), "id");
    assert.equal(new Headers(init.headers).get("prefer"), "return=representation");
    assert.equal(JSON.parse(String(init.body)).home_score, 0);
    return Response.json(changedDuringWrite ? [] : [{ id: match.id }]);
  });

  async function save(revision?: string) {
    const body = new URLSearchParams({
      action_type: "finish_match", competition_id: "c", season_id: "s", matchday_id: "j",
      match_id: match.id, status: "live", minute: "34", home_score: "0", away_score: "0"
    });
    if (revision !== undefined) body.set("live_revision", revision);
    const response = await POST(new Request("https://local.invalid/api/admin/gestor", { method: "POST", body }));
    return new URL(response.headers.get("location")!, "https://local.invalid").searchParams;
  }

  for (const old of [undefined, "4", "5&other=1"]) {
    assert.equal((await save(old)).get("error"), "match-state-changed");
  }
  assert.equal(patches, 0);
  changedDuringWrite = true;
  assert.equal((await save("5")).get("error"), "match-state-changed");
  changedDuringWrite = false;
  assert.equal((await save("5")).get("created"), "finish_match");
  assert.equal(patches, 2);
});
