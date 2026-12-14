import { createHash } from "node:crypto";
import { NextResponse } from "next/server";

import {
  parsePublicMatchStripMatchIds,
  type PublicMatchStripLiveUpdate
} from "@/lib/public-match-strip-live-refresh";
import { fetchSupabaseAdminTable } from "@/lib/supabase";

export const dynamic = "force-dynamic";
export const preferredRegion = "dub1";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };
const MAX_GROUPS = 128;
const SNAPSHOT_MS = 1_800;

async function readScores(ids: string[]) {
  const rows = await fetchSupabaseAdminTable<PublicMatchStripLiveUpdate>(
    "matches?select=id,status,minute,live_started_at,live_base_minute,is_clock_running,home_score,away_score,live_revision" +
    `&id=in.(${ids.join(",")})&limit=${ids.length}`
  );
  const requested = new Set(ids);
  const matches = rows
    .filter((row) => requested.has(row.id.toLowerCase()))
    .sort((a, b) => a.id.localeCompare(b.id));
  const body = JSON.stringify({ matches });
  const etag = 'W/"' + createHash("sha256").update(body).digest("base64url") + '"';
  return { body, etag };
}

// Share the pending read as well as the result. Cache keys never contain cookies
// or client-supplied versions. Each instance has its own bounded fallback cache.
type Snapshot = { expires: number; read: ReturnType<typeof readScores> };
const groups = new Map<string, Snapshot>();

function getSnapshot(ids: string[]) {
  const key = ids.join(",");
  const existing = groups.get(key);
  if (existing && existing.expires > Date.now()) return existing;

  const snapshot = { expires: Date.now() + SNAPSHOT_MS, read: readScores(ids) };
  groups.delete(key);
  if (groups.size >= MAX_GROUPS) groups.delete(groups.keys().next().value!);
  groups.set(key, snapshot);
  snapshot.read.catch(() => {
    if (groups.get(key) === snapshot) groups.delete(key);
  });
  return snapshot;
}

export async function GET(request: Request) {
  const ids = parsePublicMatchStripMatchIds(new URL(request.url).searchParams.get("ids")).sort();
  if (ids.length === 0) {
    return NextResponse.json({ matches: [] }, { headers: NO_STORE });
  }

  try {
    const snapshot = getSnapshot(ids);
    const { body, etag } = await snapshot.read;
    // Edge and origin use one freshness budget. Revalidate the browser copy.
    const ttl = Math.max(0, Math.floor((snapshot.expires - Date.now()) / 1000));
    const headers = {
      "Cache-Control": `public, max-age=0, s-maxage=${ttl}`,
      "Content-Type": "application/json",
      ETag: etag
    };
    if (request.headers.get("if-none-match") === etag) {
      return new NextResponse(null, { status: 304, headers });
    }
    return new NextResponse(body, { headers });
  } catch {
    return NextResponse.json(
      { error: "live-refresh-unavailable" }, { status: 503, headers: NO_STORE }
    );
  }
}
