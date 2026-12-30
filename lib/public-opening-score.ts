import type { PublicMatchStripMatch, PublicMatchStripTeam } from "@/components/public/PublicMatchStrip";
import { formatKickoffTime, getPublicMatchStripPresentation } from "@/lib/public-match-strip-presentation";
import { normalizeTeamIdentityKey } from "@/lib/team-identity-key";
import { headlineTitleColorForClassification } from "@/lib/editorial-classifications";

export type OpeningFixture = { id: string; lineups: boolean };

function names(team?: PublicMatchStripTeam | null) {
  const keys = [team?.public_name, team?.short_name, team?.name, team?.slug, team?.code]
    .flatMap(value => value?.trim() ? [normalizeTeamIdentityKey(value)] : [])
    .filter(Boolean);
  if (keys.includes("fc-porto")) keys.push("porto");
  return keys;
}

type ResultMatch = Pick<PublicMatchStripMatch, "id" | "status" | "homeTeam" | "awayTeam" | "home_score" | "away_score">;

// Use the score from the same revision as the strip. A draw, including a VAR
// reversal, must clear the previous leader's colour.
export function resultHeadlineColor(match?: ResultMatch): string | null {
  if (!match || !["live", "halftime", "finished"].includes(match.status ?? "")) return null;
  const { home_score: h, away_score: a } = match;
  if (h == null || a == null || !Number.isInteger(h) || !Number.isInteger(a) || h < 0 || a < 0) return null;
  const neutral = headlineTitleColorForClassification(null);
  if (h === a) return neutral;
  const keys = names(h > a ? match.homeTeam : match.awayTeam);
  if (keys.some(key => /-(b|sub-?23)$/.test(key))) return neutral;
  if (keys.some(key => ["benfica", "sl-benfica", "sport-lisboa-e-benfica", "slb", "ben"].includes(key)))
    return headlineTitleColorForClassification("benfica");
  if (keys.some(key => ["sporting", "sporting-cp", "sporting-clube-de-portugal", "scp"].includes(key)))
    return headlineTitleColorForClassification("sporting");
  if (keys.some(key => ["porto", "fc-porto", "futebol-clube-do-porto", "fcp"].includes(key)))
    return headlineTitleColorForClassification("fc_porto");
  return neutral;
}

// Once the live label disappears, only the published Crónica link is authoritative.
export function chronicleHeadlineColor(
  href: string | null | undefined, matches: readonly ResultMatch[], links: Readonly<Record<string, string>>
): string | null {
  if (!href) return null;
  const linked = matches.filter(match => links[match.id] === href);
  return linked.length === 1 && linked[0].status === "finished" ? resultHeadlineColor(linked[0]) : null;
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

// Only offer the published, unambiguous live report for this exact fixture.
// Previews, line-ups and other articles about the same teams are not reports.
export function openingCoverageLinks(
  slots: readonly { item?: { label?: string | null; linkUrl?: string | null } | null }[],
  matches: readonly Pick<PublicMatchStripMatch, "id" | "homeTeam" | "awayTeam">[]
): Record<string, string> {
  const links = new Map<string, string | null>();
  for (const { item } of slots) {
    const href = item?.linkUrl?.trim();
    if (!href || !/^\/noticias\/[^/\\?#\s]+$/.test(href)) continue;
    const fixture = openingMatchForLabel(item?.label, matches);
    if (!fixture || fixture.lineups) continue;
    const previous = links.get(fixture.id);
    links.set(fixture.id, previous === undefined || previous === href ? href : null);
  }
  const unique: Record<string, string> = {};
  for (const [id, href] of links) if (href) unique[id] = href;
  return unique;
}

export function openingScore(
  fixture: OpeningFixture, match: PublicMatchStripMatch, now: Date
) {
  if (fixture.id !== match.id) return null;
  const { kind, status, center } = getPublicMatchStripPresentation(match, now);
  if (fixture.lineups && match.status === "scheduled") {
    const time = formatKickoffTime(match.kickoff_at);
    // Display only. The scheduled fixture in the strip still has no result.
    return time ? { phase: "scheduled" as const, time, home: 0, away: 0 } : null;
  }
  if (center.kind !== "score") return null;
  const goals = { home: match.home_score!, away: match.away_score! };
  if (kind === "halftime") {
    return { ...goals, phase: "halftime" as const, time: "" };
  }
  if (status.kind !== "live") return null;
  const phaseOnly = match.minute == null && !match.is_clock_running;
  return {
    ...goals,
    phase: "live" as const,
    time: phaseOnly || status.minute === null ? "" : String(status.minute) + "′"
  };
}
