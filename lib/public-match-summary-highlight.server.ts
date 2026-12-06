import { fetchSupabaseAdminTable } from "./supabase";

type ReadIds = (path: string) => Promise<readonly { id: string }[]>;

export async function isPublishedMatchSummaryHighlight(
  href: string | null,
  read: ReadIds = fetchSupabaseAdminTable,
): Promise<boolean> {
  const link = href?.trim();
  if (!link || (!link.startsWith("/") && !/^https?:\/\//i.test(link))) return false;

  try {
    const url = new URL(link, "https://jornada.pt");
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.port
      || !["jornada.pt", "www.jornada.pt"].includes(url.hostname)) return false;

    const match = /^\/(noticias|conteudos)\/([^/]+)\/?$/.exec(url.pathname);
    if (!match) return false;
    const slug = decodeURIComponent(match[2]);
    if (!slug.trim() || /[\/\\\x00-\x1f\x7f]/.test(slug)) return false;

    const params = new URLSearchParams({ select: "id", slug: `eq.${slug}`, status: "eq.published", limit: "2" });
    const isContent = match[1] === "conteudos";
    if (isContent) {
      params.set("content_type", "in.(reportagem,entrevista,especial)");
      params.set("or", "(body.neq.,summary.neq.)");
    }
    const table = isContent ? "editorial_contents" : "editorial_articles";
    const rows = await read(`${table}?${params}`);
    return rows.length === 1 && Boolean(rows[0].id);
  } catch {
    return false;
  }
}
