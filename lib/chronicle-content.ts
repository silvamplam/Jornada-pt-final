import { editorialImagePreviewUrl } from "./editorial-image-preview";
import { vsportsEmbedUrl } from "./public-video-embed";
import type { PublicMatchSummary } from "./public-match-summary-links";

export const SUMMARY_MARK = "[Resumo VSPORTS]";

export type ChronicleBlock =
  | { kind: "text" | "heading"; text: string }
  | { kind: "photo"; text: string; src: string }
  | { kind: "summary"; text: string };

// The marker is a request for the card's own published summary, never a URL.
export function chronicleVideo(
  slug: string, links: Record<string, string>, games: readonly {id: string; status: string | null}[],
  summaries: ReadonlyMap<string, PublicMatchSummary>, competition?: string | null,
) {
  if (competition !== "liga-portugal") return null;
  const href = "/noticias/" + encodeURIComponent(slug);
  const ids = Object.keys(links).filter(id => links[id] === href);
  if (ids.length !== 1 || !games.some(g => g.id === ids[0] && g.status === "finished")) return null;
  const summary = summaries.get(ids[0]);
  const embedUrl = vsportsEmbedUrl(summary?.embedUrl);
  return summary && embedUrl ? { title: summary.title, embedUrl } : null;
}

// Reuse the upload service's exact origin and immutable object-key checks.
// No remote lookup, third-party hotlinks, pasted HTML or embed code.
export function validBodyPhoto(src: string, origin = process.env.NEXT_PUBLIC_SUPABASE_URL) {
  return editorialImagePreviewUrl(src, 640, origin) !== src;
}

export function chronicleBlocks(paragraphs: string[], cover?: string | null, origin = process.env.NEXT_PUBLIC_SUPABASE_URL) {
  const blocks: ChronicleBlock[] = [];
  const seen = new Set([cover?.trim()]);
  let video = false;
  for (const p of paragraphs) {
    if (p === SUMMARY_MARK) {
      if (!video) blocks.push({kind: "summary", text: "Resumo VSPORTS"});
      video = true;
    } else if (p.startsWith("## ") && !p.includes("\n")) {
      const text = p.slice(3).trim();
      if (text) blocks.push({kind: "heading", text});
    } else if (p.startsWith("![") && p.includes("](")) {
      const photo = /^!\[([^\n]+)\]\(([^\s()]+)\)$/u.exec(p);
      if (!photo) continue;
      const text = photo[1].trim();
      const src = photo[2];
      if (!text || seen.has(src) || !validBodyPhoto(src, origin)) continue;
      seen.add(src);
      blocks.push({kind: "photo", text, src});
    } else {
      blocks.push({kind: "text", text: p});
    }
  }
  return blocks;
}

// Never split a sentence or overwrite selected copy when inserting a block.
export function insertChronicleBlock(value: string, cursor: number, block: string) {
  const rest = value.slice(cursor);
  const boundary = rest.search(/\n\s*\n/);
  const pos = !value.slice(0, cursor).trim() || /\n\s*$/.test(value.slice(0, cursor))
    ? cursor : boundary === -1 ? value.length : cursor + boundary;
  const before = value.slice(0, pos).trimEnd();
  const after = value.slice(pos).trimStart();
  const start = (before ? before + "\n\n" : "") + block;
  return { body: start + (after ? "\n\n" + after : "\n\n"), cursor: start.length + 2 };
}
