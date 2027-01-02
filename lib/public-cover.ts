import { coverageSelected } from "./match-coverage";
import type { PublicMatchStripMatch } from "@/components/public/PublicMatchStrip";
import { publicCompetitionCountry } from "./public-competition-navigation";
import { getPublicTeamName } from "./public-team-name";
import { coverSignal } from "./public-cover-signal";

export const coverLeagues = new Map([
  ["liga-portugal", "1ª Liga"], ["liga-portugal-2", "2ª Liga"],
  ["premier-league", "Premier League"], ["la-liga", "La Liga"], ["serie-a", "Serie A"],
  ["bundesliga", "Bundesliga"], ["ligue-1", "Ligue 1"],
]);
export const coverSections = ["Internacional", "Modalidades", "Na margem", "Do que se fala"];
export type RoundLink = { slug:string; href:string; number:number; dates:string };
// A cup fixture has one match identity, independent of the tabs advertising it.
export type CalendarMatch = PublicMatchStripMatch & {
  otherRound?: RoundLink;
  announcement?: { competition:string; leagues:string[]; dayId:string|null };
};
export type CoverFixture = Pick<CalendarMatch, "minute" | "live_started_at" | "live_base_minute" | "is_clock_running"> & {
  leagues?: string[]; countries?: string[];
  id:string; slug:string; country:string; league:string; href:string; home:string; away:string;
  kickoff_at:string|null; status:string|null; home_score:number|null; away_score:number|null; scheduled_date:string|null;
};
export function competitionEdition(href: string) {
  if (!href.startsWith("/competicoes/liga-portugal/")) return href;
  const [path,fragment] = href.split("#",2);
  const [route,query] = path.split("?",2);
  const params = new URLSearchParams(query);
  params.set("edicao","liga");
  return route + "?" + params.toString() + (fragment ? "#" + fragment : "");
}

const teamName = (t: CalendarMatch["homeTeam"]) => getPublicTeamName({
  name:t?.name, publicName:t?.public_name, shortName:t?.short_name, code:t?.code,
}, "compact");

export function fixtureInfo(match:CalendarMatch, local:RoundLink):CoverFixture {
  const { minute, live_started_at, live_base_minute, is_clock_running } = match;
  const clock = { minute, live_started_at, live_base_minute, is_clock_running };
  if (match.announcement) {
    const {competition, leagues} = match.announcement;
    const countries = [...new Set(leagues.flatMap(slug => publicCompetitionCountry(slug) ?? []))];
    return { ...clock, id:match.id, slug:leagues[0], country:countries[0], countries, leagues, league:competition,
      href:"#jogo-"+match.id, home:teamName(match.homeTeam), away:teamName(match.awayTeam),
      kickoff_at:match.kickoff_at ?? null, scheduled_date:match.scheduled_date, status:match.status ?? null,
      home_score:match.home_score ?? null, away_score:match.away_score ?? null };
  }
  const {slug,href} = match.otherRound ?? local;
  return { ...clock, id:match.id,slug,league:coverLeagues.get(slug) ?? slug,country:publicCompetitionCountry(slug) ?? "",
    href:href + "#jogo-" + match.id, home:teamName(match.homeTeam), away:teamName(match.awayTeam),
    kickoff_at:match.kickoff_at ?? null, scheduled_date:match.scheduled_date, status:match.status ?? null,
    home_score:match.home_score ?? null, away_score:match.away_score ?? null };
}

// Share the confirmed state of play between the masthead and the strip. Never
// replace a competition's own matches when a different league goes live.
export function isRoundGame(match: CalendarMatch) {
  return !match.otherRound && !match.announcement;
}

// Prefer the local fixture if the same match also arrives in a shared calendar.
export function uniqueFixtures<T extends {id:string}>(games:readonly T[]) {
  const byId = new Map<string,T>();
  for (const game of games) if (!byId.has(game.id)) byId.set(game.id,game);
  return [...byId.values()];
}

// Keep the entire domestic round scrollable. Fit a separate competition into
// the same timeline; do not number it as a round of the host league.
export function withAnnouncements<T extends CalendarMatch>(games:readonly T[], extra:readonly T[]) {
  if (!extra.length) return games;
  const phase = (m:T) => m.status === "finished" ? 0 : m.status === "live" || m.status === "halftime" ? 1 : 2;
  const at = (m:T) => Date.parse(m.kickoff_at ?? m.scheduled_date ?? "") || Infinity;
  return uniqueFixtures([...games,...extra]).sort((a,b) => phase(a)-phase(b) || at(a)-at(b));
}

