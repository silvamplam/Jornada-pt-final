import { CONFERENCE_PHASES } from "@/lib/match-press-links";
import { isArticleAdminUuid } from "@/lib/admin-article-redirect";
import { sameOrigin } from "@/lib/newsroom-access";
import { fetchSupabaseAdminTable, writeSupabaseAdminReturning } from "@/lib/supabase";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
const error = (code: string, status = 400) => Response.json({ error: code }, { status, headers });

type Club = { name: string; public_name: string | null };
type Link = { match_id: string };
type Article = { season_id: string; competition_id: string; link: Link | Link[] | null };
type Game = {
  round: { number: number };
  kickoff_at: string | null;
  id: string;
  home: Club;
  away: Club;
  links: { article_id: string; home_coach: string | null; away_coach: string | null; revision: string }[];
};

// This admin-only lookup runs when the desk opens the CI panel.
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const day = params.get("day"), article = params.get("article");
  if (!isArticleAdminUuid(day) || !isArticleAdminUuid(article)) return error("invalid");
  try {
    // The article belongs to the edition. Its fixture can be in a different round.
    const [scope] = await fetchSupabaseAdminTable<Article>(
      "editorial_articles?select=season_id,competition_id,link:match_press_conferences(match_id)"
      + `&id=eq.${article}&matchday_id=eq.${day}&limit=1`
    );
    if (!scope?.season_id || !scope.competition_id) return error("invalid");
    const linked = Array.isArray(scope.link) ? scope.link[0] : scope.link;
    // Keep the existing selection, even if the match has been postponed.
    const today = new Date();
    const until = new Date(today.getTime() + 7 * 86400000);
    const include = [
      `matchday_id.eq.${day}`,
      `and(kickoff_at.gte.${today.toISOString().slice(0, 10)},kickoff_at.lt.${until.toISOString().slice(0, 10)})`,
    ];
    if (linked?.match_id) include.push(`id.eq.${linked.match_id}`);
    const games = await fetchSupabaseAdminTable<Game>(
      "matches?select=id,kickoff_at,round:matchdays!matchday_id(number),home:teams!home_team_id(name,public_name),away:teams!away_team_id(name,public_name),"
      + "links:match_press_conferences(article_id,home_coach,away_coach,revision)"
      + `&season_id=eq.${scope.season_id}&competition_id=eq.${scope.competition_id}&matchday_id=not.is.null`
      + `&or=(${include.join(",")})&status=in.(${CONFERENCE_PHASES.join(",")})&order=kickoff_at.asc.nullslast,id.asc&limit=50`
    );
    return Response.json(games.map(game => {
      const current = game.links.find(row => row.article_id === article);
      const others = game.links.filter(row => row.article_id !== article);
      return {
        round: game.round.number, kickoff: game.kickoff_at,
        id: game.id, home: game.home.public_name || game.home.name, away: game.away.public_name || game.away.name,
        homeTaken: others.some(row => row.home_coach), awayTaken: others.some(row => row.away_coach),
        coachHome: current?.home_coach ?? "", coachAway: current?.away_coach ?? "",
        revision: current?.revision ?? null,
      };
    }), { headers });
  } catch { return error("unavailable", 503); }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return error("forbidden", 403);
  const input = await request.json().catch(() => null);
  const uuid = (value: unknown) => typeof value === "string" && isArticleAdminUuid(value);
  if (!input || !uuid(input.article) || !uuid(input.day)
    || !(input.revision === null || uuid(input.revision))
    || !(input.match === null || uuid(input.match))
    || [input.home, input.away].some(v => typeof v !== "string" || v.length > 80 || /[\r\n\t]/.test(v))) {
    return error("invalid");
  }
  const home = input.home.trim(), away = input.away.trim();
  if (input.match ? !home && !away : !input.revision || home || away) return error("invalid");
  try {
    const [saved] = await writeSupabaseAdminReturning<{ revision: string | null }>("rpc/set_match_press_conference", {
      method: "POST",
      body: JSON.stringify({ p_article: input.article, p_day: input.day, p_match: input.match,
        p_home: home || null, p_away: away || null, p_expected: input.revision }),
    });
    if (!saved || (input.match ? !uuid(saved.revision) : saved.revision !== null)) return error("unavailable", 503);
    return Response.json(saved, { headers });
  } catch (e) {
    const code = e instanceof Error && e.message.match(/press-(changed|occupied|invalid|closed)/)?.[1];
    return code ? error(code, 409) : error("unavailable", 503);
  }
}
