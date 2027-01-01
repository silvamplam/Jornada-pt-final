"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode
} from "react";
import {
  ARROW_ZONE_WIDTH,
  CARD_GAP,
  CARD_HEIGHT,
  CARD_INLINE_PADDING,
  CARD_TEAM_COLUMN_WIDTH,
  CARD_WIDTH,
  getMatchCarouselScrollLeft,
  getMatchCarouselShellWidth,
  getMatchCarouselViewportWidth,
  selectMatchCarouselVisibleCardCount,
  type VisibleCardCount
} from "@/lib/public-match-strip-carousel-geometry";
import styles from "./PublicMatchStrip.module.css";

type PublicMatchStripCarouselProps = {
  children: ReactNode;
  layout?: "fixed" | "fluid-peek";
};

type CarouselEdgeGeometry = {
  completeCardCount: number;
  firstCardStart: number;
  liveBefore: boolean;
  liveAfter: boolean;
};

const EMPTY_EDGE_GEOMETRY: CarouselEdgeGeometry = {
  completeCardCount: 0,
  firstCardStart: 0,
  liveBefore: false,
  liveAfter: false
};

const PEEK_TOTAL_CARD_COUNT = 8;
const PEEK_CLEAR_CARD_COUNT = 8;
const PEEK_EDGE_FADE_WIDTH = CARD_INLINE_PADDING * 2;
const PEEK_CARD_HEIGHT = CARD_HEIGHT;
const PEEK_CONTENT_WIDTH =
  (PEEK_TOTAL_CARD_COUNT * CARD_WIDTH) +
  ((PEEK_TOTAL_CARD_COUNT - 1) * CARD_GAP);
const PEEK_VIEWPORT_WIDTH = PEEK_CONTENT_WIDTH;

type CarouselGeometryStyle = CSSProperties & {
  "--match-card-width": string;
  "--match-card-height": string;
  "--match-card-gap": string;
  "--match-card-inline-padding": string;
  "--match-card-team-column-width": string;
  "--match-carousel-arrow-zone-width": string;
  "--match-carousel-edge-fade-width": string;
  "--match-carousel-peek-content-width": string;
  "--match-carousel-peek-card-height": string;
  "--match-carousel-peek-viewport-width": string;
  "--match-carousel-shell-width": string;
  "--match-carousel-viewport-width": string;
};

