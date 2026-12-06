import { load } from "cheerio";
import {
  currentLigaPortugalCompetitionUrl,
  ligaPortugalMatchdayUrl,
  ligaPortugalSeasonUrl,
} from "./vsports-video-summary-discovery";

export type FixtureChannel = Readonly<{ home: string; away: string; channel: string }>;

export function parseVsportsFixtureChannels(html: string): FixtureChannel[] {
  const $ = load(html);
  const rows: FixtureChannel[] = [];
  $("#jornadas .gameDay a[href*='/jogo/i-liga/'] .gameMatch").each((_index, el) => {
    const card = $(el);
    const home = card.find(".homeTeam p").text().trim();
    const away = card.find(".awayTeam p").text().trim();
    const badges = card.find(".badge-logo");
    if (!home || !away || badges.length !== 1) return;
    const badge = badges.first();
    const channel = badge.text().trim() || badge.find("img[alt]").attr("alt")?.trim();
    if (channel) rows.push({ home, away, channel });
  });
  return rows;
}

export async function readVsportsFixtureChannels(
  season: string,
  matchday: number,
  fetchPage: (url: string) => Promise<{ html: string; url: string }>,
) {
  const home = await fetchPage("https://vsports.pt/");
  const competitionUrl = currentLigaPortugalCompetitionUrl(home.html);
  if (!competitionUrl) throw new Error("source-vsports-competition");
  const competition = await fetchPage(competitionUrl);
  const seasonUrl = ligaPortugalSeasonUrl(competition.html, season);
  if (!seasonUrl) throw new Error("source-vsports-season");
  const seasonPage = await fetchPage(seasonUrl);
  const roundUrl = ligaPortugalMatchdayUrl(seasonPage.html, matchday);
  if (!roundUrl) throw new Error("source-vsports-round");
  const page = await fetchPage(roundUrl);
  const actual = new URL(page.url);
  if (!["vsports.pt", "www.vsports.pt"].includes(actual.hostname) || actual.protocol !== "https:"
    || actual.pathname.replace(/\/$/, "") !== new URL(roundUrl).pathname.replace(/\/$/, "")) {
    throw new Error("source-vsports-round-context");
  }
  return { label: "VSPORTS", sourceUrl: page.url, rows: parseVsportsFixtureChannels(page.html) };
}
