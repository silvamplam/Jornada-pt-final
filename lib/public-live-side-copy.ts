import calls from "../data/chamadas-laterais.json";

type Source = {
  linkUrl: string | null;
  title: string | null;
  label: string | null;
  text: string | null;
};

// A correction to any part of the source invalidates the previous short copy.
// The full article and every other placement keep their own fields.
export function liveSideCopy(source: Source): { label: null; text: string | null } {
  const { linkUrl, title, label, text } = source;
  const edited = calls.find(({ source: original }) =>
    original.linkUrl === linkUrl && original.title === title
    && original.label === label && original.text === text
  )?.summary.trim();
  if (edited) return { label: null, text: edited };

  // Until the desk writes a summary, retain the reported result and competition
  // together. Never infer a winner, venue or match status from a score.
  const context = label?.trim();
  const body = text?.trim();
  if (!context) return { label: null, text: body || null };
  const caption = context.replace(/\s*\|\s*/g, " · ");
  if (!body) return { label: null, text: caption };
  const key = context.toLocaleLowerCase("pt-PT");
  if ([title, body].some(value => value?.toLocaleLowerCase("pt-PT").includes(key))) {
    return { label: null, text: body };
  }
  if (/\b\d{1,3}\s*[-–‑]\s*\d{1,3}\b/.test(context)) {
    return { label: null, text: caption };
  }
  return { label: null, text: `${caption} · ${body}` };
}
