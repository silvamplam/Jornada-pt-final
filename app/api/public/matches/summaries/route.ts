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
      "match_id" | "title" | "video_url" | "is_embeddable" | "type" | "status">>(
      "matchday_roundup_items?select=match_id,title,video_url,is_embeddable,type,status"
      + "&status=eq.published&type=in.(video,resumo)&is_embeddable=is.true&match_id=in.(" + ids.join(",") + ")"
    );
    const summaries = Object.fromEntries([...publicMatchSummariesByMatchId(rows)]
      .filter(([id, summary]) => ids.includes(id) && vsportsEmbedUrl(summary.embedUrl)));
    return NextResponse.json({ summaries }, { headers: { "Cache-Control": "public, max-age=0, s-maxage=25" } });
  } catch {
    return NextResponse.json({ summaries: {} }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
