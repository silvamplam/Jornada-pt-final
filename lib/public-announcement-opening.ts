import type { CalendarMatch } from "./public-cover";
import { openingMatchForLabel, type OpeningFixture } from "./public-opening-score";

type Pair = Pick<CalendarMatch, "id" | "homeTeam" | "awayTeam">;
type Story = {clubIds?: readonly string[] | null; label?: string | null; linkUrl?: string | null; title?: string | null; subtitle?: string | null; imageUrl?: string | null};
type Slot = {item?: Story | null};
export type AnnouncementCall = {
  id: string;
  href?: string;
  title?: string;
  onPhoto?: boolean;
  lineups?: boolean;
  imageUrl?: string;
  subtitle?: string;
};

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
): AnnouncementCall[] {
  return games.map(({id}) => {
    const find = (slots:readonly Slot[]) => slots.flatMap(({item}) =>
      item && fixtureForStory(item, pool, links)?.id === id ? [item] : []);
    const placed = find(opening);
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
      lineups: fixtureForStory(item,pool,links)?.lineups,
      imageUrl: title && item?.imageUrl ? item.imageUrl : undefined,
      subtitle: title && item?.subtitle ? item.subtitle : undefined,
    };
  });
}
