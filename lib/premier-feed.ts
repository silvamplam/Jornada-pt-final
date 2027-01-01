import { dailyReports, liveReports, type Fixture, type Report } from "./liga-match-automation";
import { normalizeAgendaTvText } from "./matchday-agenda-tv-sync";

export type PremierFixture = Pick<Fixture, "id" | "season" | "round_no" | "home" | "away" |
  "kickoff_at" | "status" | "home_score" | "away_score" | "minute" | "live_base_minute" | "is_clock_running">
  & {home_slug?:string | null; away_slug?:string | null};
export type PremierReport = Report & {confirmation:"zerozero" | "espn-summary"};
type Reader = (url:string) => Promise<string>;
type Reports = Map<string,Report | null>;

const api = "https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/";
const lisbon = new Intl.DateTimeFormat("sv-SE", {timeZone:"Europe/Lisbon",year:"numeric",month:"2-digit",day:"2-digit"});
// Keep these spellings local to the English league. No partial matches: the
// city alone cannot distinguish Manchester City from Manchester United.
const aliases = new Map([
  ["afc bournemouth","bournemouth"], ["brighton","brighton hove albion"],
  ["brighton and hove albion","brighton hove albion"], ["c palace","crystal palace"],
  ["coventry","coventry city"], ["hull","hull city"], ["ipswich","ipswich town"],
  ["leeds","leeds united"], ["m city","manchester city"], ["man city","manchester city"],
  ["m united","manchester united"], ["man utd","manchester united"],
  ["manchester utd","manchester united"], ["man united","manchester united"],
  ["newcastle","newcastle united"], ["n forest","nottingham forest"],
  ["nott m forest","nottingham forest"], ["nottm forest","nottingham forest"],
  ["tottenham","tottenham hotspur"], ["spurs","tottenham hotspur"],
]);
function club(name:string) {
  const clean = normalizeAgendaTvText(name).replace(/ fc$/, "");
  return aliases.get(clean) ?? clean;
}
function pair(home:string, away:string) {
  return club(home)+"|"+club(away);
}
function index(source: Reports) {
  const reports: Reports = new Map();
  for (const [id, report] of source) {
    const [home,away] = id.split("|");
    const k = pair(home,away);
    reports.set(k,reports.has(k) ? null : report);
  }
  return reports;
}

function agrees(score:Report, check:Report | null | undefined) {
  return !!check && score.date===check.date && score.home===check.home && score.away===check.away &&
    score.phase===check.phase && (score.phase!=="live" ||
      ((score.minute<=45)===(check.minute<=45) && Math.abs(score.minute-check.minute)<=3));
}

// If the independent round page is unavailable, check the exact event's
// match centre. This is a second document from ESPN, not a second publisher.
// Never use this fallback to overrule contradictory reports.
function centreAgrees(raw:string,m:PremierFixture,k:string,report:Report) {
  const {header} = JSON.parse(raw);
  const event = report.feed ?? report.finalFeed;
  const game = header?.competitions?.[0];
  if (!event || !game || header.competitions.length!==1 || header.id!==event.event ||
      game.id!==event.event || Date.parse(game.date)!==event.kickoff ||
      header.league?.slug!=="eng.1" || header.season?.year!==Number(m.season.slice(0,4))) return false;
  const eventData = {id:header.id, date:game.date, season:header.season, status:game.status, competitions:[game]};
  const rawCheck = JSON.stringify({leagues:[header.league],events:[eventData]});
  const check = index(dailyReports(rawCheck,m.season,"eng.1")).get(k);
  const feed = check?.feed ?? check?.finalFeed;
  return !!feed && feed.home===event.home && feed.away===event.away && agrees(report,check);
}

function plausible(m:PremierFixture,r:Report,now:Date) {
  const kickoff = Date.parse(m.kickoff_at);
  const age = (now.getTime()-kickoff)/60000;
  const feed = r.feed ?? r.finalFeed;
  if (feed?.kickoff!==kickoff || r.date!==lisbon.format(kickoff) ||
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
export async function premierReports(matches:readonly PremierFixture[], now:Date, read:Reader) {
  const result = new Map<string,PremierReport>();
  const cache = new Map<string,Promise<Reports>>();
  function once(url:string, parse:(raw:string)=>Reports) {
    let pending = cache.get(url);
    if (!pending) {
      pending = read(url).then(raw=>index(parse(raw))).catch(()=>new Map<string,Report | null>());
      cache.set(url,pending);
    }
    return pending;
  }
  const eligible = matches.filter(m=>{
    const age = (now.getTime()-Date.parse(m.kickoff_at))/60000;
    return age>=0 && age<=300 && Number.isInteger(m.round_no) && m.round_no>0 && m.round_no<=38 &&
      (m.status==="scheduled" || m.status==="halftime" || (m.status==="live" && m.is_clock_running));
  });
  const identity = (m:PremierFixture)=>pair(m.home_slug || m.home,m.away_slug || m.away);
  await Promise.all(eligible.map(async m=>{
    const k = identity(m);
    if (eligible.some(other=>other!==m && (other.id===m.id || identity(other)===k))) return;
    const day = lisbon.format(Date.parse(m.kickoff_at)).replaceAll("-","");
    const round = "https://www.zerozero.pt/competicao/liga-inglesa?jornada_in="+m.round_no;
    const season = m.season.replace(/\/20(\d\d)$/, "/$1");
    const [scores, second] = await Promise.all([
      once(api+"scoreboard?dates="+day, raw=>dailyReports(raw,season,"eng.1")),
      once(round, raw=>liveReports(raw,m.round_no,season)),
    ]);
    const score = scores.get(k);
    if (!score || !plausible(m,score,now)) return;
    const feed = score.feed ?? score.finalFeed;
    if (!feed) return;
    if (second.has(k)) {
      if (!agrees(score,second.get(k))) return;
    } else {
      try {
        const raw = await read(api+"summary?event="+feed.event);
        if (!centreAgrees(raw,m,k,score)) return;
      } catch { return; }
    }
    const last = feed.goals?.at(-1);
    if (last && last.minute>score.minute+1) return;
    result.set(m.id,{...score, goals:feed.goals, confirmation:second.has(k)?"zerozero":"espn-summary"});
  }));
  return result;
}
