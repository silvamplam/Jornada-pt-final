import { vsportsEmbedUrl, youtubeVideoId } from "./public-video-embed";

export type PublicMatchSummary = Readonly<{
  embedUrl: string;
  title: string;
}>;

type MatchSummaryRow = Readonly<{
  match_id?: string | null;
  title: string | null;
  video_url: string | null;
  type: string;
  status: string;
  is_embeddable?: boolean | null;
}>;

function summaryEmbedUrl(source: string | null) {
  const vsports = vsportsEmbedUrl(source);
  if (vsports) return vsports;
  if (!source || !/^https?:\/\//i.test(source.trim())) return null;
  const id = youtubeVideoId(source);
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? `https://www.youtube.com/embed/${id}` : null;
}

export function publicMatchSummariesByMatchId(rows: readonly MatchSummaryRow[]): Map<string, PublicMatchSummary> {
  const summaries = new Map<string, PublicMatchSummary>();
  const ambiguous = new Set<string>();
  for (const row of rows) {
    const matchId = row.match_id?.trim();
    const isVideoSummary = row.type === "video" || row.type === "resumo";
    if (!matchId || row.status !== "published" || !isVideoSummary || row.is_embeddable !== true) continue;
    if (ambiguous.has(matchId)) continue;
    const embedUrl = summaryEmbedUrl(row.video_url);
    if (!embedUrl) continue;

    const previous = summaries.get(matchId);
    if (!previous) {
      summaries.set(matchId, { embedUrl, title: row.title?.trim() || "Resumo do jogo" });
    } else if (previous.embedUrl !== embedUrl) {
      summaries.delete(matchId);
      ambiguous.add(matchId);
    }
  }
  return summaries;
}
