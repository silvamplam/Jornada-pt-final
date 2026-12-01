import "server-only";

import { ligaPortugalMatchUrl } from "@/lib/matchday-agenda-tv-sources";
import { classifyVideoSummaryTitle } from "@/lib/match-video-summary-matcher";
import {
  currentLigaPortugalCompetitionUrl,
  ligaPortugalMatchdayUrl,
  ligaPortugalSummaryPageUrls,
  ligaVsportsCatalogueUrl,
  ligaPortugalSeasonUrl,
  parseLigaPortugalMatchTeams,
  parseLigaPortugalMatchVideoDiscoveries,
  parseVsportsMatchdayDiscoveries,
  parseVsportsMatchTeams,
  sameVideoSummaryMatchTeams,
  vsportsMatchUrls,
  type VideoSummaryMatchTeams,
  type VsportsVideoSummaryDiscovery,
} from "@/lib/vsports-video-summary-discovery";

const VSPORTS_HOME = "https://vsports.pt/";
const MAX_VSPORTS_HTML_BYTES = 2_000_000;
const MAX_LIGA_PORTUGAL_HTML_BYTES = 3_000_000;
const MIN_LIGA_PORTUGAL_MATCHES = 9;
const MAX_LIGA_PORTUGAL_MATCHES = 12;

export type VsportsMatchdayDiscoveryResult = Readonly<{
  supported: boolean;
  matchdayUrl: string | null;
  items: VsportsVideoSummaryDiscovery[];
  reason: "ok" | "competition-not-supported" | "season-not-found" | "matchday-not-found";
}>;

type LoaderDependencies = Readonly<{
  fetchHtml: (url: string) => Promise<string>;
  fetchLigaPortugalHtml: (url: string) => Promise<string>;
}>;

async function fetchHtmlWithLimit(url: string, maxBytes: number, errorPrefix: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(url, {
      cache: "no-store",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "User-Agent": "Jornada.pt video-summary discovery/1.0",
      },
    });
    if (!response.ok) throw new Error(`${errorPrefix}-http-${response.status}`);
    const length = Number(response.headers.get("content-length") ?? 0);
    if (length > maxBytes) throw new Error(`${errorPrefix}-response-too-large`);
    const html = await response.text();
    if (Buffer.byteLength(html, "utf8") > maxBytes) throw new Error(`${errorPrefix}-response-too-large`);
    return html;
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchHtml(url: string) {
  return fetchHtmlWithLimit(url, MAX_VSPORTS_HTML_BYTES, "vsports");
}

async function fetchLigaPortugalHtml(url: string) {
  return fetchHtmlWithLimit(url, MAX_LIGA_PORTUGAL_HTML_BYTES, "liga-portugal");
}

function uniqueDiscoveries(items: VsportsVideoSummaryDiscovery[]) {
  const unique = new Map<string, VsportsVideoSummaryDiscovery>();
  for (const item of items) {
    const key = item.youtubeVideoId ? `youtube:${item.youtubeVideoId}` : `vsports:${item.sourceItemId}`;
    const previous = unique.get(key);
    if (!previous || (!previous.playableMediaUrl && item.playableMediaUrl)) unique.set(key, item);
  }
  return Array.from(unique.values());
}

function vsportsMatchId(url: string) {
  try {
    return new URL(url).pathname.match(/\/(\d+)\/?$/u)?.[1] ?? null;
  } catch {
    return null;
  }
}

function discoveryBelongsToVsportsMatch(
  discovery: VsportsVideoSummaryDiscovery,
  matchId: string,
) {
  try {
    return new URL(discovery.sourceUrl).pathname.includes(`/m/${matchId}/`);
  } catch {
    return false;
  }
}

type MissingMatchPage = Readonly<{
  teams: VideoSummaryMatchTeams;
  vsportsMatchId: string;
  items: VsportsVideoSummaryDiscovery[];
}>;

