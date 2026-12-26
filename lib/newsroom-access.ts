import { fetchSupabaseAdminTable, getSupabaseServiceConfig, writeSupabaseAdminReturning } from "@/lib/supabase";

export const isNewsroom = (value?: string) => value?.startsWith("r1.") === true;
export const PAIR_COOKIE = "__Host-jornada-redacao-pedido";
export const PAIR_SECONDS = 10 * 60;
export const ACCESS_DAYS = 90;
export const ACCESS_SECONDS = ACCESS_DAYS * 86400;
export const cookieFlags = { path: "/", httpOnly: true, secure: true, sameSite: "lax" } as const;
export const ACCESS_TABLE = "newsroom_browser_access";
export const MAX_GRANTS = 2;
export type Grant = { device_id: string; granted_at: string };
export type OpenGrant = Grant & { slot: number };
export const grantEnd = (grant: Grant) => Date.parse(grant.granted_at) + ACCESS_SECONDS * 1000;

const encoder = new TextEncoder();
const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
const nowSeconds = () => Math.floor(Date.now() / 1000);

export function enabled() {
  return (!process.env.VERCEL_ENV || process.env.VERCEL_ENV === "production") && !!process.env.ADMIN_PASSWORD && !!getSupabaseServiceConfig();
}

export function sameOrigin(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  return request.headers.get("origin") === new URL(request.url).origin
    && (!site || site === "same-origin");
}

// Web Crypto for both Edge and Node. Separate purpose and deployment from admin sessions.
// Pairing codes identify a device but cannot be used as its cookie.
async function mac(value: string) {
  const config = getSupabaseServiceConfig();
  if (!config) throw new Error("newsroom-access-unavailable");
  const key = await crypto.subtle.importKey("raw", encoder.encode(config.serviceRoleKey),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode("jornada:newsroom:v1:" + value))));
}

function equal(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function sign(purpose: "pair" | "access", payload: string) {
  return payload + "." + await mac(purpose + ":" + payload);
}

export async function beginPairing() {
  return sign("pair", nowSeconds() + "." + hex(crypto.getRandomValues(new Uint8Array(32))));
}

async function readCookie(purpose: "pair" | "access", value?: string) {
  if (!value || !enabled() || !/^\d{10}\.[0-9a-f]{64}\.[0-9a-f]{64}$/.test(value)) return null;
  const [stamp, nonce] = value.split(".");
  const age = nowSeconds() - Number(stamp);
  if (age < 0 || age >= (purpose === "pair" ? PAIR_SECONDS : ACCESS_SECONDS)) return null;
  const payload = stamp + "." + nonce;
  if (!equal(value, await sign(purpose, payload))) return null;
  const id = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(payload)))).slice(0, 32);
  return { stamp, payload, id };
}

export async function pairingCode(value?: string) {
  const browser = await readCookie("pair", value);
  if (!browser) return null;
  const code = browser.stamp + "." + browser.id;
  return code + "." + (await mac("approve:" + code)).slice(0, 24);
}

export async function approvedId(code: string) {
  if (!enabled() || !/^\d{10}\.[0-9a-f]{32}\.[0-9a-f]{24}$/.test(code)) return null;
  const [stamp, id, proof] = code.split(".");
  const age = nowSeconds() - Number(stamp);
  if (age < 0 || age >= PAIR_SECONDS) return null;
  return equal(proof, (await mac("approve:" + stamp + "." + id)).slice(0, 24)) ? id : null;
}

// A single, uncached device-specific row for immediate revocation. No lookups for anonymous traffic,
// admin sessions, invalid MACs or public articles.
async function currentGrant(id: string) {
  const rows = await fetchSupabaseAdminTable<Grant>(
    ACCESS_TABLE + "?select=device_id,granted_at&revoked_at=is.null&device_id=eq." + id + "&limit=1"
  );
  return rows[0] ?? null;
}

export async function currentGrants() {
  return fetchSupabaseAdminTable<OpenGrant>(
    ACCESS_TABLE + "?select=device_id,granted_at,slot&revoked_at=is.null&order=slot.asc&limit=" + MAX_GRANTS
  );
}

async function matchesGrant(browser: { id: string; stamp: string }) {
  const grant = await currentGrant(browser.id);
  if (!grant || grant.device_id !== browser.id || !(grantEnd(grant) > Date.now())) return false;
  const delay = Date.parse(grant.granted_at) - Number(browser.stamp) * 1000;
  return delay >= -5000 && delay < PAIR_SECONDS * 1000;
}

export async function activateBrowser(value?: string) {
  const browser = await readCookie("pair", value);
  if (!browser || !await matchesGrant(browser)) return null;
  return {
    value: "r1." + await sign("access", browser.payload),
    maxAge: ACCESS_SECONDS - (nowSeconds() - Number(browser.stamp)),
  };
}

export async function verifiedDevice(value?: string) {
  if (!isNewsroom(value)) return null;
  const browser = await readCookie("access", value?.slice(3));
  if (!browser) return null;
  return await matchesGrant(browser) ? browser.id : null;
}

export async function closeGrant(id: string) {
  if (!/^[0-9a-f]{32}$/.test(id)) return false;
  const rows = await writeSupabaseAdminReturning<Pick<Grant, "device_id">>(
    ACCESS_TABLE + "?select=device_id&device_id=eq." + id + "&revoked_at=is.null",
    { method: "PATCH", body: JSON.stringify({ revoked_at: new Date().toISOString() }) },
  );
  return rows.length === 1;
}
