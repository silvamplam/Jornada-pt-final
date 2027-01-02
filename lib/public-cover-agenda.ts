import type { CoverFixture } from "./public-cover";

export type AgendaScope = "all" | "more" | { label: string };

// For an announcement, leagues are the tabs carrying the game. Its own
// competition name is the only heading, even when two countries are involved.
export function agendaLabel(game: CoverFixture) {
  return game.leagues?.length ? game.league : game.country;
}

export function agendaGames(games: readonly CoverFixture[], scope: AgendaScope, shown: string[]) {
  const unique = new Map<string, CoverFixture>();
  for (const game of games) {
    const name = agendaLabel(game);
    if (!name || unique.has(game.id)) continue;
    if (scope === "more" ? shown.includes(name) : scope !== "all" && name !== scope.label) continue;
    unique.set(game.id, game);
  }
  const time = (game: CoverFixture) => {
    const ms = Date.parse(game.kickoff_at ?? "");
    return Number.isFinite(ms) ? ms : Infinity;
  };
  return Array.from(unique.values()).sort((a, b) => time(a) - time(b));
}

// Map insertion order follows the first kickoff. Keep the two Portuguese
// divisions separate even when the earliest match is in the second division.
export function agendaGroups(games: CoverFixture[]) {
  const sections = new Map<string, Map<string, CoverFixture[]>>();
  for (const game of games) {
    const label = agendaLabel(game);
    let leagues = sections.get(label);
    if (!leagues) {
      leagues = new Map();
      sections.set(label, leagues);
    }
    const group = leagues.get(game.league);
    if (group) group.push(game);
    else leagues.set(game.league, [game]);
  }
  const rank = (league: string) => league === "1ª Liga" ? 0 : league === "2ª Liga" ? 1 : 2;
  return Array.from(sections, ([label, groups]) => {
    const leagues = Array.from(groups.entries()).sort(([a],[b]) => rank(a) - rank(b));
    return { label, leagues, count: leagues.reduce((n, [, rows]) => n + rows.length, 0) };
  });
}
