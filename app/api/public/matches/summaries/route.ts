import { NextResponse } from "next/server";
import { parsePublicMatchStripMatchIds } from "@/lib/public-match-strip-live-refresh";
import { publicMatchSummariesByMatchId } from "@/lib/public-match-summary-links";
import { vsportsEmbedUrl } from "@/lib/public-video-embed";
import { fetchSupabaseAdminTable, type SupabaseMatchdayRoundupItem } from "@/lib/supabase";

export const preferredRegion = "dub1";

export async function GET(request: Request) {
  const ids = parsePublicMatchStripMatchIds(new URL(request.url).searchParams.get("ids")).sort();
  if (!ids.length) return NextResponse.json({ summaries: {} });
  try {
    const rows = await fetchSupabaseAdminTable<Pick<SupabaseMatchdayRoundupItem,
      "match_id" | "title" | "video_url" | "is_embeddable" | "type" | "status"> & {
        chronicle: string | null; lineups_at: string | null; report_at: string | null;
        photo_at: string | null; photo_stage: string | null;
      }>(
      "rpc/liga_reader_links_v2?p_ids=" + encodeURIComponent("{" + ids.join(",") + "}")
    );
    const summaries = Object.fromEntries([...publicMatchSummariesByMatchId(rows)]
      .filter(([id, summary]) => ids.includes(id) && vsportsEmbedUrl(summary.embedUrl)));
    const chronicles: Record<string,string> = {};
    const changes: Record<string,string> = {};
    const phases: Record<string,string> = {};
    for (const row of rows) {
      if (!row.match_id || !ids.includes(row.match_id)) continue;
      if (row.chronicle && !/^[.]{1,2}$|[/?#\\]/.test(row.chronicle)) {
        chronicles[row.match_id] = "/noticias/" + encodeURIComponent(row.chronicle);
      }
      if (row.photo_stage) phases[row.match_id] = row.photo_stage;
      for (const stamp of [row.lineups_at,row.photo_at,row.report_at]) {
        if (stamp && Date.parse(stamp) > (Date.parse(changes[row.match_id]) || 0)) changes[row.match_id] = stamp;
      }
    }
    return NextResponse.json({ summaries, chronicles, changes, phases },
      { headers: { "Cache-Control": "public, max-age=0, s-maxage=35" } });
  } catch {
    return NextResponse.json({ summaries: {} }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
