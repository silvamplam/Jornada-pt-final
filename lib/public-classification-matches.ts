import type { ClassificationMatch } from "./classification";
import { readVersionedRpc } from "./supabase-versioned-read";

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const integer = (value: unknown): value is number => Number.isInteger(value);
type Games = { teams: string[]; games: unknown[][] };

export async function readClassificationMatches(
  seasonId: string, days: string[], legacy: () => Promise<ClassificationMatch[]>,
): Promise<ClassificationMatch[]> {
  if (!days.length) return [];
  if (!uuid.test(seasonId) || !days.every(id => uuid.test(id))) return legacy();
  const result = await readVersionedRpc<Games>(
    `rpc/read_classification_matches_v1?p_season_id=${seasonId}&p_day_ids=${encodeURIComponent("{" + days.join(",") + "}")}`
  );
  if (!result) return legacy();
  const { teams, games } = result.payload;
  if (!Array.isArray(teams) || !teams.every(id => typeof id === "string" && uuid.test(id))
    || !Array.isArray(games) || games.length > 1000) throw new Error("Invalid classification payload");
  return games.map((game) => {
    if (!Array.isArray(game) || game.length !== 8) throw new Error("Invalid classification tuple");
    const [day, home, away, date, kickoff, status, homeScore, awayScore] = game;
    if (!integer(day) || !days[day] || !integer(home) || !teams[home]
      || !integer(away) || !teams[away] || typeof status !== "string"
      || (date !== null && typeof date !== "string") || (kickoff !== null && typeof kickoff !== "string")
      || (homeScore !== null && !integer(homeScore)) || (awayScore !== null && !integer(awayScore))) {
      throw new Error("Invalid classification match");
    }
    return {
      season_id: seasonId, matchday_id: days[day], home_team_id: teams[home], away_team_id: teams[away],
      scheduled_date: date, kickoff_at: kickoff, status, home_score: homeScore, away_score: awayScore,
    };
  });
}