export default function PublicMatchStripCarousel({
  children,
  layout = "fixed"
}: PublicMatchStripCarouselProps) {
  const availableWidthRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const lastFocus = useRef<{ cards: HTMLElement[]; width: number; trackWidth: number; target: number } | null>(null);
  const [visibleCardCount, setVisibleCardCount] = useState<VisibleCardCount>(1);
  const [canMoveBack, setCanMoveBack] = useState(false);
  const [canMoveForward, setCanMoveForward] = useState(false);
  const [edgeGeometry, setEdgeGeometry] = useState(EMPTY_EDGE_GEOMETRY);
  const viewportWidth = getMatchCarouselViewportWidth(visibleCardCount);
  const shellWidth = getMatchCarouselShellWidth(visibleCardCount);
  const geometryStyle = {
    "--match-card-width": `${CARD_WIDTH}px`,
    "--match-card-height": `${CARD_HEIGHT}px`,
    "--match-card-gap": `${CARD_GAP}px`,
    "--match-card-inline-padding": `${CARD_INLINE_PADDING}px`,
    "--match-card-team-column-width": `${CARD_TEAM_COLUMN_WIDTH}px`,
    "--match-carousel-arrow-zone-width": `${ARROW_ZONE_WIDTH}px`,
    "--match-carousel-edge-fade-width": `${PEEK_EDGE_FADE_WIDTH}px`,
    "--match-carousel-peek-content-width": `${PEEK_CONTENT_WIDTH}px`,
    "--match-carousel-peek-card-height": `${PEEK_CARD_HEIGHT}px`,
    "--match-carousel-peek-viewport-width": `${PEEK_VIEWPORT_WIDTH}px`,
    "--match-carousel-shell-width": layout === "fluid-peek" ? "100%" : `${shellWidth}px`,
    "--match-carousel-viewport-width": layout === "fluid-peek" ? "100%" : `${viewportWidth}px`
  } as CarouselGeometryStyle;

  const updateVisibleCardCount = useCallback(() => {
    const availableWidth = availableWidthRef.current?.getBoundingClientRect().width ?? 0;
    if (availableWidth <= 0) return;

    const nextCount = selectMatchCarouselVisibleCardCount(availableWidth);
    setVisibleCardCount((currentCount) => currentCount === nextCount ? currentCount : nextCount);
  }, []);

  useLayoutEffect(() => {
    if (layout === "fluid-peek") return;

    const availableWidthElement = availableWidthRef.current;
    if (!availableWidthElement) return;

    updateVisibleCardCount();
    const observer = typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(updateVisibleCardCount);
    observer?.observe(availableWidthElement);

    if (!observer) {
      window.addEventListener("resize", updateVisibleCardCount);
    }

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", updateVisibleCardCount);
    };
  }, [layout, updateVisibleCardCount]);

  const updateNavigation = useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const maximumScroll = Math.max(Math.round(viewport.scrollWidth - viewport.clientWidth), 0);
    const boundedScrollLeft = Math.min(Math.max(viewport.scrollLeft, 0), maximumScroll);
    if (Math.abs(viewport.scrollLeft - boundedScrollLeft) > 0.5) {
      viewport.scrollLeft = boundedScrollLeft;
    }
    const nextCanMoveBack = boundedScrollLeft > 1;
    const nextCanMoveForward = boundedScrollLeft < maximumScroll - 1;
    setCanMoveBack(nextCanMoveBack);
    setCanMoveForward(nextCanMoveForward);

    if (layout !== "fluid-peek") return;
    const viewportRect = viewport.getBoundingClientRect();
    const cards = Array.from(
      viewport.querySelectorAll<HTMLElement>("[data-public-match-card]")
    );
    const cardRects = cards.map((card) => card.getBoundingClientRect());

    const insetTolerance = 1;
    const completeCardCount = cardRects.filter((rect) => (
      rect.left >= viewportRect.left - insetTolerance &&
      rect.right <= viewportRect.right + insetTolerance
    )).length;
    const firstCardStart = cardRects[0]
      ? Math.round(cardRects[0].left - viewportRect.left)
      : 0;
    const liveRects = cardRects.filter((_, i) =>
      cards[i].dataset.liveFocus === "true" && cards[i].dataset.interrupted !== "true"
    );
    const nextGeometry = {
      completeCardCount,
      firstCardStart,
      liveBefore: nextCanMoveBack && liveRects.some(rect => rect.left < viewportRect.left - insetTolerance),
      liveAfter: nextCanMoveForward && liveRects.some(rect => rect.right > viewportRect.right + insetTolerance)
    };

    setEdgeGeometry((currentGeometry) => (
      currentGeometry.completeCardCount === nextGeometry.completeCardCount &&
      currentGeometry.firstCardStart === nextGeometry.firstCardStart &&
      currentGeometry.liveBefore === nextGeometry.liveBefore &&
      currentGeometry.liveAfter === nextGeometry.liveAfter
        ? currentGeometry
        : nextGeometry
    ));
  }, [layout]);

  const revealMatch = useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport || !viewport.clientWidth) return;

    const chosen = viewport.querySelector<HTMLElement>("[data-public-match-card]:target");
    const cards = chosen ? [chosen] : Array.from(viewport.querySelectorAll<HTMLElement>("[data-live-focus='true']"));
    // After an explicit target and live games, show as many upcoming picks
    // as fit, starting with the next kickoff. Leave all older results reachable.
    if (!cards.length) {
      cards.push(...Array.from(viewport.querySelectorAll<HTMLElement>("[data-upcoming-focus]")));
    }
    if (!cards.length) {
      const first = viewport.querySelector<HTMLElement>("[data-other-competition]");
      if (first) cards.push(first);
    }
    if (!cards.length) {
      // Fim do jogo: o cartão mantém-se no lugar, com a crónica e o resumo.
      lastFocus.current = null;
      return;
    }

    // O relógio e a passagem pelo intervalo preservam a navegação do leitor.
    const previous = lastFocus.current;
    const width = viewport.clientWidth;
    const trackWidth = viewport.scrollWidth;
    if (previous && previous.width === width && previous.trackWidth === trackWidth
      && previous.cards.length === cards.length
      && cards.every((card, index) => previous.cards[index] === card)) return;
    const origin = viewport.getBoundingClientRect().left - viewport.scrollLeft;
    // A Edição ajusta a largura à página. Não arredondar cada posição
    // antes de calcular o passo, para não perder um jogo na extremidade.
    const rects = cards.map(card => card.getBoundingClientRect());
    const starts = rects.map(rect => rect.left - origin);
    const left = getMatchCarouselScrollLeft(viewport, starts, rects[0].width || CARD_WIDTH);
    // A reader who moved away from the automatic position may already be
    // following another live game. Keep it visible when both cannot fit.
    if (previous && previous.width === width && previous.trackWidth === trackWidth
      && Math.abs(viewport.scrollLeft - previous.target) > 1
      && cards.some((card, i) => previous.cards.includes(card)
        && starts[i] >= viewport.scrollLeft - 1
        && starts[i] + rects[i].width <= viewport.scrollLeft + width + 1
        && (starts[i] < left - 1 || starts[i] + rects[i].width > left + width + 1))) {
      lastFocus.current = { ...previous, cards };
      return;
    }
    lastFocus.current = { cards, width, trackWidth, target: left };
    if (Math.abs(viewport.scrollLeft - left) < 0.5) return;
    viewport.scrollTo({
      left,
      behavior: previous ? "auto" : "instant"
    });
  }, []);

  useLayoutEffect(() => {
    revealMatch();
    updateNavigation();
  }, [children, revealMatch, updateNavigation]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const onResize = () => {
      revealMatch();
      updateNavigation();
    };
    viewport.addEventListener("scroll", updateNavigation, { passive: true });
    window.addEventListener("resize", onResize);
    window.addEventListener("hashchange", onResize);

    const observer = typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(onResize);
    observer?.observe(viewport);
    if (trackRef.current) observer?.observe(trackRef.current);
    return () => {
      viewport.removeEventListener("scroll", updateNavigation);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("hashchange", onResize);
      observer?.disconnect();
    };
  }, [revealMatch, updateNavigation]);

  const move = (direction: -1 | 1) => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const maximumScroll = Math.max(Math.round(viewport.scrollWidth - viewport.clientWidth), 0);
    const boundedScrollLeft = Math.min(Math.max(viewport.scrollLeft, 0), maximumScroll);
    const first = trackRef.current?.firstElementChild;
    const step = (first?.getBoundingClientRect().width || CARD_WIDTH) + CARD_GAP;
    const currentStep = Math.round(boundedScrollLeft / step);
    const targetScroll = Math.round(Math.min(
      Math.max((currentStep + direction) * step, 0),
      maximumScroll
    ));
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    viewport.scrollTo({
      left: targetScroll,
      behavior: reducedMotion ? "auto" : "smooth"
    });
  };

  return (
    <div className={styles.carouselMeasure} data-public-match-carousel-measure ref={availableWidthRef}>
      <div
        className={styles.carousel}
        data-public-match-carousel
        data-carousel-layout={layout}
        data-can-move-forward={canMoveForward ? "true" : undefined}
        data-can-move-back={canMoveBack ? "true" : undefined}
        data-complete-card-count={layout === "fluid-peek" ? edgeGeometry.completeCardCount : undefined}
        data-first-card-start={layout === "fluid-peek" ? edgeGeometry.firstCardStart : undefined}
        data-clear-card-count={layout === "fluid-peek" ? PEEK_CLEAR_CARD_COUNT : undefined}
        data-edge-fade-width={layout === "fluid-peek" ? PEEK_EDGE_FADE_WIDTH : undefined}
        data-peek-content-width={layout === "fluid-peek" ? PEEK_CONTENT_WIDTH : undefined}
        data-peek-viewport-width={layout === "fluid-peek" ? PEEK_VIEWPORT_WIDTH : undefined}
        data-visible-cards={layout === "fixed" ? visibleCardCount : undefined}
        style={geometryStyle}
      >
        <button
          aria-label={edgeGeometry.liveBefore ? "Ver jogo anterior. Há um jogo em direto à esquerda." : "Ver jogo anterior"}
          data-live-beyond={edgeGeometry.liveBefore || undefined}
          className={`${styles.carouselButton} ${styles.carouselButtonBack}`}
          disabled={!canMoveBack}
          onClick={() => move(-1)}
          type="button"
        >
          <span aria-hidden="true">‹</span>
        </button>
        <div className={styles.carouselViewport} data-public-match-carousel-viewport ref={viewportRef}>
          <div
            className={`${styles.row} public-matchday-strip`}
            data-matchday-strip
            ref={trackRef}
          >
            {children}
          </div>
        </div>
        <button
          aria-label={edgeGeometry.liveAfter ? "Ver jogo seguinte. Há um jogo em direto à direita." : "Ver jogo seguinte"}
          data-live-beyond={edgeGeometry.liveAfter || undefined}
          className={`${styles.carouselButton} ${styles.carouselButtonForward}`}
          disabled={!canMoveForward}
          onClick={() => move(1)}
          type="button"
        >
          <span aria-hidden="true">›</span>
        </button>
      </div>
    </div>
  );
}
