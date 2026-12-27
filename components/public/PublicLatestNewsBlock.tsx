"use client";

import PublicEditorialImage from "./PublicEditorialImage";

import { Fragment, lazy, Suspense, useState, useEffect, useRef } from "react";
import { editorialImageFramingProps } from "@/lib/editorial-image-framing";

import { useMatchStripSnapshot } from "./PublicMatchStripProvider";
import type { GoalClip } from "@/lib/liga-goal-clips";
const GoalDialog=lazy(()=>import("./PublicMatchSummaryDialog"));

// Only the live opening containing confirmed videos is visible on mobile.
// Hide its layout owners too; adjacent editorial content and ads remain visible.
export const publicLatestNewsMobileStyles = `
  @media (max-width: 760px) {
    .public-matchday-news[data-public-latest-news][data-live-goals] {
      display: block !important;
      height: auto !important;
      grid-row: auto !important;
    }
    .public-matchday-news[data-public-latest-news]:not([data-live-goals]),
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
  const games=snapshot?.currentMatches ?? [];
  if (!snapshot) return items.slice(0,5);
  // Merge queues by time without reordering a game's score sequence or
  // displacing a later goal because a previous video arrived late.
  const queues=games.filter(m=>m.status==="live" || m.status==="halftime" ||
    (m.status==="finished" && !m.summary?.embedUrl)).map(m=>({
    waiting:m.status==="finished",
    clips:(snapshot.goalClips?.[m.id] ?? []).filter(c=>c.kickoff===Date.parse(m.kickoff_at??"")
      && c.home<=(m.home_score??-1) && c.away<=(m.away_score??-1)
      && (m.status==="finished" || snapshot.nowMs-c.kickoff<5*3600000))
      .sort((a,b)=>b.home+b.away-a.home-a.away)
  }));
  // Keep the five-row limit. Reserve room for goals awaiting the full
  // replay, even when later news would otherwise push them out.
  const reserved=queues.reduce((n,q)=>n+(q.waiting?q.clips.length:0),0);
  let newsSlots=Math.max(0,5-reserved);
  const result: PublicLatestNewsItem[]=[];
  const now=clock.format(snapshot.nowMs);
  const recency=(hhmm:string)=>(hhmm>now?"0":"1")+hhmm;
  let index=0;
  while (result.length<5) {
    const queue=queues.filter(q=>q.clips.length).sort((a,b)=>b.clips[0].published-a.clips[0].published)[0]?.clips;
    const label=items[index]?.timeLabel?.match(/^\d\d:\d\d/)?.[0];
    if (!queue || (newsSlots>0 && label && recency(label)>recency(clock.format(queue[0].published)))) {
      if (!items[index]) break;
      newsSlots--;
      result.push(items[index++]);
      continue;
    }
    const goal=queue.shift()!;
    result.push({id:"goal-"+goal.id,goal,title:goal.title,
      timeLabel:clock.format(goal.published)+" · VÍDEO | "+goal.pair});
  }
  return result;
}

const latestLabelStyles = `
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

export default function PublicLatestNewsBlock({
  items,
  title,
  titleColor,
  showFirstThumbnail = false,
  constrainToMainColumn = false,
  fitLiveOpening = false,
  constrainToFourNewsGrid = false,
  constrainToCompanionZone = false,
  sectionFlow = false,
}: PublicLatestNewsBlockProps) {
  const rootRef = useRef<HTMLElement | null>(null);
  const configuredTitle = title?.trim() ?? "";
  const openingLatest = fitLiveOpening && /^últimas(?: notícias| 12 horas)?$/iu.test(configuredTitle);
  const visibleTitle = openingLatest ? "Últimas" : configuredTitle;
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
    <aside
      className="public-matchday-news"
      data-public-latest-news
      data-live-goals={visibleItems.some(item=>item.goal) || undefined}
      data-public-editorial-flow={sectionFlow ? "single" : undefined}
      aria-label={visibleTitle || "Notícias"}
      ref={rootRef}
    >
      <style>{latestLabelStyles + publicLatestNewsMobileStyles}</style>
      {visibleTitle ? (
        <h3
          className={openingLatest ? "public-opening-latest-title" : undefined}
          data-public-editorial-heading={sectionFlow || undefined}
          style={!openingLatest && titleColor ? { color: titleColor } : undefined}
        >
          {visibleTitle}
        </h3>
      ) : null}

      <ul className="public-news-list">
        {visibleItems.map((item, index) => (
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
    {playing && <Suspense fallback={null}><GoalDialog goal
      summary={{title:playing.pair+" · "+playing.title,embedUrl:playing.embedUrl}}
      onClose={()=>setPlaying(null)} /></Suspense>}
    </>
  );
}
