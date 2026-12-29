import { excludeSelectedEditorialItemsFromLatest } from "@/lib/public-four-news-latest-dedup";

import PublicLatestNewsBlock from "./PublicLatestNewsBlock";
import type { PublicEditorialLatestNews } from "./PublicEditorialLayout";
import PublicMatchdayEditorialSectionFrame from "./PublicMatchdayEditorialSectionFrame";
import PublicSideAdvertisement from "./PublicSideAdvertisement";
import {
  PublicFlexibleZoneContent,
  PublicFlexibleZoneHeading,
  type PublicFlexibleZone,
} from "./PublicFlexibleZoneRenderers";

type PublicLatestCompanionLayoutProps = Readonly<{
  zone: PublicFlexibleZone;
  anchor?: string;
  matchdayNumber: number;
  latestNews: PublicEditorialLatestNews[];
  latestNewsTitle?: string;
  latestNewsTitleColor?: string | null;
}>;

const styles = `
  .public-latest-companion-layout {
    width: 100%;
    min-width: 0;
    box-sizing: border-box;
  }

  .public-latest-companion-grid {
    display: grid;
    grid-template-columns:
      minmax(0, 2.44fr)
      minmax(250px, 1fr)
      minmax(220px, 0.88fr);
    gap: 18px;
    align-items: start;
    min-width: 0;
  }

  .public-latest-companion-grid[data-has-latest="false"] {
    grid-template-columns:
      minmax(0, 1fr)
      minmax(220px, 0.28fr);
  }

  .public-latest-companion-grid:not(:has(.public-latest-companion-ad-slot)) {
    grid-template-columns: minmax(0, 2.44fr) minmax(250px, 1fr);
  }

  .public-latest-companion-grid[data-has-latest="false"]:not(:has(.public-latest-companion-ad-slot)) {
    grid-template-columns: minmax(0, 1fr);
  }

  .public-latest-companion-zone {
    min-width: 0;
  }

  .public-latest-companion-heading > :is(h2, header) {
    margin-bottom: 0;
  }

  .public-latest-companion-content {
    min-width: 0;
    align-self: start;
  }

  .public-latest-companion-news-slot {
    display: contents;
  }

  .public-latest-companion-size {
    display: none;
  }

  .public-latest-companion-news {
    min-width: 0;
    padding-left: 16px;
    border-left: 1px solid #dfe5eb;
  }

  .public-latest-companion-news > .public-matchday-news {
    padding: 0;
    border: 0;
  }

  .public-latest-companion-news .public-news-thumb {
    display: none;
  }

  .public-latest-companion-ad {
    display: flex;
    align-self: start;
    min-width: 0;
    padding-left: 16px;
    border-left: 1px solid #dfe5eb;
  }

  .public-latest-companion-ad:empty {
    display: none;
  }

  .public-latest-companion-ad-slot {
    display: block;
    width: 100%;
    min-width: 0;
    box-sizing: border-box;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    text-decoration: none;
  }

  .public-latest-companion-ad-slot img {
    display: block;
    width: 100%;
    height: auto;
    object-fit: contain;
    object-position: top center;
  }

  @media (min-width: 1101px) {
    .public-latest-companion-grid {
      grid-template-rows: max-content max-content minmax(0, 1fr);
      row-gap: 0;
    }

    .public-latest-companion-grid > .public-latest-companion-zone,
    .public-latest-companion-news,
    .public-latest-companion-news > .public-matchday-news {
      display: grid;
      grid-row: 1 / 4;
      grid-template-rows: subgrid;
      grid-template-columns: minmax(0, 1fr);
      row-gap: 0;
      align-self: stretch;
      min-height: 0;
    }

    .public-latest-companion-zone { grid-column: 1; }
    .public-latest-companion-grid > .public-latest-companion-zone::before { display: none; }
    .public-latest-companion-content { grid-row: 3; }
    .public-latest-companion-news { grid-column: 2; }

    .public-latest-companion-news > .public-matchday-news {
      grid-column: 1;
      height: auto;
      max-height: none;
      overflow: hidden;
    }

    .public-latest-companion-news > .public-matchday-news > h3 {
      grid-row: 1;
      align-self: start;
    }

    .public-latest-companion-news .public-news-list {
      grid-row: 3;
      contain: size;
      min-height: 0;
      overflow: hidden;
    }

    .public-latest-companion-ad { grid-column: 3; grid-row: 1 / 4; }
    .public-latest-companion-grid[data-has-latest="false"] > .public-latest-companion-ad { grid-column: 2; }
  }

  @media (max-width: 1100px) {
    .public-latest-companion-layout > .public-latest-companion-grid::before { display: none; }
    .public-latest-companion-grid,
    .public-latest-companion-grid:not(:has(.public-latest-companion-ad-slot)),
    .public-latest-companion-grid[data-has-latest="false"]:not(:has(.public-latest-companion-ad-slot)),
    .public-latest-companion-grid[data-has-latest="false"] {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .public-latest-companion-grid:not(:has(.public-latest-companion-ad-slot)) .public-latest-companion-news {
      grid-column: 1 / -1;
    }

    .public-latest-companion-zone {
      grid-column: 1 / -1;
    }

    .public-latest-companion-news,
    .public-latest-companion-ad {
      padding-left: 0;
      padding-top: 18px;
      border-left: 0;
      border-top: 1px solid #dfe5eb;
    }
  }

  /* Reserve the companion's actual height before hydration in the stacked layout.
     The feed cannot size this reservation; a taller ad keeps its own row height. */
  @media (min-width: 761px) and (max-width: 1100px) {
    .public-latest-companion-news-slot {
      display: grid;
      grid-column: 1 / -1;
      grid-row: 2;
      grid-template-columns: subgrid;
      align-self: start;
      min-width: 0;
    }

    .public-latest-companion-size {
      display: block;
      grid-column: 1 / -1;
      grid-row: 1;
      visibility: hidden;
      pointer-events: none;
      padding-top: 18px;
      border-top: 1px solid transparent;
    }

    .public-latest-companion-news {
      display: grid;
      grid-column: 1;
      grid-row: 1;
      grid-template-rows: minmax(0, 1fr);
      align-self: stretch;
      min-height: 0;
      contain: size;
    }

    .public-latest-companion-news > .public-matchday-news {
      grid-area: 1 / 1;
      min-height: 0;
      overflow: hidden;
    }

    .public-latest-companion-news .public-news-list {
      contain: size;
      overflow: hidden;
    }

    .public-latest-companion-grid[data-has-latest="true"] > .public-latest-companion-ad {
      grid-column: 2;
      grid-row: 2;
    }
  }

  @media (max-width: 680px) {
    .public-latest-companion-grid,
    .public-latest-companion-grid:not(:has(.public-latest-companion-ad-slot)),
    .public-latest-companion-grid[data-has-latest="false"]:not(:has(.public-latest-companion-ad-slot)),
    .public-latest-companion-grid[data-has-latest="false"] {
      grid-template-columns: minmax(0, 1fr);
    }

    .public-latest-companion-zone {
      grid-column: auto;
    }
  }
`;

