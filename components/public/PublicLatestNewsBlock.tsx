"use client";

import PublicEditorialImage from "./PublicEditorialImage";

import { Fragment, lazy, Suspense, useState, useEffect, useRef } from "react";
import { editorialImageFramingProps } from "@/lib/editorial-image-framing";

import { useMatchStripSnapshot } from "./PublicMatchStripProvider";
import type { GoalClip } from "@/lib/liga-goal-clips";
import { selectLatestGoals } from "@/lib/public-latest-goals";
const GoalDialog=lazy(()=>import("./PublicMatchSummaryDialog"));

// A curated opening must also be readable between games.
// Hide its layout owners too; adjacent editorial content and ads remain visible.
export const publicLatestNewsMobileStyles = `
  @media (max-width: 760px) {
    .public-matchday-news[data-public-latest-news][data-opening-picks],
    .public-matchday-news[data-public-latest-news][data-live-goals] {
      display: block !important;
      height: auto !important;
      grid-row: auto !important;
    }
    .public-matchday-news[data-public-latest-news]:not([data-live-goals]):not([data-opening-picks]),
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
  goal?: GoalClip;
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
  showFirstThumbnail?: boolean;
  constrainToMainColumn?: boolean;
  sharedOpeningHeading?: boolean;
  curatedOpening?: boolean;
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
}

const clock=new Intl.DateTimeFormat("pt-PT",{timeZone:"Europe/Lisbon",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
export function withLiveGoals(items:PublicLatestNewsItem[],snapshot:ReturnType<typeof useMatchStripSnapshot>) {
  if (!snapshot) return items.slice(0,5);
  const goals=selectLatestGoals(snapshot.currentMatches,snapshot.goalClips,snapshot.nowMs);
  const rows=goals.map(goal=>({
    id:"goal-"+goal.id, goal, title:goal.title,
    timeLabel:clock.format(goal.published)+" · VÍDEO | "+goal.pair
  }));
  return [...rows,...items.slice(0,5-rows.length)];
}

const latestLabelStyles = `
  .public-news-item[data-opening-goal] { position: relative; }
  button.public-opening-goal {
    display: grid;
    background: transparent;
    border: 0;
    padding: 0;
    font: inherit;
    color: inherit;
    text-align: left;
    cursor: pointer;
    width: 100%;
  }
  /* The whole row between the rules belongs to this one video trigger. */
  button.public-opening-goal::after {
    content: "";
    position: absolute;
    inset: 0;
  }
  button.public-opening-goal:focus-visible::after {
    outline: 2px solid #164f72;
    outline-offset: -2px;
  }
  button.public-opening-goal:is(:hover, :focus-visible) .public-news-title {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  button.public-opening-goal .public-news-context > span:first-child::before {
    content: "";
    display: inline-block;
    border-block: .32em solid transparent;
    border-left: .48em solid #002a6a;
    margin-inline-end: .38em;
    vertical-align: .04em;
  }
  .public-goal-loading {
    position: fixed;
    z-index: 100;
    bottom: 1rem;
    left: 50%;
    transform: translateX(-50%);
    padding: .5rem 1rem;
    background: #062443;
    color: white;
  }
  button.public-news-title {
    text-align: left;
    background: transparent;
    border: 0;
    padding: 0;
    cursor: pointer;
    width: 100%;
  }
  button.public-news-title:hover { text-decoration: underline; }
  button.public-news-title > span {
    display: inline-block;
    border-block: .29em solid transparent;
    border-left: .42em solid #002a6a;
    margin-right: .1em;
    vertical-align: .04em;
  }
  .public-news-list .public-news-label {
    color: #002a6a;
    font-size: 12px;
    font-weight: 900;
    line-height: 1.2;
    overflow-wrap: anywhere;
  }

  .public-news-list .public-news-label time {
    display: inline;
    font: inherit;
    color: #c40012;
    white-space: nowrap;
  }

  .public-news-list .public-news-meta time {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 1px;
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.01em;
  }

  .public-news-meta time::after {
    content: "";
    flex: 1;
    border-top: 1px solid #253a5024;
  }

  .public-news-meta .public-news-context {
    display: flex;
    flex-wrap: wrap;
    column-gap: 10px;
    min-inline-size: 0;
    overflow: hidden;
  }

  .public-news-context > span + span {
    position: relative;
  }

  /* The dot sits in the gap and is clipped when the subject wraps to a new line. */
  .public-news-context > span + span::before {
    content: "·";
    position: absolute;
    inset-inline-start: -7px;
    color: #728191;
  }
`;

// Keep the editorial label intact. Only the live desktop layout uses the
// lowercase styling, leaving mixed-case names and short acronyms alone.
function openingLabelParts(label: string, subject = false) {
  if (/\p{Ll}/u.test(label)) return label;
  return label.split(/(\p{Lu}{2,})/u).map((word, i) => {
    if (i % 2 === 0 || /^(UEFA|FIFA|FIBA|UECL|CONMEBOL|CONCACAF|VAR|NBA|MMA|WRC|ATP|WTA|EUA)$/u.test(word)) return word;
    const connective = /^(DA|DE|DO|DAS|DOS|NA|NO|NAS|NOS|EM)$/u.test(word);
    if (!connective && word.length < 4) return word;
    const initial = i > 1 && (subject || connective) ? 0 : 1;
    return (
      <Fragment key={i}>
        {word.slice(0, initial)}<span className="public-news-normal-case">{word.slice(initial)}</span>
      </Fragment>
    );
  });
}

function LatestTimeLabel({ label, color, opening }: {
  label: string;
  color?: string | null;
  opening: boolean;
}) {
  const text = label.trim();
  const clock = text.match(/^([01]?\d|2[0-3]):[0-5]\d(?=$|[\s·|])/u)?.[0];
  const context = text.slice(clock?.length ?? 0).trim();
  const heading = opening && clock ? context.replace(/^[·|–—-]\s*/u, "") : context;
  // Split once, after removing the time. The rest is one editorial subject.
  const separator = opening ? heading.search(/[|·]/u) : -1;
  const first = separator > 0 ? heading.slice(0, separator).trimEnd() : heading;
  const subject = separator > 0 ? heading.slice(separator + 1).trimStart() : "";

  return (
    <div className={opening ? "public-news-label public-news-meta" : "public-news-label"}>
      {clock && (
        <time dateTime={clock.padStart(5, "0")} style={color ? { color } : undefined}>
          {clock}
        </time>
      )}
      {clock && first && " "}
      {opening && first ? (
        <div className="public-news-context">
          <span>{openingLabelParts(first)}</span>
          {subject && <> <span>{openingLabelParts(subject, true)}</span></>}
        </div>
      ) : first}
    </div>
  );
}

function OpeningGoal({ goal, onPlay }: { goal: GoalClip; onPlay: (goal: GoalClip) => void }) {
  const published = `Vídeo publicado às ${clock.format(goal.published)}`;
  return (
    <button type="button" className="public-news-copy public-opening-goal" aria-haspopup="dialog"
      title={published} aria-label={`Ver vídeo. ${goal.pair}. ${goal.title}. ${published}`}
      onClick={event => {
        event.currentTarget.focus({ preventScroll: true });
        onPlay(goal);
      }}>
      <span className="public-news-label public-news-meta">
        <span className="public-news-context">
          <span>Vídeo</span>{" "}<span>{goal.pair}</span>
        </span>
      </span>
      <span className="public-news-title">{goal.title}</span>
    </button>
  );
}

export default function PublicLatestNewsBlock({
  items,
  title,
  titleColor,
  showFirstThumbnail = false,
  constrainToMainColumn = false,
  sharedOpeningHeading = false,
  curatedOpening = false,
  fitLiveOpening = false,
  constrainToFourNewsGrid = false,
  constrainToCompanionZone = false,
  sectionFlow = false,
}: PublicLatestNewsBlockProps) {
  const rootRef = useRef<HTMLElement | null>(null);
  const configuredTitle = title?.trim() ?? "";
  const defaultHeading = sharedOpeningHeading ? "Destaques na hora" : "Últimas";
  const standardLabel = /^últimas(?: notícias| 12 horas)?$/iu.test(configuredTitle) ||
    configuredTitle === defaultHeading;
  const openingLatest = fitLiveOpening && (sharedOpeningHeading || curatedOpening || standardLabel);
  const sharedHeading = sharedOpeningHeading && openingLatest;
  const visibleTitle = openingLatest && (standardLabel || !configuredTitle) ? defaultHeading : configuredTitle;
  // The host has already removed the opening stories. Keep the first five
  // eligible rows together, including during hydration and font changes.
  const snapshot=useMatchStripSnapshot();
  const [playing,setPlaying]=useState<GoalClip|null>(null);
  const visibleItems: PublicLatestNewsItem[] = openingLatest ? withLiveGoals(items,snapshot) : items;

  useEffect(() => {
    const root = rootRef.current;

    if (
      !root || openingLatest ||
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
    openingLatest,
    constrainToMainColumn,
    constrainToFourNewsGrid,
    constrainToCompanionZone,
    items,
    visibleTitle,
  ]);

  return (
    <>
    {sharedHeading && <h3 id="destaques-na-hora" className="public-opening-highlights-title">{visibleTitle}</h3>}
    <aside
      className="public-matchday-news"
      data-public-latest-news
      data-opening-picks={curatedOpening || undefined}
      data-live-goals={visibleItems.some(item=>item.goal) || undefined}
      data-public-editorial-flow={sectionFlow ? "single" : undefined}
      aria-label={visibleTitle || "Notícias"}
      ref={rootRef}
    >
      <style>{latestLabelStyles + publicLatestNewsMobileStyles}</style>
      {visibleTitle && !sharedHeading ? (
        <h3
          className={openingLatest ? "public-opening-latest-title" : undefined}
          data-public-editorial-heading={sectionFlow || undefined}
          style={!openingLatest && titleColor ? { color: titleColor } : undefined}
        >
          {visibleTitle}
        </h3>
      ) : null}

      <ul className="public-news-list">
        {visibleItems.map((item, index) => openingLatest && item.goal ? (
          <li className="public-news-item" key={item.id} data-opening-goal>
            <OpeningGoal goal={item.goal} onPlay={setPlaying} />
          </li>
        ) : (
          <li
            className="public-news-item"
            key={item.id}
          >
            {showFirstThumbnail && index === 0 && item.imageUrl ? (
              <picture className="public-news-thumb">
                {/* The entire home list is hidden at this breakpoint. */}
                <source media="(max-width: 760px)" srcSet="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" />
                <PublicEditorialImage imageSize="latest"
                  {...editorialImageFramingProps("wide")}
                  alt=""
                  src={item.imageUrl}
                />
              </picture>
            ) : null}

            <div className="public-news-copy">
              {item.timeLabel ? (
                <LatestTimeLabel label={item.timeLabel} color={item.timeLabelColor} opening={fitLiveOpening} />
              ) : null}

              {item.goal ? (
                <button type="button" className="public-news-title" aria-haspopup="dialog"
                  aria-label={"Ver vídeo. "+item.goal.pair+". "+item.goal.title}
                  onClick={()=>setPlaying(item.goal!)}>
                  <span aria-hidden="true" /> {item.title}
                </button>
              ) : item.linkUrl ? (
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
    {playing && <Suspense fallback={<span className="public-goal-loading" role="status">A abrir vídeo…</span>}><GoalDialog goal
      summary={{title:playing.pair+" · "+playing.title+(openingLatest ? " · Publicado às "+clock.format(playing.published) : ""),embedUrl:playing.embedUrl}}
      onClose={()=>setPlaying(null)} /></Suspense>}
    </>
  );
}
