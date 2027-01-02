import { load } from "cheerio";
import { confirmedGoals, type ScoringPlay, type Goal } from "./liga-match-report";
import { getPublicLiveMinute } from "./live-match-clock";
import { canonicalAgendaTeamKey, normalizeAgendaTvText } from "./matchday-agenda-tv-sync";
import { classifyVideoSummaryTitle, cleanRoundupTitleFromYouTube } from "./match-video-summary-matcher";
import { parseVsportsMatchdayDiscoveries } from "./vsports-video-summary-discovery";

export type Fixture = {
  competition_slug?: string;
  photoGoals?: Goal[];
  coverage?: import("./liga-match-lineups").Coverage | null;
  stories?: import("./liga-match-copy").DeskReference[] | null;
  archive?: import("./liga-match-photos").Archive[] | null;
  id: string; matchday_id: string; season: string; round_no: number;
  home: string; away: string; kickoff_at: string;
  status: "scheduled" | "live" | "halftime" | "finished";
  home_score: number | null; away_score: number | null;
  live_revision: number; minute: number | null; live_base_minute: number | null;
  live_started_at: string | null; is_clock_running: boolean | null;
};

function team(name: string) {
  const key = canonicalAgendaTeamKey(name);
  // Only in the Liga feed. "Viseu" is also a city and must not affect
  // general editorial searches or other competitions.
  if (key === "sporting braga" || key === "sporting de braga") return "braga";
  if (key === "sporting lisbon") return "sporting";
  if (key === "gd estoril praia") return "estoril";
  if (key === "viseu" || key === "ac viseu" || key === "a de viseu" || key === "academico de viseu fc") return "academico";
  if (key === "c d nacional") return "nacional";
  if (key === "estrela") return "estrela amadora";
  if (key === "s clara" || key === "cd santa clara") return "santa clara";
  if (key === "vitoria de guimaraes") return "vitoria sc";
  return key;
}

export const key = (home: string, away: string) => team(home) + "|" + team(away);
const lisbonDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Lisbon" });

type Score = { home: number; away: number };
export type LigaFeed = { event: string; home: string; away: string; kickoff: number; goals?: Goal[] };
export type Report = Score & { feed?: LigaFeed; finalFeed?: LigaFeed; advance?: Pick<LigaFeed,"kickoff"|"goals">; phase: "live" | "halftime" | "finished"; minute: number; added: boolean; date: string; goals?: Goal[] };
type Board = Score & { live: boolean; url: string | null };
function score(text: string): Score | null {
  const pair = /^(\d{1,2})\s*[-–]\s*(\d{1,2})$/.exec(text.trim());
  return pair ? { home: Number(pair[1]), away: Number(pair[2]) } : null;
}

function unique<T>(map: Map<string, T | null>, id: string, value: T) {
  map.set(id, map.has(id) ? null : value);
}

// The round view contains other competitions, a table and the following round.
// Only use the selected match list and an explicit live state, never the kick-off time.
export function liveReports(html: string, round: number, season: string, pairKey = key) {
  const reports = new Map<string, Report | null>();
  const $ = load(html);
  if (!$("title").text().includes(season)
      || !$(".round h3").toArray().some(el => normalizeAgendaTvText($(el).text()) === "jornada " + round)) return reports;
  $("td.result_live,td.result").each((_, el) => {
    const cell = $(el);
    const row = cell.closest("tr");
    const teams = row.find("td.text a[href*='/equipa/']").map((_, a) => $(a).text().trim()).get();
    const href = cell.find("a[href]").first().attr("href") || "";
    const path = /^\/(live-ao-minuto|jogo)\/(\d{4}-\d\d-\d\d)-[^/]+\/(\d+)\/?$/.exec(href);
    if (!path || teams.length !== 2 || cell.attr("id") !== "tdl_" + path[3]) return;
    const ongoing = cell.hasClass("result_live");
    const result = score(ongoing ? cell.find(".live_ml").text() : cell.children("a").text());
    if (!result) return;
    const base = { ...result, date: path[2] };
    const pair = pairKey(teams[0], teams[1]);
    if (!ongoing && path[1] === "jogo") {
      unique<Report>(reports, pair, { ...base, phase: "finished", minute: 90, added: false });
      return;
    }
    const label = row.find(".zzlive_min").text().trim();
    if (/^(intervalo|int\.?|ht|interv\.?)$/i.test(label)) {
      unique<Report>(reports, pair, { ...base, phase: "halftime", minute: 45, added: false });
      return;
    }
    const clock = /^(\d{1,2})\s*['’′]?\s*(?:\+\s*(\d{1,2})\s*['’′]?)?$/.exec(label);
    if (!clock || !ongoing || Number(clock[1]) < 1 || Number(clock[1]) > 99) return;
    unique<Report>(reports, pair, { ...base, phase: "live",
      minute: Number(clock[1]), added: Boolean(clock[2]) });
  });
  return reports;
}

