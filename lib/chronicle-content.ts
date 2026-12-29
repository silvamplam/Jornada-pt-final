import { editorialImagePreviewUrl } from "./editorial-image-preview";
import { vsportsEmbedUrl } from "./public-video-embed";

export type ChronicleBlock =
  | { kind: "text" | "heading"; text: string }
  | { kind: "photo"; text: string; src: string }
  | { kind: "clip"; text: string; src: string; id: string };

// Accept the provider's shared link or player URL, never iframe HTML.
// Signed VOD links and catalogue slugs can refer to the very same clip.
export function chronicleClip(value: string) {
  try {
    const url = new URL(value.startsWith("//") ? "https:" + value : value);
    if (url.protocol !== "https:" || url.port || url.username || url.password ||
      !["vsports.pt", "www.vsports.pt", "ligaportugal.vsports.pt"].includes(url.hostname)) return null;
    const signed = /^\/(?:vod|embd)\/(\d+)\/m\/\d+\/vsports\/[a-f0-9]{32}$/i.exec(url.pathname);
    if (signed) {
      const path = url.pathname.replace(/^\/vod\//, "/embd/");
      return {id: signed[1], src: "https://vsports.pt" + path + "?autostart=false"};
    }
    const slug = /^\/(?:liga|vsports)\/(?:vod|embd)\/([a-z0-9-]+)-(\d+)$/i.exec(url.pathname);
    if (!slug || /(?:^|-)(?:resumos?|highlights?)(?:-|$)/i.test(slug[1])) return null;
    const src = vsportsEmbedUrl("https://vsports.pt" + url.pathname.replace("/vod/", "/embd/"));
    return src ? {id: slug[2], src: src + "?autostart=false"} : null;
  } catch {
    return null;
  }
}

// A clip never depends on a summary being available. Keep the two separate
// even when the editor pasted a signed URL with an opaque video ID.
export function canShowClip(
  block: {id: string}, slug: string, links: Record<string, string>,
  games: readonly {id: string; status: string | null}[],
  summaries: ReadonlyMap<string, {embedUrl: string}>, competition?: string | null,
) {
  if (competition !== "liga-portugal") return false;
  const href = "/noticias/" + encodeURIComponent(slug);
  const ids = Object.keys(links).filter(id => links[id] === href);
  if (ids.length !== 1 || !games.some(g => g.id === ids[0] && g.status === "finished")) return false;
  for (const {embedUrl} of summaries.values()) {
    const playerId = /\/embd\/(?:[a-z0-9-]+-)?(\d+)(?:\/|\?|#|$)/i.exec(embedUrl)?.[1];
    if (block.id === playerId) return false;
  }
  return true;
}

// Reuse the upload service's exact origin and immutable object-key checks.
// No remote lookup, third-party hotlinks, pasted HTML or embed code.
export function validBodyPhoto(src: string, origin = process.env.NEXT_PUBLIC_SUPABASE_URL) {
  return editorialImagePreviewUrl(src, 640, origin) !== src;
}

export function chronicleBlocks(paragraphs: string[], cover?: string | null, origin = process.env.NEXT_PUBLIC_SUPABASE_URL) {
  const blocks: ChronicleBlock[] = [];
  const seen = new Set([cover?.trim()]);
  const clips = new Set<string>();
  for (const p of paragraphs) {
    if (p === "[Resumo VSPORTS]") continue;
    if (p.startsWith("@[") && p.includes("](")) {
      const item = /^@\[([^\n]+)\]\(([^\s()]+)\)$/u.exec(p);
      const text = item?.[1].trim();
      const clip = item && chronicleClip(item[2]);
      if (!text || text.length > 170 || !clip || clips.has(clip.id)) continue;
      clips.add(clip.id);
      blocks.push({kind: "clip", text, ...clip});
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
