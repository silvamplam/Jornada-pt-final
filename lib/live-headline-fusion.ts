import { HEADLINE_TITLE_COLOR_BY_CLASSIFICATION as ink } from "./editorial-classifications";

export const HEADLINE_FORMATS = ["paper", "fusion"] as const;
export type HeadlineFormat = typeof HEADLINE_FORMATS[number];
export type HeadlineTone = "black" | "benfica" | "sporting" | "porto";

export function isHeadlineFormat(value: unknown): value is HeadlineFormat {
  return HEADLINE_FORMATS.some(format => format === value);
}

// Use the exact colour selected for the displayed title, including live score
// changes, corrections, linked chronicles and editorial reclassifications.
export function headlineTone(titleColor?: string | null): HeadlineTone {
  switch (titleColor?.toUpperCase()) {
    case ink.benfica: return "benfica";
    case ink.sporting: return "sporting";
    case ink.fc_porto: return "porto";
    default: return "black";
  }
}

export type HeadlineChoice = { article_id: string; format: HeadlineFormat };
export type SavedHeadlineChoice = HeadlineChoice & { revision: string };
export const HEADLINE_TABLE = "matchday_live_headline_formats";
export const HEADLINE_SELECT = `formats:${HEADLINE_TABLE}(article_id,format)`;

// Use the projected source, which can differ from the saved slot during a game.
export function headlineFormat(
  choices: readonly HeadlineChoice[] | null | undefined, sourceId: string | undefined, live: boolean,
): HeadlineFormat {
  if (!live || !sourceId || !Array.isArray(choices)) return "paper";
  return choices.some(row => row?.article_id === sourceId && row.format === "fusion") ? "fusion" : "paper";
}