const calendarDay=new Intl.DateTimeFormat("pt-PT",{timeZone:"Europe/Lisbon",weekday:"long",day:"numeric",month:"long"});
export function vsportsBoard(html: string, fixtures:Fixture[] = []) {
  const $ = load(html);
  const boards = new Map<string, Board | null>();
  // During a catalogue rebuild even an active game can have href="".
  // Validate the round page, day and participants before using its live
  // score. A missing link never supplies a video, a final result or a URL.
  const source=URL.parse($('meta[property="og:url"]').attr("content")??"");
  const round=source && ["https://www.vsports.pt","https://vsports.pt"].includes(source.origin)
    && /^\/(?:liga|vsports)\/competicao\/i-liga\/\d+\/jornadas\/\d+$/.test(source.pathname)
    ? $('a[href="'+source.pathname+'"]') : null;
  $(".gameDay a[href] .gameMatch").each((_, el) => {
    const card = $(el);
    const result = score(card.find(".gameTime h4").text());
    const href = card.closest("a").attr("href");
    if (!result || href===undefined) return;
    const home = card.find(".homeTeam p").text();
    const away = card.find(".awayTeam p").text();
    const live = /\bLIVE\b/i.test(card.find(".gameInfo").text());
    const pair=key(home,away);
    if (href==="") {
      if (!live || !round || round.length!==1 || !home || !away) return;
      const matches=fixtures.filter(m=>key(m.home,m.away)===pair);
      if (matches.length!==1) return;
      const m=matches[0], date=new Date(m.kickoff_at);
      const season=m.season.replace(/\/(\d\d)$/,"/20$1");
      if (!Number.isFinite(date.getTime()) || $("head > title").text().trim()!=="Época "+season+" - Liga Portugal Betclic"
          || round.text().trim()!==m.round_no+"ª Jornada"
          || normalizeAgendaTvText(card.closest(".gameDay").children("h4").text())!==normalizeAgendaTvText(calendarDay.format(date))) return;
      unique<Board>(boards,pair,{...result,live,url:null});
      return;
    }
    const url = URL.parse(href, "https://vsports.pt");
    if (!url || url.origin !== "https://vsports.pt" || !/^\/(liga|vsports)\/jogo\/i-liga\/[^/]+\/\d+\/?$/.test(url.pathname)) return;
    unique<Board>(boards, pair, { ...result, live, url: url.href });
  });
  return boards;
}

