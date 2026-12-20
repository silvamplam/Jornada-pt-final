import { liveCopy, livePair, type DeskReference } from "./liga-match-copy";
import { clockChange, dailyReports, fullSummary, key, liveReports, vsportsBoard, type Fixture } from "./liga-match-automation";
import {
  currentLigaPortugalCompetitionUrl, ligaPortugalSeasonUrl, ligaPortugalMatchdayUrl,
  ligaVsportsCatalogueUrl, parseVsportsMatchdayDiscoveries
} from "./vsports-video-summary-discovery";

type Read = (url: string, navigation?: boolean) => Promise<string>;
type Write = <T>(path: string, init: RequestInit) => Promise<T[]>;

const vs = "https://vsports.pt/";
const zz = "https://www.zerozero.pt/";
const espn = "https://site.api.espn.com/";

// Only the navigation pages are stable. Never cache a score or a catalogue of videos.
export const readLigaPage: Read = async (target, navigation = false) => {
  const signal = AbortSignal.timeout(7000);
  let url = new URL(target);
  for (let hop = 0; hop <= 3; hop++) {
    if (![vs, zz, espn, "https://www.abola.pt/", "https://ligaportugal.vsports.pt/"].includes(url.origin + "/")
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

async function liveRound(group: Fixture[], read: Read) {
  const match = group[0];
  const active = group.filter(m => m.status !== "finished");
  const dates = new Set(active.map(m => new Date(m.kickoff_at).toISOString().slice(0, 10).replaceAll("-", "")));
  const reports: ReturnType<typeof dailyReports> = new Map();
  await Promise.all([...dates].map(async date => {
    try {
      const raw = await read(espn + "apis/site/v2/sports/soccer/por.1/scoreboard?dates=" + date);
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

type ScoreReceipt = { live_revision: number; edited?: string | null };
async function publishUpdate(write: Write, match: Fixture, change: NonNullable<ReturnType<typeof clockChange>>,
  story: DeskReference | null) {
  const copy = story && liveCopy(story.label,match,change);
  const event = change.status !== match.status || change.home_score !== match.home_score
    || change.away_score !== match.away_score;
  let missed = false;
  if (story && copy && event) {
    try {
      const [row] = await write<ScoreReceipt>("rpc/liga_score_copy_v1", { method:"POST",
        body: JSON.stringify({ p_match:match.id, p_round:match.matchday_id, p_kickoff:match.kickoff_at,
          p_version:match.live_revision, p_status:match.status, p_change:change, p_article:story.id,
          p_old_label:story.label, p_edited:story.version, p_label:copy.label,
          p_title:copy.title, p_subtitle:copy.subtitle }) });
      // If the story was edited, pass its new version to the existing photo
      // replacement guard. An intervening manual edit will still take priority.
      if (row?.edited && match.archive) {
        match.archive = match.archive.map(a => a.id === story.id && a.version === story.version
          ? { ...a, label:copy.label, version:row.edited! } : a);
      }
      return { row, missed: Boolean(row && !row.edited) };
    } catch {
      // A failure in the editorial write must not freeze the public clock.
      // The same version guard also protects against a lost response after commit.
      missed = true;
    }
  }
  const path = "matches?id=eq." + match.id + "&matchday_id=eq." + match.matchday_id
    + "&kickoff_at=eq." + encodeURIComponent(match.kickoff_at) + "&status=eq." + match.status
    + "&manual_override=is.true&live_revision=eq." + match.live_revision + "&select=live_revision";
  const [row] = await write<ScoreReceipt>(path, { method: "PATCH", body: JSON.stringify(change) });
  return { row, missed };
}

export async function runLigaAutomation(write: Write, read: Read = readLigaPage, now = new Date(),
  photos?: typeof import("./liga-match-photos.server").publishLivePhotos) {
  const fixtures = await write<Fixture>("rpc/liga_desk_fixtures_v2", { method: "POST", body: "{}" });
  const result = { consideredCount: fixtures.length, reports: 0, boards: 0, confirmed: 0,
    clocks: 0, headlines: 0, editorialConflicts: 0, summaries: 0, failedCount: 0 };
  const groups = new Map<string, Fixture[]>();
  for (const match of fixtures) {
    const group = groups.get(match.matchday_id) ?? [];
    group.push(match);
    groups.set(match.matchday_id, group);
  }

  await Promise.all([...groups.values()].map(async group => {
    const active = group.some(m => m.status !== "finished");
    const [page, reports] = await Promise.all([
      catalogue(group[0], read).catch(() => null),
      active ? liveRound(group, read).catch(() => null) : null,
    ]);
    if (!page) { result.failedCount += group.length; return; }
    const boards = vsportsBoard(page.html);
    if (active && !reports?.size) result.failedCount++;
    result.reports += reports?.size ?? 0;
    result.boards += boards.size;
    const finals: Fixture[] = [];
    // A slow or missing video must never hold up a score change.
    await Promise.all(group.map(async match => {
      if (match.status === "finished") { finals.push(match); return; }
      if (!reports) return;
      const pair = key(match.home, match.away);
      const b = boards.get(pair);
      const r = reports.get(pair);
      if (b && r && b.home === r.home && b.away === r.away) result.confirmed++;
      const change = clockChange(match, reports, boards, now);
      if (!change) return;
      try {
        const { row, missed } = await publishUpdate(write,match,change,liveStory(match,group));
        if (missed) result.editorialConflicts++;
        if (!row) return;
        if (row.edited) result.headlines++;
        result.clocks++;
        if (change.status === "finished") finals.push({ ...match, ...change, ...row });
      } catch { result.failedCount++; }
    }));
    if (!finals.length) return;
    let items = parseVsportsMatchdayDiscoveries(page.html);
    const missing = (m: Fixture) => !fullSummary(m, items, now);
    if (page.alternate && finals.some(missing)) {
      const secondary = await read(page.alternate).catch(() => "");
      items = items.concat(parseVsportsMatchdayDiscoveries(secondary));
    }
    await Promise.all(finals.map(async match => {
      try {
        const card = boards.get(key(match.home, match.away));
        if (card && (card.live || card.home !== match.home_score || card.away !== match.away_score)) return;
        let video = fullSummary(match, items, now);
        if (!video && card) {
          video = fullSummary(match, items.concat(parseVsportsMatchdayDiscoveries(await read(card.url))), now);
        }
        if (!video) return;
        const html = await read(video.p_player);
        if (!confirmedSummaryPlayer(html, video.p_video)) { result.failedCount++; return; }
        const [row] = await write<{ published: boolean }>("rpc/liga_publish_vsports_v1",
          { method: "POST", body: JSON.stringify(video) });
        if (row?.published) result.summaries++;
      } catch { result.failedCount++; }
    }));
  }));
  // Photograph work is strictly downstream of score and summary writes.
  if (photos && fixtures.some(m => m.archive?.length)) {
    const updated = await photos(fixtures, read, now).catch(() => ({ failed: 1 }));
    return { ...result, photos: updated };
  }
  return result;
}