async function discoverMissingMatchPages(
  matchdayHtml: string,
  indexedItems: VsportsVideoSummaryDiscovery[],
  input: Readonly<{ seasonLabel: string; matchdayNumber: number; skipOfficialFallback?: boolean }>,
  dependencies: LoaderDependencies,
) {
  const allMatchUrls = vsportsMatchUrls(matchdayHtml);
  const indexedMatchUrls = new Set(indexedItems.flatMap((item) => item.matchUrl ? [item.matchUrl] : []));
  const fallbackMatchUrls = allMatchUrls.filter((url) => !indexedMatchUrls.has(url));
  if (fallbackMatchUrls.length === 0) return [];

  const loaded = await Promise.allSettled(fallbackMatchUrls.map(async (url): Promise<MissingMatchPage | null> => {
    const matchId = vsportsMatchId(url);
    if (!matchId) return null;
    const html = await dependencies.fetchHtml(url);
    const teams = parseVsportsMatchTeams(html);
    if (!teams) return null;
    return {
      teams,
      vsportsMatchId: matchId,
      items: parseVsportsMatchdayDiscoveries(html),
    };
  }));

  const resolvedPages = loaded.flatMap((result) => (
    result.status === "fulfilled" && result.value ? [result.value] : []
  ));
  const fallbackItems = resolvedPages.flatMap((page) => page.items);
  if (input.skipOfficialFallback) return fallbackItems;
  const unresolved = resolvedPages.map((page) => ({
    teams: page.teams,
    vsportsMatchId: page.vsportsMatchId,
  }));
  if (unresolved.length === 0) return fallbackItems;

  const matchCount = Math.min(
    Math.max(allMatchUrls.length, MIN_LIGA_PORTUGAL_MATCHES),
    MAX_LIGA_PORTUGAL_MATCHES,
  );
  for (let matchIndex = 1; matchIndex <= matchCount && unresolved.length > 0; matchIndex += 1) {
    const sourcePageUrl = ligaPortugalMatchUrl({
      seasonLabel: input.seasonLabel,
      matchdayNumber: input.matchdayNumber,
      matchIndex,
    });

    let officialHtml: string;
    try {
      officialHtml = await dependencies.fetchLigaPortugalHtml(sourcePageUrl);
    } catch {
      continue;
    }

    const officialTeams = parseLigaPortugalMatchTeams(officialHtml);
    if (!officialTeams) continue;
    const unresolvedIndex = unresolved.findIndex((target) => sameVideoSummaryMatchTeams(target.teams, officialTeams));
    if (unresolvedIndex < 0) continue;

    const target = unresolved[unresolvedIndex];
    const officialItems = parseLigaPortugalMatchVideoDiscoveries(officialHtml, sourcePageUrl)
      .filter((item) => discoveryBelongsToVsportsMatch(item, target.vsportsMatchId));
    fallbackItems.push(...officialItems);
    unresolved.splice(unresolvedIndex, 1);
  }

  return fallbackItems;
}

