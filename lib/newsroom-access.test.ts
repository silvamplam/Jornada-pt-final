import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { createAdminSession, verifyAdminSession, ADMIN_SESSION_COOKIE, ADMIN_SESSION_MAX_AGE_SECONDS } from "./admin-session";
import { ACCESS_SECONDS, PAIR_SECONDS, PAIR_COOKIE, pairingCode, type Grant } from "./newsroom-access";
import { middleware } from "../middleware";
import { POST as link } from "../app/api/redacao/ligar/route";
import { POST as control } from "../app/api/admin/acesso-redacao/route";
import { POST as logout } from "../app/api/admin/logout/route";

const origin = "https://jornada.test.invalid";
const linkPath = "/api/redacao/ligar";
const ownerPath = "/api/admin/acesso-redacao";
const adminCookie = (value: string) => ADMIN_SESSION_COOKIE + "=" + value;
const post = (path: string, cookie: string, data: Record<string, string>, from = origin) =>
  new NextRequest(origin + path, { method: "POST", headers: { cookie, origin: from }, body: new URLSearchParams(data) });

test("ligação de um único navegador da Redação", async t => {
  const env = process.env;
  const previous = globalThis.fetch;
  const clock = Date.now;
  const now = clock();
  process.env = { ...env, ADMIN_PASSWORD: "synthetic", VERCEL_ENV: "production",
    NEXT_PUBLIC_SUPABASE_URL: "https://db.test.invalid", SUPABASE_SERVICE_ROLE_KEY: "test-key-not-for-production" };
  let grant: Grant | null = null;
  let requests = 0;
  let offline = false;
  globalThis.fetch = async (url, init) => {
    requests++;
    assert.ok(String(url).startsWith("https://db.test.invalid/rest/v1/newsroom_browser_access"));
    assert.equal(init?.cache, "no-store");
    if (offline) throw new Error("offline");
    if (init?.method === "POST") {
      const row = JSON.parse(String(init.body));
      assert.deepEqual(Object.keys(row), ["device_id"]);
      assert.match(row.device_id, /^[0-9a-f]{32}$/);
      if (grant) return new Response(null, { status: 409 });
      grant = { device_id: row.device_id, granted_at: new Date(now).toISOString() };
      return new Response(null, { status: 201 });
    }
    if (init?.method === "PATCH") {
      if (!grant || !String(url).includes("device_id=eq." + grant.device_id)) return Response.json([]);
      const prior = grant;
      grant = null;
      return Response.json([prior]);
    }
    return Response.json(grant ? [grant] : []);
  };
  Date.now = () => now;
  try {
    const owner = await createAdminSession();
    const start = () => link(post(linkPath, "", { action: "start" }));
    const first = (await start()).cookies.get(PAIR_COOKIE)!;
    const second = (await start()).cookies.get(PAIR_COOKIE)!;
    assert.ok(first.httpOnly && first.secure && first.maxAge === PAIR_SECONDS);
    assert.notEqual(first.value, second.value);
    const code = (await pairingCode(first.value))!;
    const approve = (session: string, value = code, from = origin) =>
      control(post(ownerPath, adminCookie(session), { action: "approve", code: value }, from));
    const activate = (token: string) => link(post(linkPath, PAIR_COOKIE + "=" + token, { action: "activate" }));
    await t.test("a senha normal mantém oito horas, nenhum código dá acesso por si", async () => {
      assert.equal(ADMIN_SESSION_MAX_AGE_SECONDS, 28800);
      assert.equal(await verifyAdminSession(owner), true);
      assert.equal(await verifyAdminSession(code), false);
      assert.equal(await verifyAdminSession("r1." + first.value), false);
      assert.equal((await approve("")).status, 403);
      assert.equal((await approve(owner, code, "https://foreign.invalid")).status, 403);
      assert.equal((await approve(owner, code.slice(0,-1) + "z")).headers.get("location"), "/admin/acesso-redacao?estado=invalido");
      assert.equal(requests, 0);
      assert.equal((await activate(first.value)).cookies.has(ADMIN_SESSION_COOKIE), false);
    });
    await t.test("código expirado e ambiente de pré-visualização recusados", async () => {
      Date.now = () => now + (PAIR_SECONDS + 1) * 1000;
      assert.match((await approve(owner)).headers.get("location")!, /invalido/);
      assert.equal(await pairingCode(first.value), null);
      Date.now = () => now;
      process.env.VERCEL_ENV = "preview";
      assert.equal((await start()).status, 403);
      process.env.VERCEL_ENV = "production";
    });
    assert.match((await approve(owner)).headers.get("location")!, /autorizado/);
    const access = (await activate(first.value)).cookies.get(ADMIN_SESSION_COOKIE)!;
    assert.ok(access.httpOnly && access.secure && access.sameSite === "lax");
    assert.equal(access.maxAge, ACCESS_SECONDS);
    assert.equal((await activate(second.value)).cookies.has(ADMIN_SESSION_COOKIE), false);
    assert.equal((await activate(code)).cookies.has(ADMIN_SESSION_COOKIE), false);
    const device = adminCookie(access.value);
    const get = (path: string) => middleware(new NextRequest(origin + path, { headers: { cookie: device } }));
    await t.test("acesso ao backoffice inteiro, sem gestão da própria autorização", async () => {
      Date.now = () => now + 86400 * 1000;
      assert.equal(await verifyAdminSession(owner), false);
      for (const path of ["/admin", "/admin/clubes", "/admin/editorial/artigos", "/admin/publicidade", "/admin/editorial/redacao-automatica/mesa"]) {
        assert.equal((await get(path)).headers.get("x-middleware-next"), "1");
      }
      assert.equal((await middleware(post("/api/admin/editorial/images/freeze", device, {}))).status, 200);
      assert.equal((await approve(access.value)).status, 403);
      assert.equal((await get("/admin/acesso-redacao")).status, 403);
      assert.equal((await middleware(post("/api/admin/teams", device, {}, "https://foreign.invalid"))).status, 403);
      Date.now = () => now;
    });
    await t.test("tráfego público, assinatura alterada e sessão expirada não consultam a base", async () => {
      const before = requests;
      await get("/noticias/teste");
      assert.equal(await verifyAdminSession(access.value.slice(0, -2) + "00ff"), false);
      Date.now = () => now + ACCESS_SECONDS * 1000;
      assert.equal(await verifyAdminSession(access.value), false);
      assert.equal(requests, before);
      Date.now = () => now;
      offline = true;
      assert.equal(await verifyAdminSession(access.value), false);
      assert.equal(await verifyAdminSession(owner), true);
      offline = false;
    });
    await t.test("revogação imediata, sem afetar o titular nem reativar a credencial", async () => {
      const revoke = (value: string) => control(post(ownerPath, adminCookie(value), { action: "revoke", device: code.split(".")[1] }));
      assert.equal((await revoke(access.value)).status, 403);
      assert.match((await revoke(owner)).headers.get("location")!, /revogado/);
      assert.equal(await verifyAdminSession(access.value), false);
      assert.equal((await activate(first.value)).cookies.has(ADMIN_SESSION_COOKIE), false);
      assert.equal(await verifyAdminSession(owner), true);
    });
    await t.test("sair encerra também a autorização desse navegador", async () => {
      await approve(owner, (await pairingCode(second.value))!);
      const other = (await activate(second.value)).cookies.get(ADMIN_SESSION_COOKIE)!;
      const response = await logout(post("/api/admin/logout", adminCookie(other.value), {}));
      assert.equal(response.cookies.get(ADMIN_SESSION_COOKIE)?.maxAge, 0);
      assert.equal(await verifyAdminSession(other.value), false);
    });
  } finally {
    Date.now = clock;
    globalThis.fetch = previous;
    process.env = env;
  }
});
