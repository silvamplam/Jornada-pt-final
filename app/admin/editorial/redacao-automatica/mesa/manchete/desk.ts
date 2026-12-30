import { headlineFormat, type HeadlineFormat } from "@/lib/live-headline-fusion";
import { chronicleHeadlineColor, openingMatchForLabel, resultHeadlineColor } from "@/lib/public-opening-score";
import { readPublicMatchChronicleLinks } from "@/lib/public-match-chronicles";
import { loadOpening } from "../direita/desk";

export type Stamp = {
  matchdayId: string;
  sourceId: string;
  revision: string | null;
  title: string;
  imageUrl: string;
};

export type HeadlineDesk = {
  stamp: Stamp;
  label: string;
  path: string;
  author: string | null;
  subtitle: string;
  format: HeadlineFormat;
  paperColor: string | null;
};

export async function loadHeadlineDesk(preview: boolean): Promise<HeadlineDesk | string> {
  const opening = await loadOpening("manchete");
  if (typeof opening === "string") return opening;
  const { matchdayId, label, path, layout, formats, active } = opening;
  const item = layout.opening.slots.find(slot => slot.position === 1)?.item;
  if (!item) return "Escolhe primeiro a notícia de manchete no mapa da viva.";
  if (!item.imageUrl) return "A fusão fica disponível quando a manchete tiver uma fotografia.";
  const { author, sourceId, title, subtitle, imageUrl } = item;
  let paperColor = layout.settings.headlineTitleColor;
  if (preview) {
    const matches = active.fixtures.map(m => ({
      ...m, home_score: m.home_score ?? null, away_score: m.away_score ?? null,
    }));
    const live = openingMatchForLabel(item.label, matches);
    const finished = matches.filter(m => m.status === "finished");
    const result = live ? resultHeadlineColor(matches.find(m => m.id === live.id))
      : chronicleHeadlineColor(item.linkUrl, finished, await readPublicMatchChronicleLinks(finished));
    paperColor = result ?? paperColor;
  }
  return {
    stamp: { matchdayId, sourceId, revision: formats.find(row => row.article_id === sourceId)?.revision ?? null, title, imageUrl },
    label, path, subtitle, author, paperColor,
    format: headlineFormat(formats, sourceId, true),
  };
}
