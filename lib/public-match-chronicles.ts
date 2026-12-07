import { fetchSupabaseAdminTable } from "./supabase";

type MatchChronicleRow = {
  match_id: string;
  article: { slug: string };
};

export async function readPublicMatchChronicleLinks(matches: readonly { id: string }[]): Promise<Record<string, string>> {
  if (!matches.length) return {};

  const ids = matches.map(({ id }) => encodeURIComponent(id)).join(",");
  const rows = await fetchSupabaseAdminTable<MatchChronicleRow>(
    `match_chronicles?select=match_id,article:editorial_articles!inner(slug)&match_id=in.(${ids})&article.status=eq.published`,
  ).catch(() => []);

  return Object.fromEntries(rows.map(({ match_id, article }) => [
    match_id, `/noticias/${encodeURIComponent(article.slug)}`,
  ]));
}