// The round list can lag the individual VSPORTS report. The URL must come
// from this round's unique live card. Require its heading AND latest goal to
// agree with the other provider, including the scorer and the goal minute.
export function corroboratedGoal(html:string,match:Fixture,r:Report) {
  const g=r.feed?.goals?.at(-1);
  if (!g || r.feed?.kickoff!==Date.parse(match.kickoff_at) || r.phase!=="live") return false;
  const $=load(html);
  const title=/^(.+?)\s+(\d{1,2})-(\d{1,2})\s+(.+)$/.exec($("title").first().text().trim());
  if (!title || key(title[1],title[4])!==key(match.home,match.away) || +title[2]!==r.home || +title[3]!==r.away) return false;
  const goal=$(".game-report__subtitle").filter((_,el)=>/^Golo!/.test($(el).text().trim())).first();
  const line=/^Golo!+\s+(.+?) (\d+), (.+?) (\d+)\. (.+)/.exec(goal.text().trim());
  if (!line || key(line[1],line[3])!==key(match.home,match.away) || +line[2]!==r.home || +line[4]!==r.away) return false;
  const content=goal.closest(".game-report__content");
  const stamp=content.siblings(".game-report__time").text().trim().replace(/\s/g,"").replace(/[’′]/g,"'");
  const name=normalizeAgendaTvText(g.player);
  const titles=content.find(".game-report__title");
  const actor=normalizeAgendaTvText(titles.first().text());
  // A report may begin with the move or the assist. Only the scorer field
  // of this goal can replace an explicit byline at the start of the text.
  if (!name || titles.length>1 || (actor && actor!==name) ||
      (!actor && !(normalizeAgendaTvText(line[5])+" ").startsWith(name+" "))) return false;
  const description=normalizeAgendaTvText(line[5]);
  if (/\b(anulado|invalidado|revertido|em analise|autogolo|fora de jogo|por confirmar)\b/.test(description)) return false;
  return stamp===g.minute+(g.added?"+"+g.added:"")+"'";
}

// The round list can still say LIVE after the match report records the whistle.
// Only the latest entry for this exact fixture may override that flag.
export function corroboratedFullTime(html:string, url:string, match:Fixture, r:Report) {
  const kickoff=Date.parse(match.kickoff_at);
  if (r.phase!=="finished" || r.finalFeed?.kickoff!==kickoff ||
      (match.coverage?.bodySource && match.coverage.bodySource!==r.finalFeed.event)) return false;
  const $=load(html);
  const pair=key(match.home,match.away);
  const title=/^(.+?)\s+(\d{1,2})-(\d{1,2})\s+(.+)$/.exec($("title").first().text().trim());
  if (!title || key(title[1],title[4])!==pair || +title[2]!==r.home || +title[3]!==r.away) return false;
  const last=$(".game-report").first();
  const stamp=last.find(".game-report__time").text().trim();
  if (!/^90['’′](?:\+\d{1,2}['’′]?)?$/.test(stamp)) return false;
  const line=/^Final segunda parte, (.+?) (\d{1,2}), (.+?) (\d{1,2})\.$/.exec(last.find(".game-report__title").text().trim());
  if (!line || key(line[1],line[3])!==pair || +line[2]!==r.home || +line[4]!==r.away) return false;
  const events=$('script[type="application/ld+json"]').toArray().flatMap(el=>{
    try {
      const event=JSON.parse($(el).text());
      return event?.["@type"]==="SportsEvent" ? [event] : [];
    } catch { return []; }
  });
  const event=events[0];
  return events.length===1 && typeof event.startDate==="string" && Date.parse(event.startDate)===kickoff &&
    typeof event.url==="string" && event.url.replace("https://www.vsports.pt/","https://vsports.pt/")===url &&
    typeof event.homeTeam?.name==="string" && typeof event.awayTeam?.name==="string" &&
    key(event.homeTeam.name,event.awayTeam.name)===pair;
}

export function clockChange(match: Fixture, reports: ReturnType<typeof liveReports>,
  boards: ReturnType<typeof vsportsBoard>, now: Date) {
  const pair = key(match.home,match.away);
  const r = reports.get(pair);
  const b = boards.get(pair);
  const age = (now.getTime() - Date.parse(match.kickoff_at)) / 60000;
  if (!r || !b || !Number.isFinite(age) || age < 0 || age > 300 || match.status === "finished"
    || (b.url===null && ((r.feed??r.advance)?.kickoff!==Date.parse(match.kickoff_at) || r.phase==="finished"))
    || r.date !== lisbonDate.format(new Date(match.kickoff_at))
    || r.home !== b.home || r.away !== b.away
    || (match.status === "live" && !match.is_clock_running)) return null;
  // Three independent conditions for full time. Do not treat half time or a
  // disappearing clock as the end of the game.
  if (r.phase === "finished" && (b.live || age < 90)) return null;
  if (r.phase === "live" && (!b.live || r.minute > age + 3)) return null;
  if (r.phase === "halftime" && (age < 43 || (match.live_base_minute ?? 0) > 45)) return null;
  if (r.phase === "live" && r.minute <= 45 &&
      (match.status === "halftime" || (match.live_base_minute ?? 0) > 45)) return null;
  if (r.phase === "live" && match.status === "halftime" && (r.added || age < 54)) return null;
  return confirmedClockChange(match,r,now);
}