function selected(match:CalendarMatch, local:RoundLink) {
  return coverageSelected((match.otherRound ?? local).slug, match.homeTeam?.slug,
    match.awayTeam?.slug, match.coverage_override, match.coverage_auto);
}
// Keep the last final visible even when the remaining games of this
// round are on a later date. Expire it on the same clock as the opening.
export function recentSelectedResult(match:CalendarMatch, nowMs:number) {
  if (!match.otherRound || match.status !== "finished" || !selected(match,match.otherRound)) return false;
  const age = nowMs - Date.parse(match.kickoff_at ?? "");
  return age >= 0 && age <= 4 * 3600000;
}
const lisbonDay = new Intl.DateTimeFormat("sv-SE", {
  timeZone:"Europe/Lisbon",year:"numeric",month:"2-digit",day:"2-digit",
});

function upcomingSelection<T extends CalendarMatch>(matches:readonly T[], local:RoundLink, nowMs:number) {
  const today = Date.parse(lisbonDay.format(nowMs));
  return matches.filter(match => {
    if (match.announcement || match.status !== "scheduled") return false;
    const at = Date.parse(match.kickoff_at ?? "");
    if (!Number.isFinite(at) || at < nowMs - 10 * 60000) return false;
    // Compare calendar dates, including the 23/25-hour Sundays.
    const delta = Date.parse(lisbonDay.format(at)) - today;
    if (delta < 0 || delta > 86400000) return false;
    return selected(match,local);
  });
}

export function coverBoard<T extends CalendarMatch>(matches:readonly T[], local:RoundLink, nowMs:number) {
  // An opt-out affects Hoje, never the league's own calendar or classification.
  matches = uniqueFixtures(matches).filter(m => m.coverage_override !== false);
  const extra = matches.filter(m => m.announcement);
  const board = leagueBoard(extra.length ? matches.filter(m => !m.announcement) : matches,local,nowMs);
  const picks = upcomingSelection(matches,local,nowMs);
  const included = new Set(board.cards.map(m => m.id));
  const finals = matches.filter(m => recentSelectedResult(m, nowMs));
  const additions = [...finals,...picks].filter(m => !included.has(m.id));
  const upcoming = new Set(picks.map(m => m.id));
  if (!extra.length && !additions.length) return {...board, upcoming};
  const cards = withAnnouncements(board.cards,[...extra,...additions]);
  // League picks already belong to fixtures, even before they enter the strip.
  const fixtures = extra.length ? [...board.fixtures,...extra.map(m => fixtureInfo(m,local))] : board.fixtures;
  const live = extra.length ? coverSignal(fixtures,nowMs).live : board.live;
  const before = cards.filter(m=>m.status === "finished").length;
  return {fixtures, live, upcoming, mixed:true, round:board.round, cards, before, after:cards.length-before-live.length};
}

function leagueBoard<T extends CalendarMatch>(matches:readonly T[], local:RoundLink, nowMs:number) {
  const fixtures = matches.map(m => fixtureInfo(m,local)).filter(m => m.country);
  const {live} = coverSignal(fixtures,nowMs);
  // The country menu still lists scheduled games. Do not promote the rest
  // of a foreign round merely because a selected game has kicked off.
  matches = matches.filter(m => !m.otherRound || !m.homeTeam?.slug || !m.awayTeam?.slug ||
    m.status === "live" || m.status === "halftime" || selected(m,local));
  const ids = new Set(live.map(g => g.id));
  const playing = matches.filter(m => ids.has(m.id));
  const rounds = new Map(playing.map(m => {
    const round = m.otherRound ?? local;
    return [round.href,round];
  }));
  const mixed = rounds.size > 1;
  const round = playing[0]?.otherRound ?? local;
  const inRound = matches.filter(m => (m.otherRound ?? local).href === round.href);
  if (!mixed) return {fixtures, live, mixed, round, cards:inRound, before:0, after:0};

  // Preserve all live games. Use any spare places for recent results and the next kickoffs.
  const at = (m:T) => Date.parse(m.kickoff_at ?? "") || 0;
  const finished = matches.filter(m=>m.status === "finished").sort((a,b)=>at(a)-at(b));
  const scheduled = matches.filter(m=>(!m.status || m.status==="scheduled") && at(m)>nowMs)
    .sort((a,b)=>at(a)-at(b));
  const room = Math.max(0,8-playing.length);
  const before = Math.min(finished.length,Math.max(Math.ceil(room/2),room-scheduled.length));
  const after = Math.min(scheduled.length,room-before);
  return {fixtures,live,mixed,round,before,after,cards:[
    ...finished.slice(finished.length-before),...playing,...scheduled.slice(0,after)
  ]};
}

// A scheduled foreign fixture is not a promise of minute-by-minute coverage.
// Keep the usual refresh for the reader's own games and all confirmed live games.
export function followFixture(match:CalendarMatch, nowMs:number) {
  if (match.coverage_override === false && match.status === "scheduled") return false;
  if (match.otherRound && match.status === "scheduled" &&
      match.homeTeam?.slug && match.awayTeam?.slug && !selected(match,match.otherRound)) return false;
  return isRoundGame(match) || match.status === "live" || match.status === "halftime" ||
    Date.parse(match.kickoff_at ?? "") >= nowMs - 10 * 60000;
}