export default async function PublicLatestCompanionLayout({
  zone,
  anchor,
  matchdayNumber,
  latestNews,
  latestNewsTitle,
  latestNewsTitleColor,
}: PublicLatestCompanionLayoutProps) {
  const companionItems = zone.slots.flatMap((slot) =>
    slot.item ? [slot.item] : [],
  );

  const visibleLatestNews = excludeSelectedEditorialItemsFromLatest(
    latestNews,
    companionItems,
  );

  const sideAdvertisement = await PublicSideAdvertisement({
    className: "public-latest-companion-ad-slot",
  });

  const companionZone = (
    <div className="public-latest-companion-zone" data-public-editorial-flow="single">
      <div className="public-latest-companion-heading" data-public-editorial-heading>
        <PublicFlexibleZoneHeading zone={zone} />
      </div>
      <div className="public-latest-companion-content">
        <PublicFlexibleZoneContent
          zone={zone}
          matchdayNumber={matchdayNumber}
          showTitle={false}
        />
      </div>
    </div>
  );

  return (
    <PublicMatchdayEditorialSectionFrame kind="latest" anchor={anchor}>
      <section
        className="public-latest-companion-layout"
        aria-label="Zona editorial associada às Últimas"
      >
        <style>{styles}</style>

        <div
          className="public-latest-companion-grid"
          data-public-editorial-flow="shared"
          data-has-latest={visibleLatestNews.length > 0}
        >
          {companionZone}

          {visibleLatestNews.length > 0 ? (
            <div className="public-latest-companion-news-slot">
              <div className="public-latest-companion-size" aria-hidden="true" inert>
                {companionZone}
              </div>
              <div className="public-latest-companion-news">
                <PublicLatestNewsBlock
                  items={visibleLatestNews}
                  title={latestNewsTitle}
                  titleColor={latestNewsTitleColor}
                  constrainToCompanionZone
                />
              </div>
            </div>
          ) : null}

          {sideAdvertisement ? (
            <aside
              className="public-latest-companion-ad"
              aria-label="Publicidade"
              data-public-ad-slot="latest-companion"
            >
              {sideAdvertisement}
            </aside>
          ) : null}
        </div>
      </section>
    </PublicMatchdayEditorialSectionFrame>
  );
}
