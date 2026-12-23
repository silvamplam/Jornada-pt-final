import { load } from "cheerio";

import {
  canonicalAgendaChannelKey,
  canonicalAgendaTeamKey,
  normalizeAgendaTvText,
  type MatchdayAgendaTvSourceMatch,
} from "./matchday-agenda-tv-sync";

const PORTUGUESE_MONTHS = new Map<string, number>([
  ["jan", 1],
  ["fev", 2],
  ["mar", 3],
  ["abr", 4],
  ["mai", 5],
  ["jun", 6],
  ["jul", 7],
  ["ago", 8],
  ["set", 9],
  ["out", 10],
  ["nov", 11],
  ["dez", 12],
]);

const PORTUGUESE_DATE = /\b(?:seg|ter|qua|qui|sex|s[aá]b|dom)\.?\s+(\d{1,2})\s+(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)(?:\s+(20\d{2}))?\b/i;
const COLON_TIME = /\b([01]?\d|2[0-3]):([0-5]\d)\b/;
const EXPLICIT_ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/i;

export type AgendaTvSourceRead = Readonly<{
  label: string;
  sourceUrl: string;
  rows: readonly MatchdayAgendaTvSourceMatch[];
}>;

function cleanText(value: string) {
  return value
    .replace(/\u00a0/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function uniqueTexts(values: readonly string[]) {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const value of values) {
    const cleaned = cleanText(value);
    const key = normalizeAgendaTvText(cleaned);

    if (!cleaned || !key || seen.has(key)) continue;

    seen.add(key);
    result.push(cleaned);
  }

  return result;
}

function seasonStartYear(seasonStartsOn: string) {
  const year = Number(seasonStartsOn.slice(0, 4));
  const month = Number(seasonStartsOn.slice(5, 7));

  if (!Number.isFinite(year) || !Number.isFinite(month)) {
    throw new Error("invalid-season-start");
  }

  return { year, month } as const;
}

function inferSeasonYear(month: number, seasonStartsOn: string) {
  const season = seasonStartYear(seasonStartsOn);
  return month >= season.month ? season.year : season.year + 1;
}

function isoDate(year: number, month: number, day: number) {
  return [
    String(year).padStart(4, "0"),
    String(month).padStart(2, "0"),
    String(day).padStart(2, "0"),
  ].join("-");
}

function parsePortugueseNamedDate(
  value: string,
  seasonStartsOn: string,
) {
  const match = PORTUGUESE_DATE.exec(cleanText(value));
  if (!match) return null;

  const day = Number(match[1]);
  const month = PORTUGUESE_MONTHS.get(
    normalizeAgendaTvText(match[2]),
  );

  if (!month || day < 1 || day > 31) return null;

  const year = match[3]
    ? Number(match[3])
    : inferSeasonYear(month, seasonStartsOn);

  return {
    date: isoDate(year, month, day),
    endIndex: match.index + match[0].length,
  } as const;
}

function parseColonTime(value: string) {
  const match = COLON_TIME.exec(cleanText(value));
  if (!match) return null;

  return `${String(Number(match[1])).padStart(2, "0")}:${match[2]}`;
}

export function portugalLocalFromUtcInstant(value: string) {
  if (!EXPLICIT_ISO_INSTANT.test(value)) {
    throw new Error("ambiguous-liga-portugal-kickoff");
  }

  const instant = new Date(value);

  if (Number.isNaN(instant.getTime())) {
    throw new Error("invalid-kickoff-date");
  }

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Lisbon",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);

  const byType = new Map(
    parts.map((part) => [part.type, part.value] as const),
  );

  const year = byType.get("year");
  const month = byType.get("month");
  const day = byType.get("day");
  const hour = byType.get("hour");
  const minute = byType.get("minute");

  if (!year || !month || !day || !hour || !minute) {
    throw new Error("unsupported-portugal-offset");
  }

  return {
    date: `${year}-${month}-${day}`,
    time: `${hour}:${minute}`,
  } as const;
}

type NuxtRecord = Record<string, unknown>;

function asNuxtRecord(value: unknown): NuxtRecord | null {
  return value !== null
    && typeof value === "object"
    && !Array.isArray(value)
    ? value as NuxtRecord
    : null;
}

function resolveNuxtValue(
  data: readonly unknown[],
  value: unknown,
) {
  return typeof value === "number"
    && Number.isInteger(value)
    && value >= 0
    && value < data.length
    ? data[value]
    : value;
}

function nuxtString(
  data: readonly unknown[],
  value: unknown,
) {
  const resolved = resolveNuxtValue(data, value);
  return typeof resolved === "string" ? resolved : null;
}

function nuxtTeamName(
  data: readonly unknown[],
  value: unknown,
) {
  const team = asNuxtRecord(resolveNuxtValue(data, value));
  return team ? nuxtString(data, team.name) : null;
}

function ligaPortugalFixtureInstant(
  payload: string | null,
  sourceUrl: string,
  home: string,
  away: string,
  fixtureDate: string | null,
) {
  if (!payload) return { status: "missing" } as const;

  let data: unknown;

  try {
    data = JSON.parse(payload);
  } catch {
    return { status: "missing" } as const;
  }

  if (!Array.isArray(data)) return { status: "missing" } as const;

  const expectedHome = canonicalAgendaTeamKey(home);
  const expectedAway = canonicalAgendaTeamKey(away);
  const rootRef = data[0];
  if (Array.isArray(rootRef) && rootRef[0] === "Reactive") {
    const record = (ref: unknown) => asNuxtRecord(resolveNuxtValue(data, ref));
    const root = record(rootRef[1]);
    const pageData = record(root?.data);
    const match = record(record(pageData?.asyncDataMatch)?.matchDetail);
    // The other Nuxt objects include past meetings and the dates for the whole round.
    if (!match) return { status: "missing" } as const;
    const route = URL.parse(sourceUrl);
    const path = route?.pathname.replace(/\/$/, "");
    const parts = path?.match(/^\/match\/\d{8}\/(ligaportugalbetclic)\/(\d+)\/(\d+)$/);
    const competition = record(match.competition);
    const round = record(match.round);
    if (
      !parts || route?.protocol !== "https:"
      || !["www.ligaportugal.pt", "ligaportugal.pt"].includes(route.hostname)
      || nuxtString(data, root?.path)?.replace(/\/$/, "") !== path
      || nuxtString(data, competition?.id) !== parts[1]
      || String(resolveNuxtValue(data, round?.id)) !== parts[2]
      || String(resolveNuxtValue(data, match.id)) !== parts[3]
      || canonicalAgendaTeamKey(nuxtTeamName(data, match.homeTeam) ?? "") !== expectedHome
      || canonicalAgendaTeamKey(nuxtTeamName(data, match.awayTeam) ?? "") !== expectedAway
      || resolveNuxtValue(data, match.fixtureDateIsDefined) !== true
    ) return { status: "conflict" } as const;

    const instant = nuxtString(data, match.date);
    if (!instant || !EXPLICIT_ISO_INSTANT.test(instant) || !Number.isFinite(Date.parse(instant))) {
      return { status: "missing" } as const;
    }
    const channel = nuxtString(data, record(match.transmission)?.title)?.trim();
    return { status: "ok", instant, channel } as const;
  }

  const instants = new Set<string>();

  for (const value of data) {
    const candidate = asNuxtRecord(value);
    if (!candidate) continue;

    const candidateHome = nuxtTeamName(data, candidate.homeTeam);
    const candidateAway = nuxtTeamName(data, candidate.awayTeam);

    if (
      !candidateHome
      || !candidateAway
      || canonicalAgendaTeamKey(candidateHome) !== expectedHome
      || canonicalAgendaTeamKey(candidateAway) !== expectedAway
    ) {
      continue;
    }

    for (const dateValue of [
      candidate.matchDate,
      candidate.fixtureDate,
    ]) {
      const instant = nuxtString(data, dateValue);

      if (
        !instant
        || !EXPLICIT_ISO_INSTANT.test(instant)
        || !Number.isFinite(Date.parse(instant))
      ) {
        continue;
      }

      instants.add(new Date(instant).toISOString());
    }
  }

  // The payload also contains previous matches (including cup fixtures).
  // Equal teams alone do not identify the fixture when several instants exist.
  const candidates = Array.from(instants);
  if (candidates.length === 0) return { status: "missing" } as const;
  if (!fixtureDate) return { status: "conflict" } as const;

  const onFixtureDate = candidates.filter((instant) =>
    portugalLocalFromUtcInstant(instant).date === fixtureDate,
  );
  return onFixtureDate.length === 1
    ? { status: "ok", instant: onFixtureDate[0] } as const
    : { status: "conflict" } as const;
}

function looksLikeTvChannel(value: string) {
  const key = canonicalAgendaChannelKey(value);

  return /^(?:sporttv(?:plus|\d+)?|btv|benficatv|canal11|portocanal|sportingtv|dazn\d*|rtp\d+|tvi|tvivplus|sic|sicnoticias|eleven\d*|vplus|cmtv)$/.test(
    key,
  );
}

export function ligaPortugalSeasonCode(label: string) {
  const match = /^(20\d{2})\s*[/-]\s*(\d{2}|20\d{2})$/.exec(
    label.trim(),
  );

  if (!match) {
    throw new Error("invalid-season-label");
  }

  const endYear =
    match[2].length === 2
      ? `${match[1].slice(0, 2)}${match[2]}`
      : match[2];

  return `${match[1]}${endYear}`;
}

export function ligaPortugalMatchUrl(input: Readonly<{
  seasonLabel: string;
  matchdayNumber: number;
  matchIndex: number;
}>) {
  if (
    !Number.isInteger(input.matchdayNumber)
    || input.matchdayNumber <= 0
    || !Number.isInteger(input.matchIndex)
    || input.matchIndex <= 0
  ) {
    throw new Error("invalid-matchday-source-index");
  }

  return `https://www.ligaportugal.pt/match/${ligaPortugalSeasonCode(input.seasonLabel)}/ligaportugalbetclic/${input.matchdayNumber}/${input.matchIndex}`;
}

export function parseLigaPortugalMatchHtml(
  html: string,
  input: Readonly<{
    sourceUrl: string;
    seasonStartsOn: string;
  }>,
): MatchdayAgendaTvSourceMatch | null {
  const $ = load(html);
  const title = cleanText($("title").first().text());
  const titleMatch =
    /^Liga Portugal\s*-\s*(.+?)\s*-\s*(.+)$/i.exec(title);

  if (!titleMatch) return null;

  // Use only the date of the official fixture header, never the provisional
  // database date, and never its displayed clock to override a UTC instant.
  const fixtureDate = parsePortugueseNamedDate(
    $(".container-date").first().text(),
    input.seasonStartsOn,
  )?.date ?? null;
  const fixtureInstant = ligaPortugalFixtureInstant(
    $("#__NUXT_DATA__").first().html(),
    input.sourceUrl,
    titleMatch[1],
    titleMatch[2],
    fixtureDate,
  );

  if (fixtureInstant.status === "conflict") return null;

  let local: Readonly<{ date: string; time: string }>;
  if (fixtureInstant.status === "ok") {
    local = portugalLocalFromUtcInstant(fixtureInstant.instant);
  } else {
    // Official fixture headers are a secondary source only. The site has
    // displayed UTC in its clock during summer, so accept a clock without
    // timezone metadata only where UTC and Lisbon coincide. Never bypass
    // conflicting explicit instants, an unscoped page or a placeholder.
    let url: URL;
    try {
      url = new URL(input.sourceUrl);
    } catch {
      return null;
    }
    if (
      url.protocol !== "https:"
      || !["www.ligaportugal.pt", "ligaportugal.pt"].includes(url.hostname)
      || !/^\/match\/\d{8}\/ligaportugalbetclic\/[1-9]\d*\/[1-9]\d*\/?$/.test(url.pathname)
      || !fixtureDate
    ) return null;

    const dates = uniqueTexts($(".container-date").map((_i, el) => $(el).text()).get());
    const clocks = uniqueTexts($(".match-item-row-score").map((_i, el) => $(el).text()).get());
    if (dates.length !== 1 || clocks.length !== 1) return null;
    const clock = /^([01]?\d|2[0-3])(?:h|:)([0-5]\d)$/i.exec(clocks[0]);
    if (!clock) return null;
    const time = String(Number(clock[1])).padStart(2, "0") + ":" + clock[2];
    const instant = fixtureDate + "T" + time + ":00Z";
    if (!Number.isFinite(Date.parse(instant))) return null;
    const converted = portugalLocalFromUtcInstant(instant);
    if (converted.date !== fixtureDate || converted.time !== time) return null;
    local = converted;
  }

  // Broadcaster logos outside the fixture header include sponsors and other games.
  const headerChannels = uniqueTexts($(".match_header .game-channel img[alt]")
    .map((_index, element) => $(element).attr("alt") ?? "")
    .get());
  const channel = fixtureInstant.status === "ok" && "channel" in fixtureInstant && fixtureInstant.channel
    ? fixtureInstant.channel
    : headerChannels.join(" / ");

  return {
    home: cleanText(titleMatch[1]),
    away: cleanText(titleMatch[2]),
    date: local.date,
    time: local.time,
    channel,
    sourceUrl: input.sourceUrl,
  };
}

function ondeBolaMatchdayContext(
  value: string,
  matchdayNumber: number,
) {
  const normalized = normalizeAgendaTvText(value);
  if (!normalized.includes("liga portugal")) return false;

  return new RegExp(
    `\\b(?:j|jorn|jornada)\\s*0?${matchdayNumber}\\b`,
  ).test(normalized);
}

export function parseOndeBolaAgendaHtml(
  html: string,
  input: Readonly<{
    sourceUrl: string;
    seasonStartsOn: string;
    matchdayNumber: number;
  }>,
): MatchdayAgendaTvSourceMatch[] {
  const $ = load(html);
  const result: MatchdayAgendaTvSourceMatch[] = [];
  const seen = new Set<string>();

  for (const element of $("tr").toArray()) {
    const row = $(element);
    const cells = row.find("td").toArray();

    if (cells.length < 3) continue;

    const cellTexts = cells.map((cell) => {
      const copy = $(cell).clone();
      copy.find("br").replaceWith(" ");
      return cleanText(copy.text());
    });
    const rowText = cleanText(cellTexts.join(" "));

    if (!ondeBolaMatchdayContext(rowText, input.matchdayNumber)) {
      continue;
    }

    const parsedDate = cellTexts
      .map((value) => parsePortugueseNamedDate(value, input.seasonStartsOn))
      .find((value) => value !== null)
      ?? null;

    if (!parsedDate) continue;

    const time =
      cellTexts
        .map(parseColonTime)
        .find((value): value is string => value !== null)
      ?? null;

    if (!time) continue;

    const gameCellIndex = cellTexts.findIndex((value) => (
      /\s[-–]\s/.test(value)
      && !looksLikeTvChannel(value)
    ));

    if (gameCellIndex < 0) continue;

    const gameCell = $(cells[gameCellIndex]);
    const rawHtml = gameCell.html() ?? "";
    const beforeBreak = rawHtml.split(/<br\s*\/?\s*>/i)[0] ?? rawHtml;
    let gameLine = cleanText(load(`<div>${beforeBreak}</div>`)("div").text());

    if (!/\s[-–]\s/.test(gameLine)) {
      gameLine = cellTexts[gameCellIndex]
        .replace(/\s+Liga Portugal\b.*$/i, "")
        .trim();
    }

    const game = /^(.+?)\s[-–]\s(.+?)$/.exec(gameLine);
    if (!game) continue;

    const channelCandidates = uniqueTexts([
      ...row
        .find("a")
        .map((_index, element) => $(element).text())
        .get(),
      ...row
        .find("img[alt]")
        .map((_index, element) => $(element).attr("alt") ?? "")
        .get(),
      ...row
        .find("[title]")
        .map((_index, element) => $(element).attr("title") ?? "")
        .get(),
      cellTexts.at(-1) ?? "",
    ]);

    const channel =
      channelCandidates.find(looksLikeTvChannel)
      ?? "";

    const rowKey = [
      normalizeAgendaTvText(game[1]),
      normalizeAgendaTvText(game[2]),
      parsedDate.date,
      time,
      canonicalAgendaChannelKey(channel),
    ].join("|");

    if (seen.has(rowKey)) continue;
    seen.add(rowKey);

    result.push({
      home: cleanText(game[1]),
      away: cleanText(game[2]),
      date: parsedDate.date,
      time,
      channel,
      sourceUrl: input.sourceUrl,
    });
  }

  return result;
}

export function isGenericAgendaTvChannel(value: string) {
  const key = canonicalAgendaChannelKey(value);
  return key === "sporttv" || key === "dazn";
}
