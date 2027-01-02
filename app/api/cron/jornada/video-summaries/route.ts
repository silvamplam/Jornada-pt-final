import { waitUntil } from "@vercel/functions";
import { reconcileAfterLiga } from "@/lib/jornada-classification.server";
import { validTvSelection } from "@/lib/coverage-tv";
import { syncCoverageTv } from "@/lib/coverage-tv.server";
import { after, NextResponse } from "next/server";

import { syncRelevantMatchVideoSummaries } from "@/lib/match-video-summary-sync.server";
import { writeSupabaseAdminReturning } from "@/lib/supabase";

export const maxDuration = 300;
export const preferredRegion = "dub1";

type AuthorizationRow = Readonly<{ authorized: boolean }>;

function objectValue(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

async function authorized(payload: Record<string, unknown> | null): Promise<boolean | null> {
  const token = typeof payload?.token === "string" ? payload.token.trim() : "";
  if (!/^[0-9a-f]{64}$/.test(token)) return false;

  try {
    const rows = await writeSupabaseAdminReturning<AuthorizationRow>(
      "rpc/match_video_summary_consume_automation_token_v1",
      { method: "POST", body: JSON.stringify({ p_token: token }) },
    );
    return rows.length === 1 && rows[0]?.authorized === true;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const payload = objectValue(await request.json().catch(() => null));
  const allowed = await authorized(payload);
  if (allowed === null) {
    return NextResponse.json({ ok: false, code: "authorization_unavailable" }, { status: 503 });
  }
  if (!allowed) {
    return NextResponse.json({ ok: false, code: "unauthorized" }, { status: 401 });
  }

  const hours = payload?.television;
  const targets = payload?.televisionMatches;
  // A malformed club notification must never become a full refresh or live run.
  if (targets !== undefined && (hours !== 72 || payload?.games !== false || !validTvSelection(targets))) {
    return NextResponse.json({ok:false, code:"invalid_tv_selection"}, {status:400});
  }
  if (hours === 3 || hours === 24 || hours === 72) {
    if (payload?.games === false) {
      const updated = await syncCoverageTv(hours,targets);
      return NextResponse.json({ok:updated !== null, updated}, {status:updated === null ? 503 : 200});
    }
    // Let scores finish first when the two checks coincide.
    after(async () => { await syncCoverageTv(hours); });
  }
  const started = Date.now();
  const result = await syncRelevantMatchVideoSummaries();
  // Independent request, after all live score and editorial work. Never retry a write.
  waitUntil(reconcileAfterLiga(started, result, writeSupabaseAdminReturning));
  return NextResponse.json({ ok: true, ...result });
}
