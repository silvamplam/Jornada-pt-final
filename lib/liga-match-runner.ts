import { monitorLiga, recordLigaCycle, shouldDefer } from "./jornada-load.server";
import {disputedGoal, goalStillReported, independentGoal, matchNotes, publishedNotes, reportedCancellation, reportedGoal, waitingForKickoff} from "./liga-match-sources";
import { confirmedClips, missingGoal } from "./liga-goal-clips";
import { intervalSummary } from "./liga-match-interval";
import { bicycleGoals, confirmedAdvance, confirmedPeriod, confirmedReversal } from "./liga-live-confirmation";
import { createHash } from "node:crypto";
import { finalAccount, matchBody } from "./liga-match-body";
import { checkFault } from "./liga-match-evidence";
import { scorerName } from "./liga-match-names";
import { liveCopy, livePair, publicClub, type DeskReference } from "./liga-match-copy";
import { clockChange, confirmedClockChange, corroboratedFullTime, corroboratedGoal, dailyReports, fullSummary, key, liveReports, vsportsBoard, type Fixture, type Report } from "./liga-match-automation";
import { coverageSelected, type CoverageFields } from "./match-coverage";
import { isScoreLeague, leagueReports } from "./premier-feed";
import { fixtureNumber, fixtureUrl, lineupCopy, officialSheet, previewFor } from "./liga-match-lineups";
import { firstGoalCopy, provisionalReport, savedBicycle } from "./liga-match-report";
import {
  currentLigaPortugalCompetitionUrl, ligaPortugalSeasonUrl, ligaPortugalMatchdayUrl,
  ligaVsportsCatalogueUrl, parseVsportsMatchdayDiscoveries
} from "./vsports-video-summary-discovery";

type Read = (url: string, navigation?: boolean) => Promise<string>;
type Write = <T>(path: string, init: RequestInit) => Promise<T[]>;
type DeskFixture = Fixture & CoverageFields & {
  competition_slug: string;
  home_slug: string | null;
  away_slug: string | null;
};

const vs = "https://vsports.pt/";
const zz = "https://www.zerozero.pt/";
const espn = "https://site.api.espn.com/";
const liga = "https://www.ligaportugal.pt/";

// Only the navigation pages are stable. Never cache a score or a catalogue of videos.
export const readLigaPage: Read = async (target, navigation = false) => {
  const signal = AbortSignal.timeout(7000);
  let url = new URL(target);
  for (let hop = 0; hop <= 3; hop++) {
    if (![vs, zz, espn, liga, "https://www.abola.pt/", "https://www.record.pt/", "https://ligaportugal.vsports.pt/"].includes(url.origin + "/")
        || url.username || url.password) break;
    const response = await fetch(url, {
      signal, redirect: "manual",
      ...(navigation ? { next: { revalidate: 21600 } } : { cache: "no-store" as const }),
      headers: { Accept: url.origin + "/" === espn ? "application/json" : "text/html", "User-Agent": "Jornada.pt match updates/1.0" },
    });
    const location = response.headers.get("location");
    if (location && response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      url = new URL(location, url);
      continue;
    }
    if (!response.ok || !response.body || Number(response.headers.get("content-length")) > 2_000_000) {
      await response.body?.cancel();
      break;
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let html = "";
    let bytes = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) return html + decoder.decode();
      bytes += value.byteLength;
      if (bytes > 2_000_000) {
        await reader.cancel();
        break;
      }
      html += decoder.decode(value, { stream: true });
    }
    break;
  }
  throw new Error("liga-page-unavailable");
};

async function catalogue(match: Fixture, read: Read) {
  const league = currentLigaPortugalCompetitionUrl(await read(vs, true));
  if (!league) throw new Error("league");
  const competition = await read(league, true);
  const season = ligaPortugalSeasonUrl(competition, match.season);
  if (!season) throw new Error("season");
  const round = ligaPortugalMatchdayUrl(season === league ? competition : await read(season, true), match.round_no);
  const url = round && ligaVsportsCatalogueUrl(round);
  if (!url) throw new Error("round");
  const other = url.replace("/liga/competicao/", "/vsports/competicao/");
  const primary = await read(url).catch(() => "");
  return { html: primary || await read(other), alternate: primary ? other : null };
}

const scoreboard=(date:string)=>espn+"apis/site/v2/sports/soccer/por.1/scoreboard?dates="+date;
const scoreDate=(m:Fixture)=>new Date(m.kickoff_at).toISOString().slice(0,10).replaceAll("-","");

