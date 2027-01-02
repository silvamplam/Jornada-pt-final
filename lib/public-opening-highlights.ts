export const OPENING_HIGHLIGHTS_TITLE = "Destaques agora";

export function isLatestLabel(title: string) {
  return /^últimas(?: notícias| 12 horas)?$/iu.test(title);
}

// Only the shared opening uses this name. Keep custom editorial headings and
// recognise editions saved with the previous default without rewriting them.
export function openingHighlightsTitle(title?: string | null) {
  const label = title?.trim();
  return !label || isLatestLabel(label) || /^destaques na hora$/iu.test(label)
    ? OPENING_HIGHLIGHTS_TITLE
    : label;
}
