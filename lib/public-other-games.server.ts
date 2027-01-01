import { unstable_cache } from "next/cache";
import type { PublicMatchStripTeam } from "@/components/public/PublicMatchStrip";
import { coverLeagues, type CalendarMatch } from "./public-cover";
import { fetchSupabaseAdminTable, getSupabaseServiceConfig, type SupabaseCompetition, type SupabaseSeason } from "./supabase";
import { normalizeTeamIdentityKey } from "./team-identity-key";

type Menu = {
  competitions(): Promise<SupabaseCompetition[]>;
  seasons(): Promise<SupabaseSeason[]>;
};
type Team = PublicMatchStripTeam & {
  id: string;
  members: { season_id: string; status: string }[];
};
type Row = Pick<CalendarMatch, "id" | "scheduled_date" | "kickoff_at" | "status" | "minute" | "live_revision"
  | "home_score" | "away_score" | "live_started_at" | "live_base_minute" | "is_clock_running" | "broadcastChannel"> & {
  season_id: string;
  competition_id: string;
  matchday_id: string | null;
  homeTeam: Team | null;
  awayTeam: Team | null;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const civil = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Lisbon", year: "numeric", month: "2-digit", day: "2-digit" });
const hour = 3600000;

// An exact national-team identity, never a club's country or a word in its name.
const nationalTeams = new Map([
  ["portugal", "liga-portugal"],
  ["inglaterra", "premier-league"], ["england", "premier-league"],
  ["espanha", "la-liga"], ["espana", "la-liga"], ["spain", "la-liga"],
  ["italia", "serie-a"], ["italy", "serie-a"],
  ["alemanha", "bundesliga"], ["germany", "bundesliga"], ["deutschland", "bundesliga"],
  ["franca", "ligue-1"], ["france", "ligue-1"],
]);

function inSeason(season: SupabaseSeason, day: string) {
  const start = season.starts_on?.slice(0, 10);
  const end = season.ends_on?.slice(0, 10);
  return (!start || start <= day) && (!end || end >= day) && (season.is_current || !!(start && end));
}

function destination(team: Team, leagues: Map<string, string>) {
  // The registration is bound to this exact team ID, including reserve teams.
  const clubs = new Set((team.members ?? []).flatMap(m =>
    m.status === "active" ? leagues.get(m.season_id) ?? [] : []));
  if (clubs.size) return clubs.size === 1 ? [...clubs] : [];
  const countries = new Set([team.name, team.public_name, team.slug].flatMap(value => {
    const key = normalizeTeamIdentityKey(value ?? "").replace(/^selecao-(?:nacional-)?(?:de-)?/, "");
    return nationalTeams.get(key) ?? [];
  }));
  return countries.size === 1 && [...leagues.values()].includes([...countries][0]) ? [...countries] : [];
}

function publicTeam({ name, public_name, short_name, code, slug, logo_url }: Team): PublicMatchStripTeam {
  return { name, public_name, short_name, code, slug, logo_url };
}

// Left embeds keep an opponent outside the seven leagues and national teams.
// Filtering the nested registrations avoids reading a club's entire history.
async function windowRows(day: string, cups: string[], leagueSeasons: string[], read = fetchSupabaseAdminTable<Row>) {
  const team = "(id,name,public_name,short_name,code,slug,logo_url,members:season_teams(season_id,status))";
  const inLeagues = "in.(" + leagueSeasons.join(",") + ")";
  // Lisbon is UTC or UTC+1. Cover both offsets plus a six-hour overnight match.
  // Exact civil days and current match age are checked after the shared cache.
  const from = new Date(Date.parse(day) - 7 * hour).toISOString();
  const until = new Date(Date.parse(day) + 48 * hour).toISOString();
  return read(
    "matches?select=id,competition_id,season_id,matchday_id,scheduled_date,kickoff_at,status,minute,live_revision," +
    "home_score,away_score,live_started_at,live_base_minute,is_clock_running," +
    "homeTeam:teams!home_team_id" + team + ",awayTeam:teams!away_team_id" + team +
    ",broadcastChannel:broadcast_channels!broadcast_channel_id(name,logo_url)" +
    "&competition_id=in.(" + cups.join(",") + ")&status=in.(live,halftime,scheduled,finished)" +
    "&kickoff_at=gte." + from + "&kickoff_at=lt." + until +
    "&homeTeam.members.season_id=" + inLeagues + "&awayTeam.members.season_id=" + inLeagues +
    "&order=kickoff_at.asc,id.asc&limit=100",
    AbortSignal.timeout(1100),
  );
}

const cachedWindow = unstable_cache(
  async (_project: string, day: string, cups: string[], leagueSeasons: string[]) => windowRows(day, cups, leagueSeasons),
  ["public-other-games-v1"], { revalidate: 300 },
);

export async function otherGames(menu: Menu, nowMs: number, read?: typeof fetchSupabaseAdminTable<Row>): Promise<CalendarMatch[]> {
  try {
    const project = getSupabaseServiceConfig()?.url;
    if (!project && !read) return [];
    const [competitions, seasons] = await Promise.all([menu.competitions(), menu.seasons()]);
    const active = new Map(competitions.filter(c => c.is_active && uuid.test(c.id) && c.name?.trim() && c.slug
      && c.slug !== "liga-espanha").map(c => [c.id, c]));
    const today = civil.format(nowMs);
    const days = [-1, 0, 1].map(offset => new Date(Date.parse(today) + offset * 24 * hour).toISOString().slice(0, 10));
    const cups = new Map<string, SupabaseCompetition>();
    const memberships = new Map<string, string>();
    const current = new Map<string, SupabaseSeason>();
    for (const season of seasons) {
      const competition = active.get(season.competition_id);
      if (!competition || !uuid.test(season.id) || !days.some(day => inSeason(season, day))) continue;
      current.set(season.id, season);
      if (coverLeagues.has(competition.slug)) memberships.set(season.id, competition.slug);
      else cups.set(competition.id, competition);
    }
    if (!cups.size || !memberships.size) return [];
    const ids = [...cups.keys()].sort();
    const leagues = [...memberships.keys()].sort();
    const rows = read ? await windowRows(today, ids, leagues, read) : await cachedWindow(project!, today, ids, leagues);
    const games = new Map<string, CalendarMatch>();
    for (const row of rows) {
      const { id, homeTeam, awayTeam, kickoff_at, status, matchday_id } = row;
      const cup = cups.get(row.competition_id);
      const season = current.get(row.season_id);
      if (!cup || !season || season.competition_id !== cup.id || !uuid.test(id) || games.has(id)
          || (matchday_id != null && !uuid.test(matchday_id))
          || !homeTeam?.name?.trim() || !awayTeam?.name?.trim() || !uuid.test(homeTeam.id) || !uuid.test(awayTeam.id)
          || homeTeam.id === awayTeam.id || !kickoff_at || !/T\d{2}:\d{2}/.test(kickoff_at)) continue;
      const time = Date.parse(kickoff_at);
      if (!Number.isFinite(time)) continue;
      const day = civil.format(time);
      const playing = status === "live" || status === "halftime";
      const visible = playing ? time <= nowMs && nowMs - time < 6 * hour
        : status === "finished" ? day === today && time <= nowMs
        : status === "scheduled" && (day === today || day === days[2]);
      if (!visible || !inSeason(season, day)) continue;
      const eligible = new Map([...memberships].filter(([key]) => inSeason(current.get(key)!, day)));
      const targets = [...new Set([...destination(homeTeam, eligible), ...destination(awayTeam, eligible)])];
      if (!targets.length) continue;
      games.set(id, {
        id, kickoff_at, scheduled_date: day, status, matchdayNumber: null,
        announcement: { competition: cup.name.trim(), leagues: targets, dayId: matchday_id ?? null },
        homeTeam: publicTeam(homeTeam), awayTeam: publicTeam(awayTeam), broadcastChannel: row.broadcastChannel,
        minute: row.minute, live_revision: row.live_revision, live_started_at: row.live_started_at,
        live_base_minute: row.live_base_minute, is_clock_running: row.is_clock_running,
        home_score: row.home_score, away_score: row.away_score,
      });
    }
    return [...games.values()];
  } catch {
    // The local round and its articles do not depend on this optional read.
    return [];
  }
}
