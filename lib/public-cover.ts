import { coverageSelected } from "./match-coverage";
import type { PublicMatchStripMatch } from "@/components/public/PublicMatchStrip";
import { publicCompetitionCountry } from "./public-competition-navigation";
import { getPublicTeamName } from "./public-team-name";
import { coverSignal, lisbonDay } from "./public-cover-signal";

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

export function selected(match:CalendarMatch, local:RoundLink) {
  return coverageSelected((match.otherRound ?? local).slug, match.homeTeam?.slug,
    match.awayTeam?.slug, match.coverage_override, match.coverage_auto);
}
// A known kickoff always wins over a provisional or superseded calendar date.
// Preserve the local round's "a definir" only when the day itself is known.
function matchDay(m:CalendarMatch) {
  const ms = Date.parse(m.kickoff_at ?? "");
  if (Number.isFinite(ms)) return lisbonDay.format(ms);
  if (m.kickoff_at || !isRoundGame(m) || !m.scheduled_date) return "";
  const date = m.scheduled_date;
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0,10) === date ? date : "";
}

// The country menu can preview a later programme or list matches outside our
// live coverage. The cards always describe ONE day and all ongoing matches.
export function coverBoard<T extends CalendarMatch>(matches:readonly T[], local:RoundLink, nowMs:number) {
  const today = lisbonDay.format(nowMs);
  const games = uniqueFixtures(matches).filter(m => m.coverage_override !== false);
  const fixtures = games.map(m => fixtureInfo(m,local)).filter(f => f.country || f.leagues?.length);
  const {live} = coverSignal(fixtures,nowMs);
  const ids = new Set(live.map(g => g.id));
  const finished:T[] = [], playing:T[] = [], scheduled:T[] = [], later:T[] = [];
  let next = "";
  for (const match of games) {
    if (ids.has(match.id)) {
      playing.push(match);
      continue;
    }
    if (!match.announcement && !selected(match,local)) continue;
    const day = matchDay(match);
    if (!day || day < today) continue;
    const at = Date.parse(match.kickoff_at ?? "");
    if (match.status === "finished") {
      if (day === today && !(at > nowMs)) finished.push(match);
      continue;
    }
    if (match.status && match.status !== "scheduled") continue;
    // Allow time for the first confirmed update, without inferring a kickoff.
    if (at < nowMs - 10 * 60000) continue;
    if (day === today) scheduled.push(match);
    else if (!next || day <= next) {
      if (day !== next) later.length = 0;
      next = day;
      later.push(match);
    }
  }
  const fallback = !finished.length && !playing.length && !scheduled.length && !!next;
  const upcoming = fallback ? later : scheduled;
  const at = (m:T) => m.kickoff_at ? Date.parse(m.kickoff_at) : Infinity;
  const byTime = (a:T,b:T) => at(a)-at(b);
  const cards = [...finished.sort(byTime), ...playing.sort(byTime), ...upcoming.sort(byTime)];
  return {
    fixtures, live, cards, today, day:fallback ? next : today,
    before:finished.length, after:upcoming.length,
    upcoming:new Set(upcoming.map(m=>m.id)),
  };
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
