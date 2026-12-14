import type { PublicMatchStripMatch, PublicMatchStripTeam } from "@/components/public/PublicMatchStrip";
import { formatKickoffTime, getPublicMatchStripPresentation } from "@/lib/public-match-strip-presentation";
import { normalizeTeamIdentityKey } from "@/lib/team-identity-key";

export type OpeningFixture = { id: string; lineups: boolean };

function names(team?: PublicMatchStripTeam | null) {
  return [team?.public_name, team?.short_name, team?.name, team?.slug, team?.code]
    .flatMap(value => value?.trim() ? [normalizeTeamIdentityKey(value)] : [])
    .filter(Boolean);
}

// The desk confirms the teams in the article label. Never infer a fixture from
// a headline, a prediction, a lone club name or the first live game in the rail.
export function openingMatchForLabel(
  label: string | null | undefined,
  matches: readonly Pick<PublicMatchStripMatch, "id" | "homeTeam" | "awayTeam">[]
): OpeningFixture | null {
  const parts = label?.split("|").map(part => part.trim());
  if (!parts || parts.length !== 2) return null;
  const signal = parts.findIndex(part => /^(?:onzes(?: oficiais)?|(?:em )?direto|ao vivo)$/i.test(part));
  if (signal < 0) return null;
  const lineups = /^onzes/i.test(parts[signal]);
  const pairing = parts[1 - signal];
  const sides = pairing.split(/\s+\d{1,2}\s*[-–—]\s*\d{1,2}\s+|\s*[-–—]\s*|\s+x\s+/i);
  if (sides.length !== 2) return null;
  const [home, away] = sides.map(normalizeTeamIdentityKey);
  const candidates = matches.filter(match =>
    names(match.homeTeam).includes(home) && names(match.awayTeam).includes(away)
  );
  return candidates.length === 1 ? { id: candidates[0].id, lineups } : null;
}

export function openingScore(
  fixture: OpeningFixture, match: PublicMatchStripMatch, now: Date
) {
  if (fixture.id !== match.id) return null;
  const { status, center } = getPublicMatchStripPresentation(match, now);
  if (fixture.lineups && match.status === "scheduled") {
    const time = formatKickoffTime(match.kickoff_at);
    // Display only. The scheduled fixture in the strip still has no result.
    return time ? { live: false, time, home: 0, away: 0 } : null;
  }
  if (status.kind !== "live" || center.kind !== "score") return null;
  const phaseOnly = match.minute == null && !match.is_clock_running;
  return {
    live: true,
    time: phaseOnly || status.minute === null ? "" : String(status.minute) + "′",
    home: match.home_score!,
    away: match.away_score!
  };
}