// Each league verifies the report against its own sources first. The clock
// tolerance and the treatment of added time are shared by both competitions.
export function confirmedClockChange(match: Fixture, r: Report, now: Date) {
  const age = (now.getTime() - Date.parse(match.kickoff_at)) / 60000;
  const time = getPublicLiveMinute(match, now);
  // A feed may hold at 45 or 90 while the referee plays added time.
  const atBoundary = (r.minute === 45 || r.minute === 90) && time !== null && time >= r.minute;
  const syncClock = r.phase === "live" && (match.status !== "live" || time === null
    || (!r.added && !atBoundary && Math.abs(time - r.minute) > 1)
    || (!r.added && r.minute > 45 && (match.live_base_minute ?? 0) <= 45 && age > 55));
  if (match.status === r.phase && match.home_score === r.home && match.away_score === r.away && !syncClock) return null;
  return {
    status: r.phase, home_score: r.home, away_score: r.away, is_clock_running: r.phase === "live",
    ...(r.phase !== "live" || syncClock
      ? { minute: r.minute, live_base_minute: r.minute, live_started_at: r.phase === "live" ? now.toISOString() : null }
      : {})
  };
}

export function fullSummary(match: Fixture, items: ReturnType<typeof parseVsportsMatchdayDiscoveries>, now: Date) {
  if (match.status !== "finished" || match.home_score === null || match.away_score === null) return null;
  const matches = new Map<string, typeof items[number]>();
  for (const item of items) {
    if (!item.vsportsEmbedUrl || !item.publishedAt || !/^\d+$/.test(item.sourceItemId)
        || classifyVideoSummaryTitle(item.title) !== "full") continue;
    const stamp = Date.parse(item.publishedAt);
    const age = stamp - Date.parse(match.kickoff_at);
    if (!Number.isFinite(age) || age < -7200000 || age > 14 * 86400000 || stamp > now.getTime()+7200000) continue;
    const competition = /^Liga Portugal Betclic\s*\(\s*(\d+)\s*[ªa.]*\s*J\s*\)\s*:\s*Resumo\s+/i.exec(item.title);
    if (!competition || Number(competition[1]) !== match.round_no) continue;
    const fixture = /^(.+?)\s+(\d{1,2})\s*[-–—]\s*(\d{1,2})\s+(.+)$/.exec(item.title.slice(competition[0].length).trim());
    if (!fixture || key(fixture[1],fixture[4]) !== key(match.home,match.away)
        || Number(fixture[2]) !== match.home_score || Number(fixture[3]) !== match.away_score) continue;
    const url = URL.parse(item.vsportsEmbedUrl);
    const source = URL.parse(item.sourceUrl);
    if (url?.origin !== "https://vsports.pt" || !/^\/(liga|vsports)\/embd\//.test(url.pathname)
        || !source || !["https://vsports.pt","https://ligaportugal.vsports.pt"].includes(source.origin)
        || !/^\/(liga|vsports)\/vod\//.test(source.pathname)
        || ![url,source].every(u => u.pathname.endsWith("-" + item.sourceItemId))) continue;
    matches.set(item.sourceItemId,item);
  }
  if (matches.size !== 1) return null;
  const [item] = matches.values();
  return { p_match: match.id, p_round: match.matchday_id, p_revision: match.live_revision,
    p_home: match.home_score, p_away: match.away_score, p_video: item.sourceItemId,
    p_source: item.sourceUrl, p_player: item.vsportsEmbedUrl!, p_image: item.thumbnailUrl,
    p_title: item.title, p_caption: cleanRoundupTitleFromYouTube(item.title), p_published: item.publishedAt };
}

