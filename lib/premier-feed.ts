import { dailyReports, liveReports, type Fixture, type Report } from "./liga-match-automation";
import { clubKey } from "./league-live-club";
import { segundaReports } from "./segunda-live";

export type PremierFixture = Pick<Fixture, "id" | "season" | "round_no" | "home" | "away" |
  "kickoff_at" | "status" | "home_score" | "away_score" | "minute" | "live_base_minute" | "is_clock_running">
  & {competition_slug?:string; home_slug?:string | null; away_slug?:string | null};
export type PremierReport = Report & {confirmation:"zerozero" | "espn-summary" | "vsports"};
type Reader = (url:string, navigation?:boolean) => Promise<string>;
type Reports = Map<string,Report | null>;

const sources = {
  "premier-league": {code:"eng.1", round:"liga-inglesa", rounds:38},
  "la-liga": {code:"esp.1", round:"liga-espanhola", rounds:38},
  "serie-a": {code:"ita.1", round:"liga-italiana", rounds:38},
  "bundesliga": {code:"ger.1", round:"liga-alema", rounds:34},
  "ligue-1": {code:"fra.1", round:"liga-francesa", rounds:34},
} as const;
type League = keyof typeof sources;
const second = "liga-portugal-2";
export function isScoreLeague(slug:string):slug is League | typeof second {
  return slug === second || Object.hasOwn(sources,slug);
}
const lisbon = new Intl.DateTimeFormat("sv-SE", {timeZone:"Europe/Lisbon",year:"numeric",month:"2-digit",day:"2-digit"});
const leagueOf = (m:PremierFixture) => m.competition_slug ?? "premier-league";
const pairKey = (slug:string) => (home:string,away:string) => clubKey(slug,home)+"|"+clubKey(slug,away);
const identity = (m:PremierFixture) => pairKey(leagueOf(m))(m.home_slug || m.home,m.away_slug || m.away);

function agrees(score:Report, check:Report | null | undefined) {
  return !!check && score.date===check.date && score.home===check.home && score.away===check.away &&
    score.phase===check.phase && (score.phase!=="live" ||
      ((score.minute<=45)===(check.minute<=45) && Math.abs(score.minute-check.minute)<=3));
}

// If the independent round page is unavailable, check the exact event's
// match centre. This is a second document from ESPN, not a second publisher.
// Never use this fallback to overrule contradictory reports.
function centreAgrees(raw:string,m:PremierFixture,k:string,report:Report,slug:League) {
  const {header} = JSON.parse(raw);
  const event = report.feed ?? report.finalFeed;
  const game = header?.competitions?.[0];
  if (!event || !game || header.competitions.length!==1 || header.id!==event.event ||
      game.id!==event.event || Date.parse(game.date)!==event.kickoff ||
      header.league?.slug!==sources[slug].code || header.season?.year!==Number(m.season.slice(0,4))) return false;
  const eventData = {id:header.id, date:game.date, season:header.season, status:game.status, competitions:[game]};
  const rawCheck = JSON.stringify({leagues:[header.league],events:[eventData]});
  const check = dailyReports(rawCheck,m.season,sources[slug].code,pairKey(slug)).get(k);
  const feed = check?.feed ?? check?.finalFeed;
  return !!feed && feed.home===event.home && feed.away===event.away && agrees(report,check);
}

function plausible(m:PremierFixture,r:Report,now:Date) {
  const kickoff = Date.parse(m.kickoff_at);
  const age = (now.getTime()-kickoff)/60000;
  const feed = r.feed ?? r.finalFeed;
  if ((leagueOf(m)!==second && feed?.kickoff!==kickoff) || r.date!==lisbon.format(kickoff) ||
      r.home<(m.home_score ?? 0) || r.away<(m.away_score ?? 0)) return false;
  if (r.phase==="finished") return age>=90;
  const previous = m.live_base_minute ?? m.minute ?? 0;
  if (r.phase==="halftime") return age>=43 && previous<=45;
  if (r.minute>age+3 || (r.minute>45 && age<54)) return false;
  if (r.minute<=45 && (previous>45 || m.status==="halftime")) return false;
  return previous<=r.minute+2;
}

// The caller supplies only the fixtures eligible for coverage and the same
// bounded, allowlisted reader as the Liga worker. Share day and round reads.
export async function leagueReports(matches:readonly PremierFixture[], now:Date, read:Reader) {
  const result = new Map<string,PremierReport>();
  const cache = new Map<string,Promise<Reports>>();
  function once(url:string, parse:(raw:string)=>Reports) {
    let pending = cache.get(url);
    if (!pending) {
      pending = read(url).then(parse).catch(()=>new Map<string,Report | null>());
      cache.set(url,pending);
    }
    return pending;
  }
  const eligible = matches.filter(m=>{
    const age = (now.getTime()-Date.parse(m.kickoff_at))/60000;
    const slug = leagueOf(m);
    return isScoreLeague(slug) && age>=0 && age<=300 && Number.isInteger(m.round_no) && m.round_no>0 &&
      m.round_no<=(slug===second ? 34 : sources[slug].rounds) &&
      (m.status==="scheduled" || m.status==="halftime" || (m.status==="live" && m.is_clock_running));
  });
  const distinct = eligible.filter((m,i)=>!eligible.some((other,j)=>i!==j && (other.id===m.id ||
    (leagueOf(other)===leagueOf(m) && identity(other)===identity(m)))));
  const pt = distinct.filter(m=>leagueOf(m)===second);
  async function checkSecond() {
    if (!pt.length) return;
    const reports = await segundaReports(pt,now,read);
    for (const m of pt) {
      const report = reports.get(m.id);
      if (report && plausible(m,report,now)) result.set(m.id,report);
    }
  }
  async function check(m:PremierFixture) {
    const slug = leagueOf(m);
    if (!isScoreLeague(slug) || slug===second) return;
    const source = sources[slug];
    const api = "https://site.api.espn.com/apis/site/v2/sports/soccer/"+source.code+"/";
    const k = identity(m);
    const day = lisbon.format(Date.parse(m.kickoff_at)).replaceAll("-","");
    const round = "https://www.zerozero.pt/competicao/"+source.round+"?jornada_in="+m.round_no;
    const season = m.season.replace(/\/20(\d\d)$/, "/$1");
    const [scores, other] = await Promise.all([
      once(api+"scoreboard?dates="+day, raw=>dailyReports(raw,season,source.code,pairKey(slug))),
      once(round, raw=>liveReports(raw,m.round_no,season,pairKey(slug))),
    ]);
    const score = scores.get(k);
    if (!score || !plausible(m,score,now)) return;
    const feed = score.feed ?? score.finalFeed;
    if (!feed) return;
    if (other.has(k)) {
      if (!agrees(score,other.get(k))) return;
    } else {
      const raw = await read(api+"summary?event="+feed.event);
      if (!centreAgrees(raw,m,k,score,slug)) return;
    }
    const last = feed.goals?.at(-1);
    if (last && last.minute>score.minute+1) return;
    result.set(m.id,{...score, goals:feed.goals, confirmation:other.has(k)?"zerozero":"espn-summary"});
  }
  // An unavailable match centre or a malformed board affects that source only.
  await Promise.allSettled([checkSecond(), ...distinct.map(check)]);
  return result;
}

// Compatibility with consumers of the original English feed.
export { leagueReports as premierReports };
