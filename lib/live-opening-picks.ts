import { publicEditorialLinkKey } from "./public-four-news-latest-dedup";

export type OpeningChoice = {
  id: string;
  pos: number;
  title: string;
  linkUrl: string;
  time: string;
};
export type OpeningSelection = { revision: string; items: OpeningChoice[]; unavailable?: string[] };

export function validFive(value: unknown): value is string[] {
  return Array.isArray(value) && value.length === 5 && new Set(value).size === 5 &&
    value.every(id => typeof id === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id));
}

// Keep the eligible reserve behind the editor's five. The host excludes
// opening stories and the player's goal layer borrows only the last places.
export function orderedOpening<T extends { linkUrl?: string | null; title?: string | null }>(
  picks: readonly T[], reserve: readonly T[], unavailable: readonly string[] = [],
): T[] {
  const links = new Set(unavailable.map(publicEditorialLinkKey));
  const titles = new Set<string>();
  return [...picks, ...reserve].filter(item => {
    const link = publicEditorialLinkKey(item.linkUrl);
    const title = key(item.title);
    if (!link || !title || links.has(link) || titles.has(title)) return false;
    links.add(link);
    titles.add(title);
    return true;
  });
}

type Candidate = {
  id: string; linkUrl: string; title: string; zone: string; time: string; label: string;
};
function key(title?: string | null) {
  return title?.trim().toLowerCase().replace(/\s+/gu, " ");
}

export function prepareOpeningDesk(
  articles: Candidate[], occupied: { title?: string | null; linkUrl?: string | null }[],
  picks: OpeningSelection | null, current: (string | null)[],
) {
  const taken = new Set(occupied.map(item => publicEditorialLinkKey(item.linkUrl)));
  const titles = new Set(occupied.map(item => key(item.title)));
  const choices = articles.filter(row => !taken.has(publicEditorialLinkKey(row.linkUrl)) && !titles.has(key(row.title)));
  const slots = Array<string>(5).fill("");
  if (picks) {
    // A withdrawn or promoted article leaves its own place available for editing.
    const available = new Set(choices.map(row => row.id));
    for (const row of picks.items) {
      if (row.pos >= 1 && row.pos <= 5 && available.has(row.id)) slots[row.pos - 1] = row.id;
    }
  } else {
    const byLink = new Map(choices.map(item => [publicEditorialLinkKey(item.linkUrl), item]));
    const draft = current.flatMap(link => byLink.get(link) ?? []);
    orderedOpening(draft, []).slice(0, 5).forEach((row, i) => { slots[i] = row.id; });
  }
  return { choices, slots };
}
