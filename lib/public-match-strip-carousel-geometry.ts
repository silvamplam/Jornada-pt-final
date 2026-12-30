// Continuous editorial cells share one width with the carousel scroll step.
export const CARD_WIDTH = 147;
export const CARD_HEIGHT = 88;
export const CARD_GAP = 0;
export const CARD_STEP = CARD_WIDTH + CARD_GAP;
export const CARD_INLINE_PADDING = 6;
export const CARD_BORDER_WIDTH = 1;
export const CARD_TEAM_COLUMN_WIDTH = (
  CARD_WIDTH - (2 * CARD_BORDER_WIDTH) - (2 * CARD_INLINE_PADDING) - CARD_GAP
) / 2;
export const ARROW_ZONE_WIDTH = 28;
export const VISIBLE_CARD_COUNTS = [8, 6, 4, 2, 1] as const;

export type VisibleCardCount = (typeof VISIBLE_CARD_COUNTS)[number];

export function getMatchCarouselViewportWidth(count: VisibleCardCount): number {
  return (count * CARD_WIDTH) + ((count - 1) * CARD_GAP);
}

export function getMatchCarouselShellWidth(count: VisibleCardCount): number {
  return getMatchCarouselViewportWidth(count) + (2 * ARROW_ZONE_WIDTH);
}

export function selectMatchCarouselVisibleCardCount(availableWidth: number): VisibleCardCount {
  return VISIBLE_CARD_COUNTS.find(
    (count) => getMatchCarouselShellWidth(count) <= availableWidth
  ) ?? 1;
}

// Só um direto fora do enquadramento pode deslocar a barra. Usar passos
// inteiros para o scroll-snap não voltar a cortar o cartão no telemóvel.
export function getMatchCarouselScrollLeft(
  { scrollLeft, scrollWidth, clientWidth }: Pick<HTMLElement, "scrollLeft" | "scrollWidth" | "clientWidth">,
  liveStarts: readonly number[],
  cardWidth = CARD_WIDTH
) {
  const end = Math.max(0, scrollWidth - clientWidth);
  const current = Math.min(end, Math.max(0, scrollLeft));
  if (!liveStarts.length) return current;

  // clientWidth is integral while equal divisions of the row can be
  // fractional. Allow for the subpixel rounding of the measured edges.
  const tolerance = 0.75;
  const step = cardWidth + CARD_GAP;
  const first = liveStarts[0];
  let right = first + cardWidth;
  for (const start of liveStarts) {
    if (start + cardWidth - first > clientWidth + tolerance) break;
    right = start + cardWidth;
  }
  if (current > first + tolerance) return Math.max(0, first);
  if (current + clientWidth + tolerance >= right) return current;
  const minimum = Math.ceil((right - clientWidth - tolerance) / step) * step;
  return Math.min(end, first, minimum);
}