async function liveRound(group: Fixture[], read: Read) {
  const match = group[0];
  const active = group.filter(m => m.status !== "finished");
  const dates = new Set(active.map(scoreDate));
  const reports: ReturnType<typeof dailyReports> = new Map();
  await Promise.all([...dates].map(async date => {
    try {
      const raw = await read(scoreboard(date));
      for (const [id, report] of dailyReports(raw, match.season)) reports.set(id, report);
    } catch { /* The round page can still supply an explicit minute. */ }
  }));
  if (active.some(m => !reports.get(key(m.home, m.away)))) {
    const season = match.season.replace(/\/20(\d\d)$/, "/$1");
    const html = await read(zz + "competicao/liga-portuguesa?jornada_in=" + match.round_no).catch(() => "");
    for (const [id, report] of liveReports(html, match.round_no, season)) {
      if (!reports.has(id)) reports.set(id, report);
    }
  }
  return reports;
}

export function confirmedSummaryPlayer(html: string, id: string) {
  return /^\d+$/.test(id) && /\bdata\.tp\s*=\s*["']resume["']/.test(html)
    && new RegExp('\\bvid\\s*:\\s*["\']' + id + '["\']').test(html);
}

export function liveStory(match: Fixture, group: Fixture[]) {
  const identity = key(match.home,match.away);
  if (group.filter(m => key(m.home,m.away) === identity).length !== 1) return null;
  const found = match.stories?.filter(article => {
    const p = livePair(article.label);
    return p && article.version && key(p.home,p.away) === identity;
  });
  return found?.length === 1 ? found[0] : null;
}

// Identify a game by competition, round, both teams in order and exact kick-off.
// The home page may list only live games. In that case try one route per tick
// and retain a confirmed match number, never a cached team sheet.
async function checkLineups(match: Fixture, group: Fixture[], read: Read, write: Write, now: Date) {
  const c = match.coverage;
  const age = (now.getTime()-Date.parse(match.kickoff_at))/60000;
  if (!c || c.linked || age < -90 || age > 20 || (match.status !== "scheduled" &&
      (match.status !== "live" || c.ready || !match.is_clock_running))) return false;
  const story = liveStory(match,group);
  const target = c.article ? story : previewFor(match);
  if (!target || (c.article ? c.article !== target.id : !!story)) return false;
  if (c.ready && age < -3 && now.getUTCMinutes()%5 !== 0) return false;
  const n = c.source ?? fixtureNumber(await read(liga).catch(() => ""),match)
    ?? 1 + (Math.floor(now.getTime()/60000) % 9);
  const url = fixtureUrl(match,n);
  if (!url) return false;
  const sheet = officialSheet(await read(url),match,n);
  if (!sheet || (!sheet.teams && c.source)) return false;
  const teams = sheet.teams;
  // A partial refresh must not erase a bench already published by the desk.
  if (c.ready && teams && (!teams.homeBench.length || !teams.awayBench.length)) return false;
  const [saved] = await write<{published:boolean; archive?:Fixture["archive"]}>("rpc/liga_lineups_v2", { method:"POST",
    body:JSON.stringify({p_match:match.id,p_round:match.matchday_id,p_kickoff:match.kickoff_at,
      p_version:match.live_revision,p_number:n,p_article:target.id,p_edited:target.version,p_old_label:target.label,
      p_copy:teams ? lineupCopy(match,teams) : null,
      p_players:teams ? {home:teams.home.map(p=>p.id),away:teams.away.map(p=>p.id)} : null }) });
  if (saved?.published && teams) {
    // Use the committed version and image immediately, not the stale preview
    // from the start of this tick. No extra desk read or clock inference.
    match.coverage = { ...c,ready:true,article:target.id,squad:lineupCopy(match,teams).lineups };
    match.archive = saved.archive;
  }
  return !!saved?.published;
}

type ScoreReceipt = { live_revision: number; edited?: string | null; linked?: boolean };
// Only on the confirmed transition to full time. Reuse the match page for
// the video check and keep the original atomic report if detail is late.
async function closingPlays(m:Fixture,r:Report,now:Date,read:Read,url?:string|null) {
  const f=r.finalFeed;
  if (!f || !/^\d{4,14}$/.test(f.event) || f.event!==m.coverage?.bodySource || !m.coverage.article ||
      m.coverage.linked || m.coverage.bodyBlocked || m.coverage.bodyIntroUntil) return;
  let timer:ReturnType<typeof setTimeout>|undefined;
  const deadline=new Promise<undefined>(resolve=>{timer=setTimeout(()=>resolve(undefined),1800);});
  try {
    const raw=await Promise.race([read(espn+"apis/site/v2/sports/soccer/por.1/summary?event="+f.event),deadline]);
    if (!raw) return;
    const notes=raw.includes("var---referee-decision-cancelled") || raw.includes("following a fast break")
      ? await Promise.race([matchNotes(m,r,now,read,url).catch(()=>[]),deadline]) : [];
    return finalAccount(m,r,raw,now,notes);
  } catch { return; }
  finally { clearTimeout(timer); }
}

async function publishUpdate(write: Write, match: Fixture, change: NonNullable<ReturnType<typeof clockChange>>,
  current: DeskReference | null, report?: Report | null, review?:{title:string;subtitle:string}|null,finalPlays?:string) {
  const final = change.status === "finished";
  const retry = match.status === "finished";
  const preview = !current && !retry && !match.coverage?.article ? previewFor(match) : null;
  const story = match.coverage?.linked ? null : current ?? preview;
  const sourceLabel = preview ? "DIRETO | " + publicClub(match.home) + "-" + publicClub(match.away) : story?.label;
  const copy = sourceLabel && liveCopy(sourceLabel,retry ? {} : match,change);
  const instant=copy && report && report.home===change.home_score && report.away===change.away_score
    ? firstGoalCopy(match,report) : null;
  if (copy && review) {
    copy.title=review.title;
    copy.subtitle=review.subtitle;
  } else if (copy && instant) {
    copy.title=instant.title ?? copy.title;
    copy.subtitle=instant.subtitle;
  }
  const restart=match.status==="halftime" && report?.phase==="live" && change.home_score===match.home_score
    && change.away_score===match.away_score;
  if (copy && report && (report.phase==="halftime" || restart) && report.feed?.kickoff===Date.parse(match.kickoff_at)
      && report.feed.goals?.length) {
    const summary=intervalSummary([publicClub(match.home),publicClub(match.away)],[report.home,report.away],
      report.feed.goals.map((g,i)=>({...g,player:scorerName(match,g),way:g.penalty?"de penálti":g.freeKick?"de livre direto":savedBicycle(match,g,i)?"de bicicleta":""})),
      [{shots:null,on:null},{shots:null,on:null}],[]);
    if (summary) { if (!restart) copy.title=summary.title; copy.subtitle=summary.subtitle; }
  }
  const event = change.status !== match.status || change.home_score !== match.home_score
    || change.away_score !== match.away_score;
  let missed = false;
  if (story && copy && (event || retry)) {
    try {
      const article = final ? provisionalReport(match,change.home_score,change.away_score,report,finalPlays) : null;
      const [row] = await write<ScoreReceipt>(final || preview ? "rpc/liga_event_v1" : "rpc/liga_score_copy_v1", { method:"POST",
        body: JSON.stringify({ p_match:match.id, p_round:match.matchday_id, p_kickoff:match.kickoff_at,
          p_version:match.live_revision, p_status:match.status, p_change:change, p_article:story.id,
          p_old_label:story.label, p_edited:story.version, p_label:copy.label,
          p_title:article?.title ?? copy.title, p_subtitle:article?.subtitle ?? copy.subtitle,
          ...(final || preview ? { p_report:article?.body ?? null,p_preview:!!preview } : {}) }) });
      // If the story was edited, pass its new version to the existing photo
      // replacement guard. An intervening manual edit will still take priority.
      if (row?.edited && match.archive) {
        match.archive = match.archive.map(a => a.id === story.id && a.version === story.version
          ? { ...a, label:copy.label, version:row.edited!,
            ...(final && row.linked ? {closeTitle:article?.title ?? copy.title} : {}) } : a);
      }
      if (final && row?.linked && row.edited) {
        match.coverage = {...match.coverage,article:story.id,linked:true};
        match.archive = match.archive?.filter(a => a.id===story.id && a.closeTitle && a.version===row.edited);
      }
      if (row?.edited && !final) {
        const updated={id:story.id,label:copy.label,version:row.edited};
        match.stories=[...(match.stories??[]).filter(s=>s.id!==story.id),updated];
        if (preview) match.coverage={...match.coverage,article:story.id};
        if (change.home_score<(match.home_score??0) || change.away_score<(match.away_score??0)) {
          match.coverage={...match.coverage,bodyHash:undefined,bodyFault:undefined,bodyCursor:undefined,techniques:undefined};
        }
      }
      if (row) return { row, missed: !row.edited };
      missed = true;
    } catch {
      // A failure in the editorial write must not freeze the public clock.
      // The same version guard also protects against a lost response after commit.
      missed = true;
    }
  }
  if (retry) return { row:undefined,missed };
  const path = "matches?id=eq." + match.id + "&matchday_id=eq." + match.matchday_id
    + "&kickoff_at=eq." + encodeURIComponent(match.kickoff_at) + "&status=eq." + match.status
    + "&manual_override=is.true&live_revision=eq." + match.live_revision + "&select=live_revision";
  const [row] = await write<ScoreReceipt>(path, { method: "PATCH", body: JSON.stringify(change) });
  return { row, missed };
}

async function updateArticle(match:Fixture,group:Fixture[],r:Report,now:Date,read:Read,write:Write,
  counters:{checked:number;changed:number;headings:number;failed:number},gameUrl?:string|null) {
  const story=liveStory(match,group), c=match.coverage;
  if (!r.feed || r.phase!==match.status || match.home_score!==r.home || match.away_score!==r.away
    || (match.status!=="halftime" && (match.status!=="live" || !match.is_clock_running))
    || !story || !story.label.startsWith("DIRETO | ") || c?.article!==story.id || c.linked || c.bodyBlocked
    || r.feed.kickoff!==Date.parse(match.kickoff_at)) return;
  match.photoGoals=r.feed.goals;
  counters.checked++;
  const raw=await read(espn+"apis/site/v2/sports/soccer/por.1/summary?event="+r.feed.event);
  let body=matchBody(match,r,raw,now);
  if (!body) return;
  const [fault,finishes,notes]=await Promise.all([
    body.check ? checkFault(match,body.check,read,now).catch(()=>null) : null,
    body.volleys ? bicycleGoals(match,r,body.volleys,read).catch(()=>undefined) : undefined,
    publishedNotes(match,r,now,read,gameUrl,body.sources.join(",")).catch(()=>[])
  ]);
  if (fault || finishes?.size || notes.length)
    body=matchBody(match,r,raw,now,fault??c.bodyFault,finishes,notes)??body;
  if (body.text.length>24000 || body.sources.length>256) { counters.failed++; return; }
  if (body.fault) match.coverage={...c,bodyFault:body.fault};
  const hash=createHash("sha256").update(body.text+"\n\n").digest("hex");
  const techniques=body.sources.filter(k=>k.startsWith("bike:"));
  if (hash===c.bodyHash && techniques.every(k=>c.techniques?.includes(k))) return;
  const [saved]=await write<{edited:string;heading:boolean}>("rpc/liga_write_body_v1", {method:"POST",
    headers: { "x-jornada-live-queue": "v1" },
    body:JSON.stringify({p_match:match.id,p_round:match.matchday_id,p_kickoff:match.kickoff_at,
      p_version:match.live_revision,p_status:match.status,p_home:r.home,p_away:r.away,p_article:story.id,
      p_label:story.label,p_edited:story.version,p_source:r.feed.event,p_cursor:body.cursor,p_keys:body.sources,
      p_text:body.text,p_title:body.title??null,p_subtitle:body.subtitle??null,p_fault:body.fault??null})});
  if (!saved?.edited) return;
  counters.changed++;
  if (saved.heading) counters.headings++;
  match.coverage={...match.coverage,bodyHash:hash,techniques,bodyCursor:body.cursor,bodySource:r.feed.event,
    hadShotBalance:body.sources.includes("shots"),bodyFault:body.fault};
  match.stories=match.stories?.map(a=>a.id===story.id && a.version===story.version
    ? {...a,version:saved.edited} : a);
  if (match.archive) match.archive=match.archive.map(a=>a.id===story.id && a.version===story.version
    ? {...a,version:saved.edited} : a);
}

// The intermediate check skips the desk, videos, lineups and live photos.
// A newly confirmed final can still request its own closing photograph.
async function halfStep(start:Date) {
  const remaining=start.getTime()+15000-Date.now();
  if (remaining>15000 || remaining< -3000) return null;
  if (remaining>0) await new Promise(resolve=>setTimeout(resolve,remaining));
  return Date.now()-start.getTime()<=18000 ? new Date() : null;
}

async function processLeagueScores(matches: DeskFixture[], write: Write, read: Read, now: Date, stale: Set<string>) {
  const result = { confirmed:0, clocks:0, failedCount:0 };
  if (!matches.length) return result;
  const reports = await leagueReports(matches, now, read).catch(() => null);
  if (!reports) return {...result, failedCount:matches.length};
  await Promise.all(matches.map(async match => {
    const report = reports.get(match.id);
    if (!report) return;
    result.confirmed++;
    const change = confirmedClockChange(match, report, now);
    const goals = (report.goals ?? []).map(({player,minute,side,added}) =>
      ({name:player, minute, side, ...(added ? {added} : {})}));
    // A validated list can arrive after the score. Never resend a partial
    // report to replace the scorers of a previously confirmed result.
    if (!change && goals.length <= (match.premier_goals?.length ?? 0)) return;
    try {
      const [row] = await write<{live_revision:number}>("rpc/league_live_step_v1", {
        method:"POST", body:JSON.stringify({
          p_id:match.id, p_league:match.competition_slug, p_kickoff:match.kickoff_at, p_version:match.live_revision,
          p_home_slug:match.home_slug, p_away_slug:match.away_slug,
          p_phase:report.phase, p_minute:report.minute, p_home:report.home, p_away:report.away, p_goals:goals,
        }),
      });
      if (!row) { stale.add(match.id); return; }
      if (change) result.clocks++;
      // Mirror the RPC's clock and revision before the intermediate check.
      const running = report.phase==="live";
      Object.assign(match, row, { status:report.phase, home_score:report.home, away_score:report.away,
        minute:report.minute, live_base_minute:running ? report.minute : null,
        live_started_at:running ? now.toISOString() : null, is_clock_running:running });
      if (goals.length) match.premier_goals = goals;
    } catch {
      stale.add(match.id);
      result.failedCount++;
    }
  }));
  return result;
}

export async function runLigaAutomation(rawWrite: Write, read: Read = readLigaPage, now = new Date(),
  photos?: typeof import("./liga-match-photos.server").publishLivePhotos,
  next:((start:Date)=>Promise<Date|null>)|undefined=read===readLigaPage?halfStep:undefined) {
  const started = Date.now();
  const { write, paused } = monitorLiga(rawWrite);
  const batch = await write<DeskFixture>("rpc/liga_desk_fixtures_v6", { method: "POST", body: "{}" });
  const fixtures = batch.filter(m => (m.competition_slug === "liga-portugal" ||
    (isScoreLeague(m.competition_slug) && m.home_slug && m.away_slug && m.home_slug !== m.away_slug)) &&
    coverageSelected(m.competition_slug,m.home_slug,m.away_slug,m.coverage_override,m.coverage_auto)).map(m => ({ ...m }));
  const navigation=new Map<string,Promise<string>>();
  const shared:Read=(url,stable)=>{
    if (!stable) return read(url);
    if (!navigation.has(url)) navigation.set(url,read(url,true));
    return navigation.get(url)!;
  };
  const earlyGoals=new Map<string,number>();
  const priorityOnly = fixtures.length > 0 && await shouldDefer();
  const defer = () => priorityOnly || paused();
  const stale = new Set<string>();
  const processBatch = async (games:DeskFixture[], at:Date, intermediate:boolean) => {
    // Only the top Portuguese division can use Liga sheets, photos and
    // the existing editorial workflow. Share the monitored database client.
    // A slow round page in one league must not hold up the writes in another.
    const groups = new Map<string,DeskFixture[]>();
    for (const match of games) {
      if (match.competition_slug==="liga-portugal") continue;
      const group = groups.get(match.competition_slug) ?? [];
      group.push(match);
      groups.set(match.competition_slug,group);
    }
    const [result, ...leagues] = await Promise.all([
      processFixtures(games.filter(m=>m.competition_slug==="liga-portugal"),write,shared,at,photos,intermediate,earlyGoals,defer),
      ...Array.from(groups.values(), group=>processLeagueScores(group,write,shared,at,stale)),
    ] as const);
    const domesticCount = result.consideredCount;
    result.consideredCount = games.length;
    for (const scores of leagues) {
      result.reports += scores.confirmed;
      result.confirmed += scores.confirmed;
      result.clocks += scores.clocks;
      result.failedCount += scores.failedCount;
    }
    return {...result,domesticCount};
  };
  const live=fixtures.some(m => m.status === "live" || m.status === "halftime");
  const first=await processBatch(fixtures,now,false);
  recordLigaCycle(started, first.confirmed, live);
  const active=fixtures.filter(m=>{
    if (stale.has(m.id)) return false;
    const age=(now.getTime()-Date.parse(m.kickoff_at))/60000;
    if (m.status==="halftime") return age>=55 && age<=90;
    return m.status!=="finished" && (m.status==="scheduled" || m.is_clock_running) && age>=0;
  });
  if (!next || !active.length || first.editorialConflicts || first.lineups
    || ("photos" in first && "changed" in first.photos && first.photos.changed)) return first;
  const again=await next(now);
  if (!again) return first;
  const second=await processBatch(active,again,true);
  for (const k of ["reports","boards","confirmed","clocks","headlines","editorialConflicts","chronicles","failedCount"] as const)
    first[k]+=second[k];
  for (const k of ["checked","changed","headings","failed"] as const) first.bodies[k]+=second.bodies[k];
  if ("photos" in second) {
    if (!("photos" in first)) return {...first,checks:2,photos:second.photos};
    first.photos.failed+=second.photos.failed;
    if ("looking" in first.photos && "looking" in second.photos) {
      first.photos.looking+=second.photos.looking;
      first.photos.changed+=second.photos.changed;
      first.photos.review+=second.photos.review;
    }
  }
  return {...first,checks:2};
}

async function processFixtures(fixtures:Fixture[], write:Write,read:Read,now:Date,
  photos:typeof import("./liga-match-photos.server").publishLivePhotos|undefined,intermediate:boolean,
  earlyGoals:Map<string,number>, defer: () => boolean) {
  const result = { consideredCount: fixtures.length, bodies:{checked:0,changed:0,headings:0,failed:0}, reports: 0, boards: 0, confirmed: 0,
    clocks: 0, headlines: 0, editorialConflicts: 0, summaries: 0, failedCount: 0, lineups:0, chronicles:0 };
  const groups = new Map<string, Fixture[]>();
  for (const match of fixtures) {
    const group = groups.get(match.matchday_id) ?? [];
    group.push(match);
    groups.set(match.matchday_id, group);
  }

  const details: (()=>Promise<void>)[]=[];
  const videos: (()=>Promise<void>)[]=[];
  const reads = new Map<string,Promise<string>>();
  const leagueRead:Read = url => {
    if (!reads.has(url)) reads.set(url,read(url));
    return reads.get(url)!;
  };
  const lineups = async (m:Fixture,group:Fixture[]) => {
    if (intermediate) return;
    try { if (await checkLineups(m,group,leagueRead,write,now)) result.lineups++; }
    catch { result.failedCount++; }
  };
  const early = [...groups.values()].flatMap(group => group.filter(m => Date.parse(m.kickoff_at)>now.getTime())
    .map(m => lineups(m,group)));
  await Promise.all([...early,...[...groups.values()].map(async all => {
    const group = all.filter(m => Date.parse(m.kickoff_at)<=now.getTime());
    if (!group.length) return;
    // A previous isolated editorial failure must not make a confirmed result
    // wait for VSPORTS to publish a video. Retry only the registered live URL.
    await Promise.all(group.map(async m => {
      const ref = m.coverage?.report;
      const pair = livePair(ref?.label);
      if (!ref || !pair || m.status!=="finished" || m.coverage?.linked || ref.id!==m.coverage?.article
        || key(pair.home,pair.away)!==key(m.home,m.away) || m.home_score==null || m.away_score==null) return;
      const {row,missed} = await publishUpdate(write,m,{status:"finished",home_score:m.home_score,
        away_score:m.away_score,is_clock_running:false},ref);
      if (row?.linked) result.chronicles++;
      if (missed) result.editorialConflicts++;
    }));
    if (group.every(m => m.status === "finished" && m.coverage?.summary)) return;
    const active = group.some(m => m.status !== "finished");
    const [page, reports] = await Promise.all([
      catalogue(group[0], read).catch(() => null),
      active ? liveRound(group, leagueRead).catch(() => null) : null,
    ]);
    if (!page) result.failedCount++;
    const boards = vsportsBoard(page?.html ?? "",group);
    if (active && !reports?.size) result.failedCount++;
    result.reports += reports?.size ?? 0;
    result.boards += boards.size;
    const finals: Fixture[] = [];
    // A slow or missing video must never hold up a score change.
    await Promise.all(group.map(async match => {
      if (match.status === "finished") { if (!match.coverage?.summary) finals.push(match); return; }
      if (!reports) return;
      const pair = key(match.home, match.away);
      let b = boards.get(pair);
      let r = reports.get(pair);
      let review:{title:string;subtitle:string}|null=null;
      if (r?.feed && b?.live && b.home<=r.home && b.away<=r.away &&
          ((r.home===match.home_score && r.away===match.away_score) || !r.feed.goals)) {
        const withdrawn=await reportedCancellation(match,r,b,now,leagueRead).catch(()=>null);
        if (withdrawn) {
          // Neither the old narrative nor its clips describe this score.
          const {home,away}=withdrawn;
          review=withdrawn;
          r={phase:r.phase,minute:r.minute,added:r.added,date:r.date,home,away};
          b={...b,home,away};
          reports.set(pair,r);
          boards.set(pair,b);
        }
      }
      if (r?.feed && b?.live && match.status==="live" && r.phase==="live" &&
        r.home===match.home_score && r.away===match.away_score && b.home>=r.home && b.away>=r.away) {
        const checks:Promise<Report|null>[]=[];
        if (b.home>r.home || b.away>r.away) checks.push(confirmedAdvance(match,r,b,now,leagueRead));
        if (match.coverage?.ready && b.url) checks.push(reportedGoal(match,r,b,now,leagueRead));
        const ahead=await Promise.any(checks.map(async check=>{
          const value=await check;
          if (!value) throw Error("unconfirmed-advance");
          return value;
        })).catch(()=>null);
        if (ahead) {
          b={...b,home:ahead.home,away:ahead.away};
          boards.set(pair,b);
          reports.set(pair,ahead);
          r=ahead;
        }
      }
      let actualStart:number|undefined;
      if (r?.feed && (r.phase==="live" || r.phase==="halftime") && match.status==="live" &&
          r.home+r.away+1===(match.home_score??0)+(match.away_score??0)) {
        const raw=await leagueRead(espn+"apis/site/v2/sports/soccer/por.1/summary?event="+r.feed.event).catch(()=>"");
        const body=matchBody({...match,status:r.phase,home_score:r.home,away_score:r.away},r,raw,now);
        const early=earlyGoals.get(match.id);
        const decision=body?.reversal;
        if (decision && (early===undefined || decision.minute>=early))
          review=await confirmedReversal(match,r,now,decision,b?.url??null,leagueRead);
        if (review) {
          b={live:r.phase==="live",url:b?.url??null,home:r.home,away:r.away};
          boards.set(pair,b);
        } else if (r.phase==="live" && b?.live && b.home===r.home && b.away===r.away &&
          (early!==undefined || (match.coverage?.ready && await goalStillReported(match,r,b,now,leagueRead)))) {
          // Don't use a stale report for the article or the goal videos either.
          reports.delete(pair);
          return;
        }
      }
      if (match.status==="scheduled" && !b?.live && r?.phase==="live" && !r.feed && !r.home && !r.away && !b?.home && !b?.away) {
        const whistle=await confirmedPeriod(match,r,now,leagueRead);
        if (whistle) {
          actualStart=whistle.at;
          b={live:true,url:whistle.url,home:0,away:0};
          boards.set(pair,b);
        }
      }
      if (!intermediate && !r && !b?.live && match.status==="scheduled" && match.coverage?.ready) {
        details.push(async()=>{
          const reason=await waitingForKickoff(match,now,leagueRead).catch(()=>null);
          if (!reason) return;
          await write("rpc/liga_kickoff_notice_v1",{method:"POST",body:JSON.stringify({
            p_id:match.id,p_kickoff:match.kickoff_at,p_article:match.coverage?.article,p_code:reason,p_checked:now.toISOString()
          })});
        });
      }
      if ((r?.phase==="live" || r?.phase==="halftime") && r.feed &&
        (!b || (r.phase==="live" && !b.live) || b.home!==r.home || b.away!==r.away)
        && r.home>=(match.home_score??0) && r.away>=(match.away_score??0)
        && (!b || (r.home>=b.home && r.away>=b.away))) {
        const card=b;
        const goal=!!r.feed.goals?.length && (r.home!==match.home_score || r.away!==match.away_score);
        const proofs:Promise<{url:string;at?:number}>[]=[];
        const pageUrl=card?.live && card.url;
        if (goal && pageUrl && r.phase==="live") proofs.push(leagueRead(pageUrl).then(html=>{
          if (!corroboratedGoal(html,match,r)) throw new Error("unconfirmed-goal");
          return {url:pageUrl};
        }));
        // A live match sheet can be ahead of the round list. Accept the first
        // independent confirmation, never two representations of one feed.
        // Match the exact scoring action. The first independent proof wins.
        // Never use the VSPORTS game URL for a zerozero or Record response.
        if (goal && r.phase==="live") proofs.push(independentGoal(match,r,leagueRead));
        proofs.push(confirmedPeriod(match,r,now,leagueRead).then(proof=>{
          if (!proof) throw new Error("unconfirmed-period");
          return proof;
        }));
        const proof=await Promise.any(proofs).catch(()=>null);
        if (proof) {
          actualStart=proof.at;
          b={live:r.phase==="live",url:card?.url??proof.url,home:r.home,away:r.away};
          boards.set(pair,b);
        }
      }
      if (b && r && b.home === r.home && b.away === r.away) {
        if (b.live && b.url && match.status==="live" && match.is_clock_running &&
            r.phase==="finished" && r.finalFeed?.kickoff===Date.parse(match.kickoff_at) &&
            corroboratedFullTime(await leagueRead(b.url).catch(()=>""),b.url,match,r)) {
          // Reuse the same match page for the report and the video check.
          b={...b,live:false};
          boards.set(pair,b);
        }
        if (await disputedGoal(match,r,leagueRead).catch(()=>false)) {
          // A disputed goal must not be offered as a replay either.
          reports.delete(pair);
          return;
        }
        result.confirmed++;
      }
      const queueArticle=()=>{
        if (r?.feed && b && r.home===b.home && r.away===b.away && (r.phase==="halftime" || b.live))
          details.push(()=>updateArticle(match,all,r,now,leagueRead,write,result.bodies,b?.url));
      };
      const change = clockChange(match, reports, boards, now);
      if (!change) { await lineups(match,all); queueArticle(); return; }
      if (actualStart && r?.phase==="live" && change.live_started_at && match.status!=="live") {
        const base=r.minute<=45?1:46;
        const minuteStart=actualStart+(r.minute-base)*60000;
        if (minuteStart<=now.getTime() && now.getTime()-minuteStart<60000)
          change.live_started_at=new Date(minuteStart).toISOString();
      }
      try {
        const story=liveStory(match,all);
        const plays=change.status==="finished" && r?.phase==="finished" && story && story.id===match.coverage?.article
          ? await closingPlays(match,r,now,leagueRead,b?.url) : undefined;
        const { row, missed } = await publishUpdate(write,match,change,story,r,review,plays);
        if (missed) result.editorialConflicts++;
        if (!row) return;
        const early=r?.advance?.goals?.at(-1);
        if (early && !intermediate) earlyGoals.set(match.id,early.minute);
        if (row.edited) result.headlines++;
        if (row.linked) result.chronicles++;
        result.clocks++;
        // The downstream photo search must see a confirmed kick-off immediately.
        Object.assign(match,change,row);
        if (missed || (row.linked && !match.archive?.some(a=>a.closeTitle))) match.archive = null;
        else if (change.status!=="finished") queueArticle();
        if (change.status === "finished") finals.push(match);
      } catch { result.failedCount++; }
    }));
    if (intermediate || !page) return;
    const playing=group.filter(m=>m.status==="live" || m.status==="halftime");
    if (!playing.length && !finals.length) return;
    // Share the catalogue, never the publication queue. A slow goal player
    // must not delay the full-time summary of another game.
    let cachedItems: ReturnType<typeof parseVsportsMatchdayDiscoveries> | undefined;
    const catalogueItems=()=>cachedItems ??= parseVsportsMatchdayDiscoveries(page.html);
    for (const m of playing) {
      const pair=key(m.home,m.away);
      const report=reports?.get(pair);
      if (!report?.feed?.goals) continue;
      videos.push(async()=>{
        const clips=await confirmedClips(m,report,catalogueItems(),now,leagueRead,boards.get(pair)?.url);
        const old=m.coverage?.clips ?? [];
        if (!clips || (clips.length===old.length && clips.every((c,i)=>c===old[i]))) return;
        await write("rpc/liga_goal_clips_v1",{method:"POST",body:JSON.stringify({
          p_id:m.id,p_kickoff:m.kickoff_at,p_home:m.home_score,p_away:m.away_score,p_old:old,p_new:clips
        })});
      });
    }
    if (!finals.length) return;
    videos.push(async()=>{
      let items = catalogueItems();
      const missing = (m: Fixture) => !fullSummary(m, items, now);
      if (page.alternate && finals.some(missing)) {
        const secondary = await read(page.alternate).catch(() => "");
        items = items.concat(parseVsportsMatchdayDiscoveries(secondary));
      }
      await Promise.all(finals.map(async match => {
        try {
          const card = boards.get(key(match.home, match.away));
          if (card && (card.live || card.home !== match.home_score || card.away !== match.away_score)) return;
          let catalogue=items;
          let video = fullSummary(match, catalogue, now);
          if (!video && card?.url) {
            catalogue=items.concat(parseVsportsMatchdayDiscoveries(await leagueRead(card.url).catch(()=>"")));
            video=fullSummary(match,catalogue,now);
          }
          if (video) {
            const html=await read(video.p_player).catch(()=>"");
            if (confirmedSummaryPlayer(html, video.p_video)) {
              const [row] = await write<{ published: boolean }>("rpc/liga_publish_vsports_v1",
                { method: "POST", body: JSON.stringify(video) });
              if (row?.published) result.summaries++;
              return;
            }
            result.failedCount++;
          }
          // The last goal can reach the catalogue after the final whistle.
          // Reuse the same round, game and scoreboard reads for all matches.
          if (!card?.url || !match.coverage?.clips || !missingGoal(match,catalogue,now,card.url)) return;
          const pair=key(match.home,match.away);
          const report=reports?.get(pair) ??
            dailyReports(await leagueRead(scoreboard(scoreDate(match))),match.season).get(pair);
          if (!report?.finalFeed) return;
          const clips=await confirmedClips(match,report,catalogue,now,leagueRead,card.url);
          if (!clips) return;
          await write("rpc/liga_add_final_goal_clips_v1",{method:"POST",body:JSON.stringify({
            p_id:match.id,p_kickoff:match.kickoff_at,p_version:match.live_revision,p_home:match.home_score,
            p_away:match.away_score,p_old:match.coverage?.clips??[],p_new:clips
          })});
        } catch { result.failedCount++; }
      }));
    });
  })]);
  // Check significant events even with an unchanged score. Finish all score
  // writes first. A failed account must never suppress a photo or the clock.
  const summaries=Promise.all((defer() ? [] : videos).map(task=>task().catch(()=>{result.failedCount++;})));
  await Promise.all(details.map(task=>task().catch(()=>{result.bodies.failed++;})));
  // Share the same live blog and the committed article revision with photos.
  const photoMatches = intermediate ? fixtures.filter(m => m.status === "finished") : fixtures;
  if (photos && !defer() && photoMatches.some(m => m.archive?.length)) {
    const updated = await photos(photoMatches, leagueRead, now).catch(() => ({ failed: 1 }));
    await summaries;
    return { ...result, photos: updated };
  }
  await summaries;
  return result;
}
