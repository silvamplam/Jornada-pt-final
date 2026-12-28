import { publicReadGuard } from "@/lib/public-read-guard";
import type { Notice } from "@/lib/liga-kickoff";
import type { GoalClip } from "@/lib/liga-goal-clips";
import type { PublishedCopy } from "@/lib/liga-match-copy";
import { NextResponse } from "next/server";
import { parsePublicMatchStripMatchIds } from "@/lib/public-match-strip-live-refresh";
import { publicMatchSummariesByMatchId } from "@/lib/public-match-summary-links";
import { vsportsEmbedUrl } from "@/lib/public-video-embed";
import { fetchSupabaseAdminTable, type SupabaseMatchdayRoundupItem } from "@/lib/supabase";

export const preferredRegion = "dub1";

function readRows(ids: string[], signal: AbortSignal) {
    return fetchSupabaseAdminTable<Pick<SupabaseMatchdayRoundupItem,
      "match_id" | "title" | "video_url" | "is_embeddable" | "type" | "status"> & {
        kickoff_notice?:Notice; goal_clips?: GoalClip[]; chronicle: string | null; lineups_at: string | null; report_at: string | null; report_pending: boolean | null;
        photo_at: string | null; photo_stage: string | null;
        heading_at: string | null; body_at: string | null; live_copy: PublishedCopy | null;
      }>(
      "rpc/liga_reader_links_v6?p_ids=" + encodeURIComponent("{" + ids.join(",") + "}"), signal
    );
}

const readGroup = publicReadGuard<Awaited<ReturnType<typeof readRows>>>("summaries", 0);

export async function GET(request: Request) {
  const ids = parsePublicMatchStripMatchIds(new URL(request.url).searchParams.get("ids")).sort();
  if (!ids.length) return NextResponse.json({ summaries: {} });
  try {
    const rows = await readGroup(ids.join(","), signal => readRows(ids, signal)).read;
    const summaries = Object.fromEntries([...publicMatchSummariesByMatchId(rows)]
      .filter(([id, summary]) => ids.includes(id) && vsportsEmbedUrl(summary.embedUrl)));
    const chronicles: Record<string,string> = {};
    const completedReports = new Set<string>();
    const bodyChanges: Record<string,string> = {};
    const goalClips: Record<string,GoalClip[]> = {};
    const headlines: Record<string,PublishedCopy> = {};
    const changes: Record<string,string> = {};
    const phases: Record<string,string> = {};
    const notices: Record<string,Notice> = {};
    for (const row of rows) {
      if (!row.match_id || !ids.includes(row.match_id)) continue;
      if (!summaries[row.match_id] && Array.isArray(row.goal_clips)) goalClips[row.match_id]=row.goal_clips.filter(c=>
        /^\d+$/.test(c.id) && c.embedUrl?.startsWith("https://vsports.pt/liga/embd/golo-")
        && c.embedUrl.endsWith("-"+c.id+"?autostart=false") && !!vsportsEmbedUrl(c.embedUrl));
      if (row.chronicle && !/^[.]{1,2}$|[/?#\\]/.test(row.chronicle)) {
        chronicles[row.match_id] = "/noticias/" + encodeURIComponent(row.chronicle);
        if (row.report_pending === false) completedReports.add(row.match_id);
      }
      if (row.kickoff_notice) notices[row.match_id]=row.kickoff_notice;
      if (row.photo_stage) phases[row.match_id] = row.photo_stage;
      if (row.live_copy && row.heading_at) headlines[row.match_id]=row.live_copy;
      if (row.body_at) bodyChanges[row.match_id] = row.body_at;
      for (const stamp of [row.lineups_at,row.photo_at,row.report_at,row.heading_at]) {
        if (stamp && Date.parse(stamp) > (Date.parse(changes[row.match_id]) || 0)) changes[row.match_id] = stamp;
      }
    }
    return NextResponse.json({ summaries, chronicles, changes, bodyChanges, headlines, goalClips, phases, notices, completedReports: [...completedReports] },
      { headers: { "Cache-Control": Object.keys(headlines).length || Object.keys(notices).length ? "public, max-age=0, s-maxage=12" : "public, max-age=0, s-maxage=35" } });
  } catch {
    return NextResponse.json({ summaries: {} }, { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "15" } });
  }
}
