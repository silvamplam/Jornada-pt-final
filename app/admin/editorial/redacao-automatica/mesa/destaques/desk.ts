import { loadOpening } from "../direita/desk";
import { fetchSupabaseAdminTable } from "@/lib/supabase";
import { openingMatchForLabel } from "@/lib/public-opening-score";
import { resolveSidePublication, storyHref } from "@/lib/live-side-composition";
import { publicEditorialLinkKey, PUBLIC_LATEST_NEWS_READ_LIMIT } from "@/lib/public-four-news-latest-dedup";
import { prepareOpeningDesk } from "@/lib/live-opening-picks";

type Row = {
  id: string; slug: string; title: string; label: string | null;
  status: string; published_at: string;
};
const clock = new Intl.DateTimeFormat("pt-PT", {
  timeZone: "Europe/Lisbon", hourCycle: "h23", hour: "2-digit", minute: "2-digit",
});

async function listPublished(day: string, ids?: string[]) {
  // Read only the text needed to choose. On save, recheck just those five.
  const path = "editorial_articles?select=id,slug,title,label,status,published_at&matchday_id=eq." + day +
    "&status=eq.published&published_at=lte." + new Date().toISOString() +
    "&slug=not.is.null&order=published_at.desc,id.desc" + (ids ? "&id=in.(" + ids.join(",") + ")" : "");
  const rows: Row[] = [];
  for (;;) {
    const part = await fetchSupabaseAdminTable<Row>(path + "&limit=500&offset=" + rows.length);
    rows.push(...part);
    if (part.length < 500) return rows;
  }
}

export async function loadHighlights(ids?: string[]) {
  const opening = await loadOpening(true);
  if (typeof opening === "string") return opening;
  const { layout, active, side, previews, picks, matchdayId, path, label } = opening;
  if (layout.latest.destination.kind !== "headline")
    return "A coluna de notícias está fora da abertura. Coloca-a junto à manchete na Mesa viva.";
  const occupied = layout.opening.slots.flatMap(slot => slot.item ? [slot.item] : []);
  const right = layout.opening.slots.find(slot => slot.position === 5)?.item;
  const composition = right && resolveSidePublication(side, right, true, !!openingMatchForLabel(right.label, active.fixtures));
  const zones = new Map<string,string>();
  for (const zone of [...layout.zones, layout.faixa]) {
    for (const { item } of zone.slots) if (item) zones.set(item.sourceId, zone.publicTitle);
  }
  const [articles, current] = await Promise.all([
    listPublished(matchdayId, ids),
    picks || ids ? [] : fetchSupabaseAdminTable<{ link_url: string }>(
      "matchday_latest_news?select=link_url&status=eq.published&matchday_id=eq." + matchdayId +
      "&order=sort_order.asc,id.asc&limit=" + PUBLIC_LATEST_NEWS_READ_LIMIT,
    ),
  ]);
  const available = articles.flatMap(row => {
    const linkUrl = storyHref(row);
    if (!linkUrl || !row.title.trim() || openingMatchForLabel(row.label, active.fixtures) ||
        (previews && !previews.keepLatest({ link_url: linkUrl, title: row.title, time_label: row.label }))) return [];
    return [{
      id: row.id, title: row.title.trim(), linkUrl, label: row.label?.trim() || "",
      time: clock.format(new Date(row.published_at)), zone: zones.get(row.id) || "",
    }];
  });
  const result = prepareOpeningDesk(available, [
    ...occupied, ...(composition ? [{ title: composition.title },
      ...composition.copy.lines.map(line => ({ linkUrl: line.href }))] : []),
  ], picks, current.map(row => publicEditorialLinkKey(row.link_url)));
  return { matchdayId, path, label, revision: picks?.revision ?? null, ...result };
}

export type Highlights = Exclude<Awaited<ReturnType<typeof loadHighlights>>, string>;
