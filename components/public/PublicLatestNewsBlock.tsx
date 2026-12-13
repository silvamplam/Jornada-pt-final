"use client";

import PublicEditorialImage from "./PublicEditorialImage";

import { useEffect, useRef } from "react";
import { editorialImageFramingProps } from "@/lib/editorial-image-framing";

// One responsive policy for every public placement of the shared latest feed.
// Hide its layout owners too; adjacent editorial content and ads remain visible.
export const publicLatestNewsMobileStyles = `
  @media (max-width: 760px) {
    .public-matchday-news[data-public-latest-news],
    .public-latest-companion-news:has(> [data-public-latest-news]),
    .public-four-news-latest-column:has([data-public-latest-news]) {
      display: none;
    }

    .public-editorial-layout-panel .public-matchday-lead-grid:has(> [data-public-latest-news]) {
      grid-template-areas: none;
    }

    .public-matchday-lead-grid:has(> [data-public-latest-news]:only-child),
    .public-editorial-layout-panel:has(> .public-matchday-cover > .public-matchday-lead-grid:only-child > [data-public-latest-news]:only-child),
    [data-public-editorial-section-frame="latest"]:has(> .public-thematic-latest-only-layout):not(:has(.public-thematic-latest-only-ad-column)) {
      display: none;
    }

    .public-latest-companion-grid:has(.public-latest-companion-news) > .public-latest-companion-ad,
    .public-four-news-latest-grid:has(.public-four-news-latest-column) > .public-four-news-ad-column {
      grid-column: 1 / -1;
    }

    /* A latest-only frame can still contain an active advertisement. */
    [data-public-editorial-section-frame="latest"]:has(> .public-thematic-latest-only-layout) {
      margin-top: 0;
      padding-top: 0;
    }

    [data-public-editorial-section-frame="latest"]:has(> .public-thematic-latest-only-layout)::before {
      display: none;
    }

    .public-thematic-latest-only-ad-column {
      margin-top: 0;
      padding-top: 0;
      border-top: 0;
    }
  }
`;

export type PublicLatestNewsItem = {
  id: string;
  timeLabel?: string | null;
  timeLabelColor?: string | null;
  title?: string | null;
  subtitle?: string | null;
  imageUrl?: string | null;
  linkUrl?: string | null;
};

type PublicLatestNewsBlockProps = {
  items: PublicLatestNewsItem[];
  title?: string;
  titleColor?: string | null;
  constrainToMainColumn?: boolean;
  fitLiveOpening?: boolean;
  constrainToFourNewsGrid?: boolean;
  constrainToCompanionZone?: boolean;
  sectionFlow?: boolean;
};

// In the three-column opening, the stories and photograph set the available
// height. Measure the feed once at its actual width and keep a complete prefix.
function fitOpeningList(list: HTMLElement) {
  const rows = Array.from(list.querySelectorAll<HTMLElement>(".public-news-item"));
  for (const row of rows) row.style.removeProperty("display");
  const height = list.getBoundingClientRect().height;
  if (!height) return;
  const gap = Number.parseFloat(getComputedStyle(list).rowGap) || 0;
  let used = 0;
  let count = 0;
  for (const row of rows) {
    const next = used + row.getBoundingClientRect().height;
    if (count > 0 && next + count * gap > height + 0.5) break;
    used = next;
    count++;
  }

  for (const row of rows.slice(count)) row.style.display = "none";
  const spacing = count > 1 ? (height - used) / (count - 1) : 0;
  list.style.setProperty("--latest-rule-offset", `${-spacing / 2}px`);
}

function OpeningTimeLabel({ label, color }: { label: string; color?: string | null }) {
  // A line break can replace the editorial separator, without losing the score.
  const [first, ...rest] = label.split(" | ");
  const [clock, ...context] = first.split(" · ");
  const time = /^\d{2}:\d{2}$/.test(clock) ? clock : undefined;
  return (
    <div className="public-news-meta" style={color ? { color } : undefined}>
      {time ? <time dateTime={time}>{clock}</time> : clock}
      {context.length > 0 && <> · {context.join(" · ")}</>}
      {rest.length > 0 && <span>{rest.join(" | ")}</span>}
    </div>
  );
}

