// The IDs survive in the copy as well as in the two foreign keys. A removed
// link must disappear, never turn into an unattributed sentence.
export type SideExtra = { text: string; articleId: string | null };
export const PORTRAIT = { top: 55, height: 336 };
export const TOP_RANGE = [25, 148] as const;
export const SIDE_REFERENCE_SCALE = 1.25;
export const HEIGHT_RANGE = [224, 488] as const;
export type SideDraft = {
  top: number;
  height: number;
  title: string | null;
  intro: string | null;
  extras: SideExtra[];
  rules: boolean;
  fit: boolean;
};
export type SideArticle = { id: string; slug: string | null; status: string };
export type SideRow = {
  revision: string;
  article_id: string;
  details: unknown;
  one: SideArticle | null;
  two: SideArticle | null;
};
export type SideStory = { sourceId: string; title: string; subtitle: string };
export type SideLine = { text: string; href: string | null };
export type SideCopy = Pick<SideDraft, "top" | "height" | "rules" | "fit"> & { lines: SideLine[] };
export type SidePublication = {
  title: string; copy: SideCopy; draft: SideDraft;
};

// Reverse 1:1 embed in the existing desk query. Read the current slugs and
// publication status, never a stored URL or the body of a related article.
export const SIDE_SELECT = "side:matchday_live_side_compositions(article_id,revision,details,one:editorial_articles!related_one(id,slug,status),two:editorial_articles!related_two(id,slug,status))";

export function isSideId(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
}

function clean(value: string) {
  return value.replace(/\s+/gu, " ").trim();
}

export function parseSideDraft(input: unknown, story: SideStory): SideDraft | null {
  if (!input || typeof input !== "object") return null;
  const { title, intro, extras, rules, fit, top, height } = input as Partial<SideDraft>;
  // Old drafts allowed a zero offset. Keep their contents and raise the minimum.
  if (typeof top !== "number" || !Number.isInteger(top) || top < 0 || top > TOP_RANGE[1] ||
      typeof height !== "number" || !Number.isInteger(height) || height < HEIGHT_RANGE[0] || height > HEIGHT_RANGE[1]) return null;
  if ((title !== null && (typeof title !== "string" || title.length > 225)) ||
      (intro !== null && (typeof intro !== "string" || intro.length > 450)) ||
      typeof rules !== "boolean" || typeof fit !== "boolean" ||
      !Array.isArray(extras) || extras.length > 2) return null;
  const ids = new Set([story.sourceId.toLowerCase()]);
  const rows: SideExtra[] = [];
  for (const extra of extras) {
    if (!extra || typeof extra.text !== "string" || extra.text.length > 450 || !clean(extra.text)) return null;
    if (extra.articleId !== null) {
      if (!isSideId(extra.articleId) || ids.has(extra.articleId.toLowerCase())) return null;
      ids.add(extra.articleId.toLowerCase());
    }
    rows.push({ text: clean(extra.text), articleId: extra.articleId?.toLowerCase() ?? null });
  }
  const heading = title ? clean(title) : "";
  const lead = intro === null ? null : clean(intro);
  return {
    title: !heading || heading === clean(story.title) ? null : heading,
    intro: lead === clean(story.subtitle) ? null : lead,
    rules, fit, top: Math.max(TOP_RANGE[0], top), height, extras: rows,
  };
}

export function storyHref(article?: SideArticle | null) {
  const slug = article?.slug?.trim();
  return article?.status === "published" && slug && !/[\s/?#\\]/.test(slug) && slug !== "." && slug !== ".."
    ? "/noticias/" + slug : null;
}

export function resolveSidePublication(
  row: SideRow | null | undefined, story: SideStory | null, live: boolean, hasScore: boolean,
): SidePublication | null {
  if (!live || hasScore || !row || !story || story.sourceId !== row.article_id) return null;
  const draft = parseSideDraft(row.details, story);
  if (!draft) return null;
  const intro = draft.intro ?? story.subtitle;
  const lines: SideLine[] = intro ? [{ text: intro, href: null }] : [];
  const visible: SideExtra[] = [];
  draft.extras.forEach((extra, index) => {
    const article = index === 0 ? row.one : row.two;
    const href = extra.articleId && extra.articleId === article?.id ? storyHref(article) : null;
    if (extra.articleId && !href) return;
    lines.push({ text: extra.text, href });
    visible.push(extra);
  });
  return { title: draft.title ?? story.title, draft: { ...draft, extras: visible },
    copy: { lines, rules: draft.rules, fit: draft.fit, top: draft.top, height: draft.height } };
}

// All measurements here are in CSS pixels. Try the full travel before
// dropping a line, then move only as far as the retained content needs.
export function fitSideLines(heights: number[], room: number, min: number, adaptive: boolean, maxLift = 0) {
  let count = heights.length;
  let height = heights.reduce((sum, h) => sum + h, 0);
  const required = () => height + Math.max(0, count - 1) * min;
  while (adaptive && count > 1 && required() > room + maxLift + .4) {
    height -= heights[--count];
  }
  const lift = Math.max(0, Math.min(maxLift, required() - room));
  const gap = count > 1 ? Math.max(min, Math.min(24, (room + lift - height) / (count - 1))) : min;
  return { count, gap, lift };
}