export function createVsportsMatchdayDiscoveryLoader(
  dependencies: LoaderDependencies = { fetchHtml, fetchLigaPortugalHtml },
) {
  return async function discoverVsportsMatchday(input: {
    competitionSlug: string;
    seasonLabel: string;
    matchdayNumber: number;
    skipOfficialFallback?: boolean;
  }): Promise<VsportsMatchdayDiscoveryResult> {
    if (input.competitionSlug !== "liga-portugal") {
      return { supported: false, matchdayUrl: null, items: [], reason: "competition-not-supported" };
    }

    const homeHtml = await dependencies.fetchHtml(VSPORTS_HOME);
    const currentCompetitionUrl = currentLigaPortugalCompetitionUrl(homeHtml);
    if (!currentCompetitionUrl) {
      return { supported: true, matchdayUrl: null, items: [], reason: "season-not-found" };
    }

    const currentCompetitionHtml = await dependencies.fetchHtml(currentCompetitionUrl);
    const seasonUrl = ligaPortugalSeasonUrl(currentCompetitionHtml, input.seasonLabel);
    if (!seasonUrl) {
      return { supported: true, matchdayUrl: null, items: [], reason: "season-not-found" };
    }

    const seasonHtml = seasonUrl === currentCompetitionUrl
      ? currentCompetitionHtml
      : await dependencies.fetchHtml(seasonUrl);
    const matchdayUrl = ligaPortugalMatchdayUrl(seasonHtml, input.matchdayNumber);
    if (!matchdayUrl) {
      return { supported: true, matchdayUrl: null, items: [], reason: "matchday-not-found" };
    }

    const preferredUrl = input.skipOfficialFallback ? ligaVsportsCatalogueUrl(matchdayUrl) : null;
    // The Liga catalogue also carries games whose television highlights are absent
    // from the generic VSPORTS catalogue (e.g. V+ TVI and BTV).
    const primaryHtml = preferredUrl && preferredUrl !== matchdayUrl
      ? await dependencies.fetchHtml(preferredUrl).catch(() => "") : "";
    const matchdayHtml = primaryHtml || await dependencies.fetchHtml(matchdayUrl);
    const indexedItems = parseVsportsMatchdayDiscoveries(matchdayHtml);
    if (input.skipOfficialFallback) {
      // The public and Liga catalogues can contain different videos for the same fixture.
      // Compare both catalogues; visit their individual match pages when a full playable
      // summary is absent. Never generate a VOD/embed URL from a guessed video identifier.
      const alternateHtml = primaryHtml
        ? await dependencies.fetchHtml(matchdayUrl).catch(() => "") : "";
      const catalogueItems = uniqueDiscoveries([...indexedItems, ...parseVsportsMatchdayDiscoveries(alternateHtml)]);
      const covered = new Set(catalogueItems.filter((item) =>
        item.playableMediaUrl && classifyVideoSummaryTitle(item.title) === "full")
        .flatMap((item) => item.matchUrl ? [vsportsMatchId(item.matchUrl)] : []).filter(Boolean));
      const matchUrls = Array.from(new Set([
        ...vsportsMatchUrls(matchdayHtml), ...vsportsMatchUrls(alternateHtml),
      ].flatMap((url) => [url, ligaVsportsCatalogueUrl(url)].filter((value): value is string => Boolean(value)))))
        .filter((url) => !covered.has(vsportsMatchId(url)));
      const pages = await Promise.allSettled(matchUrls.map(async (url) =>
        parseVsportsMatchdayDiscoveries(await dependencies.fetchHtml(url))));
      return {
        supported: true,
        matchdayUrl,
        items: uniqueDiscoveries([...catalogueItems, ...pages.flatMap((page) =>
          page.status === "fulfilled" ? page.value : [])]),
        reason: "ok",
      };
    }
    const fallbackItems = await discoverMissingMatchPages(
      matchdayHtml,
      indexedItems,
      { seasonLabel: input.seasonLabel, matchdayNumber: input.matchdayNumber, skipOfficialFallback: input.skipOfficialFallback },
      dependencies,
    );
    return {
      supported: true,
      matchdayUrl,
      items: uniqueDiscoveries([...indexedItems, ...fallbackItems]),
      reason: "ok",
    };
  };
}

export const discoverVsportsMatchday = createVsportsMatchdayDiscoveryLoader();

/**
 * Independent official fixture discovery. A missing VSPORTS index entry, match URL,
 * HTML title, or different provider match identifier must not suppress this source.
 * Each official fixture is scoped by competition, season and matchday.
 */
export async function discoverLigaPortugalMatchdaySummaries(
  input: { seasonLabel: string; matchdayNumber: number; matchCount: number },
  fetchPage: (url: string) => Promise<string> = fetchLigaPortugalHtml,
): Promise<VsportsVideoSummaryDiscovery[]> {
  const count = Math.min(Math.max(input.matchCount, MIN_LIGA_PORTUGAL_MATCHES), MAX_LIGA_PORTUGAL_MATCHES);
  const results = await Promise.allSettled(Array.from({ length: count }, async (_unused, index) => {
    const url = ligaPortugalMatchUrl({
      seasonLabel: input.seasonLabel,
      matchdayNumber: input.matchdayNumber,
      matchIndex: index + 1,
    });
    const html = await fetchPage(url);
    const items = parseLigaPortugalMatchVideoDiscoveries(html, url);
    // If the match page does not itself expose a playable full summary, follow its
    // official video links. Never synthesize an embed URL or a provider identifier.
    const links = items.some((item) => item.vsportsEmbedUrl && classifyVideoSummaryTitle(item.title) === "full")
      ? [] : ligaPortugalSummaryPageUrls(html, url);
    const linked = await Promise.allSettled(links.map(async (link) =>
      parseLigaPortugalMatchVideoDiscoveries(await fetchPage(link), link)));
    return [...items, ...linked.flatMap((result) => result.status === "fulfilled" ? result.value : [])];
  }));
  const items = results.flatMap((result) => result.status === "fulfilled" ? result.value : []);
  return uniqueDiscoveries(items.filter((item) =>
    item.vsportsEmbedUrl && classifyVideoSummaryTitle(item.title) !== "not-summary"));
}
