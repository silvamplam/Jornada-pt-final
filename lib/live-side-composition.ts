// Only sentences from this story are allowed. Keep the explicit null so
// old and new copies can be distinguished from calls to other articles.
export type SideExtra = { text: string; articleId: null };
export const FILETE_BOTTOM = 54;
export const PORTRAIT = { top: FILETE_BOTTOM + 17, height: 284 };
export const TOP_RANGE = [FILETE_BOTTOM + 8, 148] as const;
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
};
export type SideStory = { sourceId: string; title: string; subtitle: string };
export type SideCopy = Pick<SideDraft, "top" | "height" | "rules" | "fit"> & { lines: string[] };
export type SidePublication = {
  title: string; copy: SideCopy; draft: SideDraft;
};

export const SIDE_SELECT = "side:matchday_live_side_compositions(article_id,revision,details)";

export function isSideId(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
}

function clean(value: string) {
  return value.replace(/\s+/gu, " ").trim();
}

export function parseSideDraft(input: unknown, story: SideStory): SideDraft | null {
  return readSideDraft(input, story, false);
}

function readSideDraft(input: unknown, story: SideStory, stored: boolean): SideDraft | null {
  if (!input || typeof input !== "object") return null;
  const { title, intro, extras, rules, fit, top, height } = input as Partial<SideDraft>;
  if (typeof top !== "number" || !Number.isInteger(top) || top < (stored ? 0 : TOP_RANGE[0]) || top > TOP_RANGE[1] ||
      typeof height !== "number" || !Number.isInteger(height) || height < HEIGHT_RANGE[0] || height > HEIGHT_RANGE[1]) return null;
  if ((title !== null && (typeof title !== "string" || title.length > 225)) ||
      (intro !== null && (typeof intro !== "string" || intro.length > 450)) ||
      typeof rules !== "boolean" || typeof fit !== "boolean" ||
      !Array.isArray(extras) || extras.length > 2) return null;
  const rows: SideExtra[] = [];
  for (const extra of extras) {
    // Drop the entire legacy call, including its text. Never repurpose a
    // different article's title as a sentence of the main story.
    if (stored && isSideId(extra?.articleId)) continue;
    if (!extra || extra.articleId !== null || typeof extra.text !== "string" ||
        extra.text.length > 450 || !clean(extra.text)) return null;
    rows.push({ text: clean(extra.text), articleId: null });
  }
  const oldFrame = top < TOP_RANGE[0];
  const heading = title ? clean(title) : "";
  const lead = intro === null ? null : clean(intro);
  return {
    title: !heading || heading === clean(story.title) ? null : heading,
    intro: lead === clean(story.subtitle) ? null : lead,
    rules, fit, extras: rows,
    top: oldFrame ? PORTRAIT.top : top,
    height: oldFrame && height === 336 ? PORTRAIT.height : height,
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
  const draft = readSideDraft(row.details, story, true);
  if (!draft) return null;
  return { title: draft.title ?? story.title, draft, copy: sideCopy(draft, story) };
}

export function sideCopy(draft: SideDraft, story: SideStory): SideCopy {
  const { top, height, rules, fit } = draft;
  const lines = [draft.intro ?? story.subtitle, ...draft.extras.map(row => row.text)].filter(Boolean);
  return { lines, rules, fit, top, height };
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
