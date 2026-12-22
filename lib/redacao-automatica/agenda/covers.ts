import { load } from "cheerio";
import { abolaPath, recordPath } from "../adapters/article-paths";
import { editorialTitle } from "./quality";

export const covers = {
  abola: {
    url: "https://www.abola.pt/",
    selector: 'a[data-section="top-slider_2"][data-position][href]',
    minutes: 15,
  },
  zerozero: { url: "https://www.zerozero.pt/", selector: ".rotator_content a[href]", minutes: 15 },
  record: { url: "https://www.record.pt/", selector: "section.manchetes a[href]", minutes: 15 },
} as const;
export type Cover = keyof typeof covers;
export type CoverCode = `cover_${Cover}`;
export type Slot = { id: string; rank: number; url: string; title: string };
export type Edition = { source: Cover; slots: Slot[] };
export type Placement = Slot & {
  source: Cover;
  since: string;
  started: string;
  from: number | null;
  ended: string | null;
  published: string | null;
};

// A blank or structurally unrecognisable page is not evidence that a story left the cover.
export function parseCover(source: Cover, html: string): Slot[] {
  const { url: origin, selector } = covers[source];
  const $ = load(html);
  const items = new Map<string, Slot>();
  let order = 0;
  $(selector).each((_, node) => {
    const a = $(node);
    let u: URL;
    try {
      u = new URL(a.attr("href")!, origin);
    } catch {
      return;
    }
    if (u.origin + "/" !== origin || u.username || u.password || u.href.length > 1024) return;
    const path = u.pathname.replace(/\/$/, "");
    const id =
      source === "abola"
        ? abolaPath.exec(path)?.[1]
        : source === "zerozero"
          ? /^\/noticias\/[^/]+\/(\d+)$/.exec(path)?.[1]
          : recordPath.test(path)
            ? path
            : null;
    if (!id || items.has(id)) return;
    const title = (
      a.find("h2, h3, .newstitle").first().text().trim() ||
      a.text().trim() ||
      a.attr("title") ||
      a.attr("aria-label") ||
      ""
    )
      .replace(/\s+/gu, " ")
      .trim()
      .slice(0, 420);
    if (!title) return;
    // Keep actual positions, including gaps left by videos or excluded items.
    const rank = source === "abola" ? Number(a.attr("data-position")) : ++order;
    const url = u.origin + path;
    if (!Number.isInteger(rank) || rank < 1 || rank > 5 || !editorialTitle(title, url)) return;
    items.set(id, { id, rank, title, url });
  });
  const result = [...items.values()].sort((a, b) => a.rank - b.rank);
  if (!result.length || new Set(result.map((x) => x.rank)).size !== result.length)
    throw new Error("invalid_cover");
  return result;
}
