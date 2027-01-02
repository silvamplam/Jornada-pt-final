import { coverLeagues, uniqueFixtures, type CalendarMatch } from "./public-cover";
import { coverageSelected } from "./match-coverage";
import { openingMatchForLabel, type OpeningFixture } from "./public-opening-score";

type Pair = Pick<CalendarMatch, "id" | "homeTeam" | "awayTeam">;
type Story = {clubIds?: readonly string[] | null; label?: string | null; linkUrl?: string | null; title?: string | null; subtitle?: string | null; imageUrl?: string | null};
type Slot = {item?: Story | null};
export type AnnouncementCall = {
  id: string;
  league?: string;
  href?: string;
  title?: string;
  onPhoto?: boolean;
  lineups?: boolean;
  imageUrl?: string;
  subtitle?: string;
};

const hour = 3600000;

// Keep scheduled candidates connected to the same snapshot as the strip.
// Only an actual change of phase can put them in the opening.
export function showLeagueCall(match: CalendarMatch, nowMs: number) {
  if (match.coverage_override === false) return false;
  const age = nowMs - Date.parse(match.kickoff_at ?? "");
  if (match.status === "finished") return age >= 0 && age <= 4 * hour;
  return (match.status === "live" || match.status === "halftime") && age >= 0 && age < 6 * hour;
}

export function openingLeagueGames(
  games: readonly CalendarMatch[], localSlug: string, nowMs: number,
) {
  return uniqueFixtures(games).filter(game => {
    const slug = game.otherRound?.slug ?? localSlug;
    if (game.announcement || !coverLeagues.has(slug)) return false;
    // The usual 1ª Liga opening is already composed by the desk.
    if (slug === "liga-portugal" && game.coverage_override !== true) return false;
    if (!coverageSelected(slug, game.homeTeam?.slug, game.awayTeam?.slug, game.coverage_override, game.coverage_auto)) return false;
    if (game.status !== "scheduled") return showLeagueCall(game, nowMs);
    const startsIn = Date.parse(game.kickoff_at ?? "") - nowMs;
    return startsIn >= -10 * 60000 && startsIn <= 48 * hour;
  });
}

// A correction can arrive before the list of goals. Never name scorers from
// a previous result, including after a disallowed goal or a change of side.
export function confirmedScorers(match: CalendarMatch) {
  const goals = match.premier_goals;
  if (!Array.isArray(goals) || !goals.length || goals.some(goal =>
    !goal || typeof goal.name !== "string" || !goal.name.trim() ||
    (goal.side !== "home" && goal.side !== "away") ||
    !Number.isInteger(goal.minute) || goal.minute < 1 || goal.minute > 120 ||
    (goal.added != null && (!Number.isInteger(goal.added) || goal.added < 0))
  )) return [];
  const home = goals.filter(g => g.side === "home").length;
  if (home !== match.home_score || goals.length - home !== match.away_score) return [];
  return goals.map(g => g.name.trim() + " " + g.minute + (g.added ? "+" + g.added : "") + "′");
}

// Use the published match relationship before the legacy live label. Resolve
// both teams across the same pool, never one league at a time (cup rematches).
export function fixtureForStory(
  item: Story | null | undefined, matches: readonly Pair[], links: Readonly<Record<string, string>>,
): OpeningFixture | null {
  if (!item) return null;
  const href = item.linkUrl?.trim();
  const linked = href ? matches.filter(game => links[game.id] === href) : [];
  if (linked.length > 1) return null;
  const fixture = openingMatchForLabel(item.label, matches);
  if (!linked.length) return fixture;
  const id = linked[0].id;
  return {id, lineups: fixture?.id === id && fixture.lineups};
}

export function announcementCalls(
  games: readonly CalendarMatch[], pool: readonly Pair[], links: Readonly<Record<string,string>>,
  opening: readonly Slot[], source: readonly Slot[], leagueClubs?: ReadonlySet<string>,
  localSlug?: string,
): AnnouncementCall[] {
  const fixtures = uniqueFixtures(pool);
  return uniqueFixtures(games).filter(game => game.coverage_override !== false).map(({id, announcement, otherRound}) => {
    const find = (slots:readonly Slot[]) => slots.flatMap(({item}) =>
      item && fixtureForStory(item, fixtures, links)?.id === id ? [item] : []);
    const placed = find(opening);
    // League calls are a score line, never a second copy of the story.
    const league = !announcement && coverLeagues.get(otherRound?.slug ?? localSlug ?? "");
    if (league) return {id, league, href: links[id], onPhoto: placed.some(s => s.imageUrl)};
    // A match is still advertised when the desk limits its article to one
    // of the two clubs. Do not copy a manually excluded photo or title.
    const stories = placed.length ? placed : find(source).filter(s =>
      !leagueClubs || s.clubIds == null || s.clubIds.some(club => leagueClubs.has(club)));
    const item = stories.find(s => s.linkUrl === links[id]) ?? (stories.length === 1 ? stories[0] : undefined);
    const url = item?.linkUrl?.trim();
    const href = url && /^\/noticias\/[^/\\?#\s]+$/.test(url) ? url : links[id];
    const title = placed.length || !href || href !== url ? undefined : item?.title?.trim() || undefined;
    return {
      id, href, title, onPhoto: placed.some(s => s.imageUrl),
      lineups: fixtureForStory(item,fixtures,links)?.lineups,
      imageUrl: title && item?.imageUrl ? item.imageUrl : undefined,
      subtitle: title && item?.subtitle ? item.subtitle : undefined,
    };
  });
}