export default function PublicLatestNewsBlock({
  items,
  title,
  titleColor,
  constrainToMainColumn = false,
  fitLiveOpening = false,
  constrainToFourNewsGrid = false,
  constrainToCompanionZone = false,
  sectionFlow = false,
}: PublicLatestNewsBlockProps) {
  const rootRef = useRef<HTMLElement | null>(null);
  const visibleTitle = title?.trim() ?? "";

  useEffect(() => {
    const root = rootRef.current;

    if (
      !root ||
      (!constrainToMainColumn && !constrainToFourNewsGrid && !constrainToCompanionZone)
    ) {
      return;
    }

    const grid = constrainToCompanionZone
      ? root.closest(".public-latest-companion-grid")
      : constrainToFourNewsGrid
        ? root.closest(".public-four-news-latest-grid")
        : root.closest(".public-matchday-lead-grid");

    const mainColumn = constrainToFourNewsGrid || constrainToCompanionZone
      ? null
      : grid?.querySelector<HTMLElement>(
          ".public-matchday-main-column",
        );

    const editorialBoundary = constrainToCompanionZone
      ? (
          grid?.querySelector<HTMLElement>(
            ".public-latest-companion-zone",
          ) ?? null
        )
      : constrainToFourNewsGrid
      ? (
          grid?.querySelector<HTMLElement>(
            ".public-four-news-grid",
          ) ?? null
        )
      : (
          mainColumn?.querySelector<HTMLElement>(
            '[data-editorial-slot="destaques-da-manchete"]',
          ) ??
          (mainColumn?.lastElementChild as HTMLElement | null)
        );

    const list = root.querySelector<HTMLElement>(
      ".public-news-list",
    );

    if (fitLiveOpening && list) {
      // The grid can also resize without a window resize (fonts, new copy).
      const sync = () => fitOpeningList(list);
      const observer = new ResizeObserver(sync);
      observer.observe(list);
      let active = true;
      void document.fonts?.ready.then(() => { if (active) sync(); });
      sync();
      return () => {
        active = false;
        observer.disconnect();
        list.style.removeProperty("--latest-rule-offset");
        list.querySelectorAll<HTMLElement>(".public-news-item").forEach((row) => {
          row.style.removeProperty("display");
        });
      };
    }

    if (!editorialBoundary || !list) {
      return;
    }

    const collapseBreakpoint = constrainToCompanionZone
      ? "(max-width: 760px)"
      : constrainToFourNewsGrid
      ? "(max-width: 1100px)"
      : "(max-width: 1180px)";

    let frameId = 0;

    const resetItems = () => {
      list
        .querySelectorAll<HTMLElement>(".public-news-item")
        .forEach((item) => {
          item.style.removeProperty("display");
        });
    };

    const syncHeightAndVisibleItems = () => {
      window.cancelAnimationFrame(frameId);

      if (window.matchMedia(collapseBreakpoint).matches) {
        if (!constrainToCompanionZone) {
          root.style.removeProperty("height");
          root.style.removeProperty("max-height");
        }
        resetItems();
        return;
      }

      // Companion geometry is owned by CSS. Only the list's visibility changes.
      if (!constrainToCompanionZone) {
        const availableHeight = Math.max(
          0,
          Math.floor(editorialBoundary.getBoundingClientRect().bottom - root.getBoundingClientRect().top),
        );
        root.style.height = `${availableHeight}px`;
        root.style.maxHeight = `${availableHeight}px`;
      }

      resetItems();

      frameId = window.requestAnimationFrame(() => {
        const limit =
          (constrainToCompanionZone
            ? list.getBoundingClientRect().bottom
            : editorialBoundary.getBoundingClientRect().bottom) + 0.5;

        let hideFollowing = false;

        list
          .querySelectorAll<HTMLElement>(".public-news-item")
          .forEach((item) => {
            if (
              hideFollowing ||
              item.getBoundingClientRect().bottom > limit
            ) {
              hideFollowing = true;
              item.style.display = "none";
            }
          });
      });
    };

    const observer = new ResizeObserver(
      syncHeightAndVisibleItems,
    );

    observer.observe(editorialBoundary);
    if (constrainToCompanionZone) observer.observe(list);

    window.addEventListener(
      "resize",
      syncHeightAndVisibleItems,
    );

    syncHeightAndVisibleItems();

    return () => {
      window.cancelAnimationFrame(frameId);
      observer.disconnect();

      window.removeEventListener(
        "resize",
        syncHeightAndVisibleItems,
      );

      if (!constrainToCompanionZone) {
        root.style.removeProperty("height");
        root.style.removeProperty("max-height");
      }

      resetItems();
    };
  }, [
    fitLiveOpening,
    constrainToMainColumn,
    constrainToFourNewsGrid,
    constrainToCompanionZone,
    items,
    visibleTitle,
  ]);

  return (
    <aside
      className="public-matchday-news"
      data-public-latest-news
      data-public-editorial-flow={sectionFlow ? "single" : undefined}
      aria-label={visibleTitle || "Notícias"}
      ref={rootRef}
    >
      <style>{publicLatestNewsMobileStyles}</style>
      {visibleTitle ? (
        <h3
          data-public-editorial-heading={sectionFlow || undefined}
          style={
            titleColor
              ? { color: titleColor }
              : undefined
          }
        >
          {visibleTitle}
        </h3>
      ) : null}

      <ul className="public-news-list">
        {items.map((item) => (
          <li
            className="public-news-item"
            key={item.id}
          >
            {!fitLiveOpening && item.imageUrl ? (
              <div className="public-news-thumb">
                <PublicEditorialImage imageSize="latest"
                  {...editorialImageFramingProps("wide")}
                  alt=""
                  src={item.imageUrl}
                />
              </div>
            ) : null}

            <div className="public-news-copy">
              {fitLiveOpening && item.timeLabel ? (
                <OpeningTimeLabel label={item.timeLabel} color={item.timeLabelColor} />
              ) : item.timeLabel ? (
                <time
                  dateTime={item.timeLabel}
                  style={
                    item.timeLabelColor
                      ? { color: item.timeLabelColor }
                      : undefined
                  }
                >
                  {item.timeLabel}
                </time>
              ) : null}

              {item.linkUrl ? (
                <a
                  className="public-news-title"
                  href={item.linkUrl}
                >
                  {item.title}
                </a>
              ) : (
                <span className="public-news-title">
                  {item.title}
                </span>
              )}

              {!fitLiveOpening && item.subtitle ? (
                <p className="public-news-subtitle">
                  {item.subtitle}
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </aside>
  );
}
