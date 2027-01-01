import { currentClubSeason, type ClubIdentity } from "./public-club-scope";
import { coverLeagues } from "./public-cover";

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function selection(form: FormData, key: string): string[] | null | undefined {
  const values = form.getAll(key);
  if (values.length !== 1 || typeof values[0] !== "string") return undefined;
  let value: unknown;
  try { value = JSON.parse(values[0]); } catch { return undefined; }
  if (value === null) return null;
  if (!Array.isArray(value) || !value.every(id => typeof id === "string" && uuid.test(id))) return undefined;
  const ids = value.map(id => id.toLowerCase());
  return new Set(ids).size === ids.length ? ids : undefined;
}

// Omission is different from automatic (null) and from no club ([]).
// An untouched form must not overwrite a newer decision in another session.
export function articleClubsFromForm(form: FormData): {
  club_ids?: string[] | null; previous_club_ids?: string[] | null;
} | null {
  if (!form.has("club_ids")) return {};
  const next = selection(form, "club_ids");
  if (next === undefined) return null;
  if (!form.has("previous_club_ids")) return { club_ids: next };
  const previous = selection(form, "previous_club_ids");
  if (previous === undefined) return null;
  if (JSON.stringify(previous) === JSON.stringify(next)) return {};
  return { club_ids: next, previous_club_ids: previous };
}

type Team = ClubIdentity & { id: string; name: string };
export type ClubSeason = {
  label: string;
  starts_on: string | null;
  ends_on: string | null;
  is_current: boolean | null;
  competition: { slug: string };
  members: { status: string | null; team: Team | null }[];
};

export type ArticleClubOption = Team & { label: string; league: string };

export function articleClubOptions(seasons: ClubSeason[], now: Date) {
  const clubs = new Map<string, ArticleClubOption>();
  for (const [slug, league] of coverLeagues) {
    // Match the league menu without selecting a future or past season.
    const candidates = seasons.filter(row => row.competition?.slug === slug && currentClubSeason(row, now));
    const season = candidates.find(row => row.is_current) ?? candidates[0];
    for (const { status, team } of season?.members ?? []) {
      if (!team?.id || status === "inactive" || clubs.has(team.id)) continue;
      const label = team.public_name?.trim() || team.short_name?.trim() || team.name?.trim();
      if (label) clubs.set(team.id, { ...team, label, name: team.name || label, league });
    }
  }
  return [...clubs.values()].sort((a,b) => a.label.localeCompare(b.label, "pt"));
}
