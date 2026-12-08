import { fetchSupabaseAdminTable } from "./supabase";

type MatchChronicleRow = {
  match_id: string;
  article: { slug: string };
};

export async function readPublicMatchChronicleLinks(
  matches: readonly { id: string }[],
  includeArticleId?: string,
): Promise<Record<string, string>> {
  if (!matches.length) return {};

  const ids = matches.map(({ id }) => encodeURIComponent(id)).join(",");
  // A chronicle can be published in a different round from the match it covers.
  const filter = includeArticleId
    ? `or=(match_id.in.(${ids}),article_id.eq.${encodeURIComponent(includeArticleId)})`
    : `match_id=in.(${ids})`;
  const rows = await fetchSupabaseAdminTable<MatchChronicleRow>(
    `match_chronicles?select=match_id,article:editorial_articles!inner(slug)&${filter}&article.status=eq.published`,
  ).catch(() => []);

  return Object.fromEntries(rows.map(({ match_id, article }) => [
    match_id, `/noticias/${encodeURIComponent(article.slug)}`,
  ]));
}
