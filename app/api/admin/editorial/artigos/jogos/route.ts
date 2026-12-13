import { isArticleAdminUuid } from "@/lib/admin-article-redirect";
import { chronicleOption, type ChronicleFixture } from "@/lib/editorial-chronicle";
import { fetchSupabaseAdminTable } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const day = new URL(request.url).searchParams.get("matchday");
  const headers = { "Cache-Control": "private, no-store" };
  if (!isArticleAdminUuid(day)) return Response.json({ error: "invalid-matchday" }, { status: 400, headers });
  try {
    const matches = await fetchSupabaseAdminTable<ChronicleFixture>(
      "matches?select=id,home_score,away_score,status,"
      + "home:teams!home_team_id(public_name,short_name,name),away:teams!away_team_id(public_name,short_name,name),"
      + "link:match_chronicles(article_id,article:editorial_articles(title,status))"
      + `&matchday_id=eq.${day}&order=kickoff_at.asc.nullslast,id.asc&limit=50`,
    );
    return Response.json(matches.map(chronicleOption), { headers });
  } catch {
    return Response.json({ error: "matches-unavailable" }, { status: 503, headers });
  }
}
