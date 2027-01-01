import { articleClubOptions, type ArticleClubOption, type ClubSeason } from "@/lib/editorial-article-clubs";
import { coverLeagues } from "@/lib/public-cover";
import { fetchSupabaseAdminTable } from "@/lib/supabase";

export const dynamic = "force-dynamic";

// Admin middleware protects this route. Cache only the common, text-only directory.
let cache: { expires: number; rows: Promise<ArticleClubOption[]> } | undefined;

async function directory(now: Date) {
  const today = now.toISOString().slice(0, 10);
  const rows = await fetchSupabaseAdminTable<ClubSeason>(
    "seasons?select=label,is_current,starts_on,ends_on,competition:competitions!inner(slug),"
    + "members:season_teams(status,team:teams(id,name,public_name,short_name,slug,code))"
    + "&competition.is_active=eq.true&competition.slug=in.(" + [...coverLeagues.keys()].join(",") + ")"
    + "&or=(is_current.eq.true,and(starts_on.lte." + today + ",ends_on.gte." + today + "))"
    + "&order=label.desc",
  );
  const clubs = articleClubOptions(rows, now);
  if (!clubs.length) throw new Error("empty-directory");
  return clubs;
}

export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  const now = new Date();
  if (!cache || cache.expires <= now.getTime()) {
    cache = { expires: now.getTime() + 15 * 60_000, rows: directory(now) };
  }
  const current = cache;
  try {
    return Response.json({ clubs: await current.rows }, { headers });
  } catch {
    if (cache === current) cache = undefined;
    return Response.json({ error: "clubs-unavailable" }, { status: 503, headers });
  }
}