type Side = { homeAway: string; score: string; team?: { id?: string; displayName: string } };
type Event = {
  id?: string; date: string; season?: { year: number }; competitions?: { id?:string; competitors?: Side[]; details?: ScoringPlay[] }[];
  status?: { period?: number; type?: { name: string; completed?: boolean }; displayClock?: string };
};

// The public daily scoreboard includes the actual match period. A scheduled,
// delayed, suspended or cancelled game must never start a clock.
export function dailyReports(raw: string, season: string, league: "por.1" | "eng.1" | "esp.1" | "ita.1" | "ger.1" | "fra.1" = "por.1", pairKey = key) {
  const reports = new Map<string, Report | null>();
  const data = JSON.parse(raw) as { leagues?: { slug: string }[]; events?: Event[] };
  if (data.leagues?.length !== 1 || data.leagues[0].slug !== league || !Array.isArray(data.events)) return reports;
  for (const game of data.events) {
    if (game.season?.year !== Number(season.slice(0, 4)) || !Number.isFinite(Date.parse(game.date))) continue;
    const teams = game.competitions?.[0]?.competitors;
    if (!Array.isArray(teams) || teams.length !== 2) continue;
    const h = teams.find(t => t.homeAway === "home");
    const a = teams.find(t => t.homeAway === "away");
    if (!h?.team?.displayName || !a?.team?.displayName || !/^\d{1,2}$/.test(h.score) || !/^\d{1,2}$/.test(a.score)) continue;
    const pair = pairKey(h.team.displayName, a.team.displayName);
    const base = { date: lisbonDate.format(new Date(game.date)), home: Number(h.score), away: Number(a.score) };
    const fixture = game.competitions?.[0];
    const feed = game.id && /^\d{4,14}$/.test(game.id) && fixture?.id===game.id
      && h.team.id && a.team.id && h.team.id!==a.team.id
      ? {event:game.id,home:h.team.id,away:a.team.id,kickoff:Date.parse(game.date),
        goals:confirmedGoals(fixture.details,h.team.id,a.team.id,base.home,base.away)}
      : undefined;
    const state = game.status?.type;
    if (state?.name === "STATUS_FULL_TIME" && state.completed) {
      const goals = feed ? feed.goals : confirmedGoals(fixture?.details, h.team.id, a.team.id, base.home, base.away);
      unique<Report>(reports, pair, { ...base, phase: "finished", minute: 90, added: false,
        ...(goals ? { goals } : {}), ...(feed && (goals || league !== "por.1") ? {finalFeed:feed} : {}) });
    } else if (state?.name === "STATUS_HALFTIME" || state?.name === "STATUS_HALF_TIME") {
      unique<Report>(reports, pair, { ...base, ...(feed ? {feed} : {}), phase: "halftime", minute: 45, added: false });
    } else if (state?.name === "STATUS_FIRST_HALF" || state?.name === "STATUS_SECOND_HALF"
        || (state?.name === "STATUS_IN_PROGRESS" && (game.status?.period === 1 || game.status?.period === 2))) {
      const first = state.name === "STATUS_FIRST_HALF" || (state.name === "STATUS_IN_PROGRESS" && game.status?.period === 1);
      const clock = /^(\d{1,2})['’]?(?:\s*\+\s*(\d{1,2})['’]?)?$/.exec(game.status?.displayClock?.trim() ?? "");
      if (!clock) continue;
      const minute = Number(clock[1]);
      if ((first && minute > 45) || (!first && (minute < 45 || minute > 90))) continue;
      unique<Report>(reports, pair, { ...base, ...(feed ? {feed} : {}), phase: "live", minute: Math.max(first ? 1 : 46, minute),
        added: Boolean(clock[2]) });
    }
  }
  return reports;
}
