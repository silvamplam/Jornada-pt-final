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

// cardLeft is relative to the whole track, even after a manual scroll.
export function getMatchCarouselScrollLeft(
  { scrollLeft, scrollWidth, clientWidth }: Pick<HTMLElement, "scrollLeft" | "scrollWidth" | "clientWidth">,
  cardLeft: number,
  cardWidth: number,
  live: boolean
) {
  const end = Math.max(0, scrollWidth - clientWidth);
  // The focus is the first live or half-time card. If it fits at the right
  // edge, every other live card and the last fixture fit there as well.
  if (live && cardLeft >= end) return end;
  if (cardLeft >= scrollLeft - 0.5 && cardLeft + cardWidth <= scrollLeft + clientWidth + 0.5) {
    return scrollLeft;
  }
  return Math.min(Math.max(0, Math.round(cardLeft)), end);
}
