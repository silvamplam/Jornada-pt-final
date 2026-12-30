import { editorialImagePreviewUrl } from "./editorial-image-preview";
import { vsportsEmbedUrl } from "./public-video-embed";
import { normalizeTeamIdentityKey } from "./team-identity-key";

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

type Team = Partial<Record<"name" | "public_name" | "short_name" | "slug" | "code", string | null>>;
type ClipMatch = {
  id: string; status?: string | null; homeTeam?: Team | null; awayTeam?: Team | null;
  home_score?: number | null; away_score?: number | null;
};
const clubs: Record<string, string> = {
  benfica: "benfica", "sl-benfica": "benfica", "sport-lisboa-e-benfica": "benfica", slb: "benfica", ben: "benfica",
  porto: "porto", "fc-porto": "porto", "futebol-clube-do-porto": "porto", fcp: "porto",
  sporting: "sporting", "sporting-cp": "sporting", "sporting-clube-de-portugal": "sporting", scp: "sporting",
};
function clubKey(s: string) {
  const key = normalizeTeamIdentityKey(s);
  return Object.hasOwn(clubs, key) ? clubs[key] : key;
}
function teamKeys(team?: Team | null) {
  const keys = [team?.name, team?.public_name, team?.short_name, team?.slug, team?.code]
    .map(v => clubKey(v ?? "")).filter(Boolean);
  return keys.some(k => /-(?:b|sub-?23)$/.test(k)) ? [] : keys;
}

// Separate post-match pieces have no Crónica link. Require the exact fixture
// in the current edition, including the final score and home/away order.
export function postMatchSection(label?: string | null) {
  const parts = /^(arbitragem|reações)\s*\|\s*(.+?)\s+(\d{1,2})\s*[-–—]\s*(\d{1,2})\s+([^|]+)$/iu.exec(label?.trim() ?? "");
  if (!parts || parts[2].includes("|")) return null;
  const home = clubKey(parts[2]), away = clubKey(parts[5]);
  if (!home || !away || home === away || ![home,away].some(k => Object.hasOwn(clubs, k))) return null;
  return { kind: parts[1].toLowerCase() === "arbitragem" ? "cases" as const : "voices" as const,
    home, away, h: Number(parts[3]), a: Number(parts[4]) };
}

// Signed URLs are opaque. Their subject must be checked in the editor.
export function clipFitsSection(src: string, section: "cases" | "voices") {
  const path = src.toLowerCase();
  return section === "cases"
    ? !/-(?:flash-interview|entrevista|declaracoes|reacoes|conferencia)-/.test(path)
    : !/-(?:caso|golo|jogada|penalti|expulsao)-/.test(path);
}

// A clip never depends on a summary being available. Keep the two separate
// even when the editor pasted a signed URL with an opaque video ID.
export function canShowClip(
  block: {id: string; src?: string}, slug: string, links: Record<string, string>,
  games: readonly ClipMatch[],
  summaries: ReadonlyMap<string, {embedUrl: string}>, competition?: string | null,
  label?: string | null,
) {
  if (competition !== "liga-portugal") return false;
  const href = "/noticias/" + encodeURIComponent(slug);
  const ids = Object.keys(links).filter(id => links[id] === href);
  const section = postMatchSection(label);
  if (section) {
    if (ids.length || !block.src || !clipFitsSection(block.src, section.kind)) return false;
    const matches = games.filter(g => g.status === "finished" &&
      g.home_score === section.h && g.away_score === section.a &&
      teamKeys(g.homeTeam).includes(section.home) && teamKeys(g.awayTeam).includes(section.away));
    if (matches.length !== 1) return false;
  } else {
    const game = games.find(g => g.id === ids[0] && g.status === "finished");
    if (ids.length !== 1 || !game) return false;
    const separate = [...teamKeys(game.homeTeam), ...teamKeys(game.awayTeam)].some(k => Object.hasOwn(clubs, k));
    if (separate && block.src && /-(?:caso|flash-interview|entrevista|declaracoes|reacoes|conferencia)-/i.test(block.src)) return false;
  }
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
