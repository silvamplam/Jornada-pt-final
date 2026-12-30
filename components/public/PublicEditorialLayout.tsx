import PublicEditorialImage from "./PublicEditorialImage";
import { publicHeadlineFusionStyles, publicLiveOpeningStyles } from "./publicLiveOpeningStyles";
import { Fragment, type CSSProperties, type ReactNode } from "react";
import { excludeSelectedEditorialItemsFromLatest } from "@/lib/public-four-news-latest-dedup";
import { editorialImageFramingProps } from "@/lib/editorial-image-framing";
import PublicContextPostTitle from "./PublicContextPostTitle";
import LiveSideCopy from "./LiveSideCopy";
import { PORTRAIT, SIDE_REFERENCE_SCALE, type SideCopy } from "@/lib/live-side-composition";
import PublicLatestNewsBlock from "./PublicLatestNewsBlock";
import PublicOpeningTitle from "./PublicOpeningTitle";
import PublicLiveCopy, { LiveHeadline } from "./PublicLiveCopy";
import RoundupVideoSwitcher, { type RoundupVideoItem } from "./RoundupVideoSwitcher";
import YouTubeEmbedWithFallback from "./YouTubeEmbedWithFallback";

export type PublicEditorialHighlight = {
  score?: ReactNode;
  id: string;
  label?: string | null;
  labelColor?: string | null;
  title?: string | null;
  subtitle?: string | null;
  imageUrl?: string | null;
  linkUrl?: string | null;
};

export type PublicEditorialLatestNews = {
  id: string;
  timeLabel?: string | null;
  timeLabelColor?: string | null;
  title?: string | null;
  subtitle?: string | null;
  imageUrl?: string | null;
  linkUrl?: string | null;
};

export type PublicSideBlockData = {
  composition?: SideCopy;
  score?: ReactNode;
  isPublished: boolean;
  label?: string | null;
  labelColor?: string | null;
  title?: string | null;
  titleColor?: string | null;
  author?: string | null;
  text?: string | null;
  imageUrl?: string | null;
  linkUrl?: string | null;
  placeholder?: string;
};

export type PublicInlineMedia = {
  kind: "embed" | "direct_video";
  embedUrl?: string | null;
  videoUrl?: string | null;
  posterUrl?: string | null;
  caption?: string | null;
  contentSlug?: string | null;
  contentType?: string | null;
  title?: string | null;
};

export function PublicInlineMediaPlayer({
  media,
  fallbackPosterUrl,
  fallbackTitle,
}: {
  media: PublicInlineMedia;
  fallbackPosterUrl?: string | null;
  fallbackTitle?: string | null;
}) {
  if (media.kind === "embed" && media.embedUrl) {
    return (
      <YouTubeEmbedWithFallback
        embedUrl={media.embedUrl}
        posterUrl={media.posterUrl || fallbackPosterUrl}
        title={media.title || fallbackTitle}
        videoUrl={media.videoUrl}
      />
    );
  }

  if (media.kind === "direct_video" && media.videoUrl) {
    return (
      <video controls preload="metadata" poster={media.posterUrl || fallbackPosterUrl || undefined}>
        <source src={media.videoUrl} />
        O seu navegador nao suporta video HTML5.
      </video>
    );
  }

  return null;
}

export type PublicHeadlineData = {
  fusion?: boolean;
  liveLabel?: string | null;
  score?: ReactNode;
  title?: string | null;
  subtitle?: string | null;
  author?: string | null;
  imageUrl?: string | null;
  linkUrl?: string | null;
  inlineMedia?: PublicInlineMedia | null;
  titleColor?: string | null;
  fallbackTitle: string;
  fallbackSubtitle: string;
  titleTag?: "h1" | "h2";
};

export type PublicComplementaryData = {
  isPublished: boolean;
  sectionTitle?: string | null;
  label?: string | null;
  labelColor?: string | null;
  title?: string | null;
  text?: string | null;
  imageUrl?: string | null;
  linkUrl?: string | null;
  inlineMedia?: PublicInlineMedia | null;
};

export type PublicBelowHeadlineData = {
  highlightHeading: string;
  highlightHeadingColor?: string | null;
  highlights: PublicEditorialHighlight[];
  roundupItems: RoundupVideoItem[];
  showRoundupVideo: boolean;
  roundupHeading?: string | null;
  roundupHeadingColor?: string | null;
  initialRoundupItemId?: string | null;
  matchdayNumber?: number | null;
  complementary: PublicComplementaryData;
};

type PublicEditorialLayoutProps = {
  ariaLabel?: string;
  scope?: "home" | "matchday";
  sideBlock: PublicSideBlockData;
  headline: PublicHeadlineData;
  belowHeadline: PublicBelowHeadlineData;
  liveEdition?: boolean;
  curatedOpening?: boolean;
  latestNews: PublicEditorialLatestNews[];
  latestNewsTitle?: string;
  latestNewsTitleColor?: string | null;
  showHeadline?: boolean;
  showSideBlock?: boolean;
  showLatestNews?: boolean;
  midContent?: ReactNode;
  ownsSectionBoundary?: boolean;
};

const publicEditorialLayoutPolishStyles = `
  .public-matchday-panel.public-editorial-layout-panel {
    width: min(100%, 1200px) !important;
    max-width: 1200px !important;
    margin-left: auto !important;
    margin-right: auto !important;
    border: 0 !important;
    border-radius: 0 !important;
    background: transparent !important;
    box-shadow: none !important;
  }

  .public-editorial-layout-panel,
  .public-editorial-layout-panel * {
    box-shadow: none !important;
  }

  .public-matchday-panel.public-editorial-layout-panel[data-owns-section-boundary="false"] {
    margin-top: 0;
  }

  .public-editorial-layout-panel .public-matchday-lead-grid > .public-matchday-news,
  .public-editorial-layout-panel .public-matchday-lead-grid > .public-side-editorial-block,
  .public-editorial-layout-panel .public-matchday-depth-row > .public-matchday-main-lower,
  .public-editorial-layout-panel .public-matchday-depth-row > .public-matchday-cover-side,
  .public-editorial-layout-panel .public-roundup-video-content > .public-matchday-roundup,
  .public-editorial-layout-panel .public-roundup-video-content > .public-roundup-video-panel {
    border-left: 0 !important;
    border-right: 0 !important;
  }

  .public-editorial-layout-panel .public-matchday-cover {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: none;
    gap: 20px;
    width: 100%;
    max-width: 100%;
    box-sizing: border-box;
    margin: 0 auto;
    padding: 18px 0 22px;
    align-items: start;
    min-height: 0;
  }

  .public-editorial-layout-panel .public-matchday-lead-grid {
    display: grid;
    column-gap: 20px;
    row-gap: 20px;
    align-items: stretch;
    min-width: 0;
  }

  .public-editorial-layout-panel .public-matchday-lead-grid[data-top-columns="3"] {
    grid-template-columns: minmax(0, 1fr) minmax(220px, 235px) minmax(190px, 205px);
  }

  .public-editorial-layout-panel .public-matchday-lead-grid[data-top-columns="2"] {
    grid-template-columns: minmax(0, 1fr) minmax(210px, 260px);
  }

  .public-editorial-layout-panel .public-matchday-lead-grid[data-top-columns="1"] {
    grid-template-columns: minmax(0, 1fr);
  }

  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-main-column {
    grid-template-columns: minmax(0, 1fr);
  }

  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-main-column > .public-matchday-editorial,
  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-main-column > .public-editorial-highlights-section,
  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-main-column .public-cover-headline,
  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-main-column .public-cover-story-strip {
    width: 100%;
    min-width: 0;
    box-sizing: border-box;
  }

  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-main-column > .public-editorial-highlights-section {
    padding-right: 0;
    padding-left: 0;
  }

  @media (min-width: 1181px) {
    .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-lead-grid[data-top-columns="2"][data-has-latest="true"][data-has-context="false"] {
      grid-template-columns: minmax(0, 1fr) minmax(220px, 235px);
    }

    .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-lead-grid[data-top-columns="2"][data-has-latest="false"][data-has-context="true"] {
      grid-template-columns: minmax(0, 1fr) minmax(280px, 330px);
    }

    .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-lead-grid[data-top-columns="2"] .public-cover-headline {
      grid-template-columns: minmax(240px, 0.76fr) minmax(480px, 1.24fr);
      min-height: 285px;
    }

    .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-lead-grid[data-top-columns="1"] .public-cover-headline {
      grid-template-columns: minmax(280px, 0.7fr) minmax(580px, 1.3fr);
      min-height: 295px;
    }

    .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-lead-grid[data-top-columns="2"] .public-editorial-main-image {
      height: 285px;
      max-height: 285px;
    }

    .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-lead-grid[data-top-columns="1"] .public-editorial-main-image {
      height: 295px;
      max-height: 295px;
    }

    .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-lead-grid[data-top-columns="2"] .public-matchday-editorial h1,
    .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-lead-grid[data-top-columns="2"] .public-matchday-editorial h2,
    .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-lead-grid[data-top-columns="1"] .public-matchday-editorial h1,
    .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-lead-grid[data-top-columns="1"] .public-matchday-editorial h2 {
      font-size: clamp(28px, 1.7vw, 32px);
    }

    .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-lead-grid[data-top-columns="3"][data-has-latest="true"][data-has-context="true"] .public-cover-headline {
      grid-template-columns: minmax(300px, 1fr) minmax(0, 390px);
      gap: 16px;
    }

    .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-lead-grid[data-top-columns="3"][data-has-latest="true"][data-has-context="true"] .public-cover-headline-copy,
    .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-lead-grid[data-top-columns="3"][data-has-latest="true"][data-has-context="true"] .public-cover-headline-copy-link {
      gap: 8px;
    }

    .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-lead-grid[data-top-columns="3"][data-has-latest="true"][data-has-context="true"] .public-matchday-editorial h1,
    .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-lead-grid[data-top-columns="3"][data-has-latest="true"][data-has-context="true"] .public-matchday-editorial h2 {
      font-size: clamp(28px, 1.6vw, 30px);
      line-height: 1.12;
    }

    .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-lead-grid[data-top-columns="3"][data-has-latest="true"][data-has-context="true"] .public-cover-headline p {
      -webkit-line-clamp: 4;
      font-size: 14px;
      line-height: 1.38;
    }

    .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-lead-grid[data-top-columns="2"][data-has-latest="false"][data-has-context="true"] > .public-side-editorial-block {
      grid-template-rows: minmax(0, 1fr);
      align-content: stretch;
    }

    .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-lead-grid[data-top-columns="2"][data-has-latest="false"][data-has-context="true"] > .public-side-editorial-block .public-side-editorial-inner:has(> .public-side-editorial-image) {
      height: auto;
      min-height: 0;
      align-self: stretch;
      grid-template-rows: minmax(0, 1fr) auto;
      align-content: stretch;
    }

    .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-lead-grid[data-top-columns="2"][data-has-latest="false"][data-has-context="true"] > .public-side-editorial-block .public-side-editorial-inner:has(> .public-side-editorial-image) > .public-side-editorial-image {
      height: 100%;
      min-height: 0;
      aspect-ratio: auto;
    }
  }

  .public-editorial-layout-panel .public-matchday-lead-grid > * {
    grid-area: auto !important;
    min-width: 0;
  }

  .public-editorial-layout-panel .public-matchday-main-column {
    gap: 20px;
    padding: 0;
    border: 0;
    grid-template-rows: auto;
  }

  .public-editorial-layout-panel .public-cover-headline {
    grid-template-columns: minmax(250px, 1fr) minmax(0, 420px);
    grid-template-areas: "copy media";
    gap: 18px;
    min-height: 285px;
    padding: 0 0 10px;
  }

  .public-editorial-layout-panel .public-cover-headline-copy,
  .public-editorial-layout-panel .public-cover-headline-copy-link {
    grid-area: copy;
    display: grid;
    gap: 10px;
    align-content: start;
    min-width: 0;
  }

  .public-editorial-layout-panel .public-editorial-main-image {
    grid-area: media;
    height: 300px;
    max-height: 300px;
  }

  .public-editorial-layout-panel .public-matchday-editorial h1,
  .public-editorial-layout-panel .public-matchday-editorial h2 {
    max-width: 100%;
    font-size: clamp(30px, 1.9vw, 34px);
    line-height: 1.15;
    letter-spacing: -0.015em;
    text-transform: none;
  }

  .public-editorial-layout-panel .public-matchday-editorial h1 {
    display: block;
    -webkit-box-orient: initial;
    -webkit-line-clamp: unset;
    overflow: visible;
    text-overflow: clip;
    line-height: 1.15;
  }

  .public-editorial-layout-panel .public-cover-headline p {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 6;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 100%;
    font-size: 15px;
    line-height: 1.4;
  }

  .public-editorial-layout-panel .public-matchday-lead-grid > .public-matchday-news,
  .public-editorial-layout-panel .public-matchday-lead-grid > .public-side-editorial-block {
    align-self: stretch;
    height: 100%;
    min-height: 100%;
    padding: 0 0 0 20px;
    border: 0;
    border-left: 0 !important;
    background: transparent;
    box-shadow: none;
  }

  .public-editorial-layout-panel .public-matchday-lead-grid > .public-side-editorial-block .public-side-editorial-inner {
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
    min-height: 100%;
    align-content: start;
  }

  .public-editorial-layout-panel .public-matchday-lead-grid > .public-side-editorial-block .public-side-editorial-image {
    aspect-ratio: 4 / 3;
  }

  .public-editorial-layout-panel .public-editorial-highlights-section {
    padding-top: 0 !important;
    border: 0 !important;
    border-radius: 0 !important;
    background: transparent !important;
    box-shadow: none !important;
  }

  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-below-headline-highlights[data-highlight-count="1"] .public-cover-story-strip {
    grid-template-columns: minmax(0, 1fr);
  }

  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-below-headline-highlights[data-highlight-count="2"] .public-cover-story-strip {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .public-editorial-layout-panel .public-matchday-depth-row > .public-matchday-main-lower,
  .public-editorial-layout-panel .public-matchday-depth-row > .public-matchday-cover-side {
    padding-top: 0 !important;
    border-top: 0 !important;
    border-right: 0 !important;
    border-bottom: 0 !important;
    border-left: 0 !important;
    border-radius: 0 !important;
    background: transparent !important;
    box-shadow: none !important;
  }

  .public-editorial-layout-panel .public-roundup-video-content > .public-matchday-roundup,
  .public-editorial-layout-panel .public-roundup-video-content > .public-roundup-video-panel {
    padding: 0 !important;
    border: 0 !important;
    border-radius: 0 !important;
    background: transparent !important;
    box-shadow: none !important;
  }

  .public-editorial-layout-panel .public-matchday-depth-row {
    display: grid;
    grid-template-columns: minmax(0, 1.78fr) minmax(300px, 0.72fr);
    gap: 24px;
    align-items: start;
    min-width: 0;
    padding-top: 18px;
    border-top: 1px solid #dbe4ee;
  }

  .public-editorial-layout-panel .public-matchday-depth-row[data-public-editorial-flow] {
    grid-template-rows: max-content max-content auto;
    row-gap: 0 !important;
  }
  .public-editorial-layout-panel .public-matchday-depth-row[data-public-editorial-flow] > .public-matchday-main-lower,
  .public-editorial-layout-panel .public-matchday-depth-row[data-public-editorial-flow] > .public-below-headline-side,
  .public-editorial-layout-panel .public-matchday-depth-row[data-public-editorial-flow] .public-roundup-video-layout {
    display: grid;
    grid-template-rows: subgrid;
    grid-row: 1 / 4;
    row-gap: 0 !important;
  }
  .public-editorial-layout-panel .public-matchday-depth-row[data-public-editorial-flow] > .public-matchday-main-lower { grid-column: 1; }
  .public-editorial-layout-panel .public-matchday-depth-row[data-public-editorial-flow] > .public-below-headline-side { grid-column: 2; }
  .public-editorial-layout-panel .public-matchday-depth-row-single[data-public-editorial-flow] > .public-below-headline-side { grid-column: 1; }
  .public-editorial-layout-panel .public-matchday-depth-row[data-public-editorial-flow] .public-roundup-zone-heading,
  .public-editorial-layout-panel .public-matchday-depth-row[data-public-editorial-flow] .public-editorial-section-title {
    grid-row: 1;
    height: auto !important;
    min-height: 0 !important;
    align-self: start;
    overflow: visible;
    display: block;
    margin-bottom: 0;
  }
  .public-editorial-layout-panel .public-matchday-depth-row[data-public-editorial-flow] .public-roundup-video-content,
  .public-complement-section-content {
    grid-row: 3;
    align-self: start;
    min-width: 0;
  }
  .public-complement-section-content { display: grid; gap: 12px; }

  @media (max-width: 1180px) {
    .public-editorial-layout-panel .public-matchday-depth-row[data-public-editorial-flow]:not(.public-matchday-depth-row-single) > .public-below-headline-side {
      grid-column: 1;
      grid-row: 4;
      grid-template-rows: none;
      row-gap: 12px !important;
      margin-top: 24px;
    }
    .public-editorial-layout-panel .public-matchday-depth-row[data-public-editorial-flow]:not(.public-matchday-depth-row-single) .public-complement-section-content {
      grid-row: auto;
    }
  }

  .public-editorial-layout-panel[data-owns-section-boundary="false"] .public-matchday-cover {
    padding-top: 0;
  }

  .public-editorial-layout-panel[data-owns-section-boundary="false"] .public-matchday-depth-row {
    padding-top: 0;
    border-top: 0;
  }

  .public-editorial-layout-panel .public-matchday-depth-row-single {
    grid-template-columns: minmax(0, 1fr);
  }

  .public-editorial-layout-panel .public-matchday-depth-row > .public-matchday-cover-side {
    padding: 0;
    border: 0;
    background: transparent;
    box-shadow: none;
  }

  .public-editorial-layout-panel .public-matchday-depth-row .public-below-headline-side {
    display: grid;
    gap: 12px;
    align-content: start;
    min-height: 0;
  }

  .public-editorial-layout-panel .public-matchday-depth-row:not(.public-matchday-depth-row-single) > .public-below-headline-side {
    margin-top: 0;
  }

  .public-editorial-layout-panel .public-matchday-depth-row:not(.public-matchday-depth-row-single) .public-roundup-zone-heading,
  .public-editorial-layout-panel .public-matchday-depth-row:not(.public-matchday-depth-row-single) > .public-below-headline-side > .public-editorial-section-title {
    box-sizing: border-box;
    height: 14px;
    min-height: 14px;
    margin: 0;
    padding: 0;
    line-height: 14px;
  }



  /* Jornada pública: o destaque ao lado do resumo usa a mesma linguagem editorial,
     mas conserva a linha de cabeçalho para manter o alinhamento vertical. */
  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-depth-row:not(.public-matchday-depth-row-single) .public-roundup-zone-heading,
  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-depth-row:not(.public-matchday-depth-row-single) > .public-below-headline-side > .public-editorial-section-title {
    height: 20px;
    min-height: 20px;
    line-height: 20px;
  }

  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-depth-row:not(.public-matchday-depth-row-single) > .public-below-headline-side > .public-editorial-section-title {
    display: block;
    color: #526174;
    font-family: "Segoe UI", Arial, Helvetica, sans-serif;
    font-size: 18px;
    font-weight: 800;
    line-height: 20px;
    text-transform: uppercase;
  }

  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-depth-row:not(.public-matchday-depth-row-single) > .public-below-headline-side .public-complement-media {
    border-radius: 4px;
  }

  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-depth-row:not(.public-matchday-depth-row-single) > .public-below-headline-side .public-complement-body {
    gap: 5px;
  }

  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-depth-row:not(.public-matchday-depth-row-single) > .public-below-headline-side .public-complement-body strong {
    font-family: Georgia, "Times New Roman", serif;
    font-size: 18px;
    font-weight: 700;
    line-height: 1.12;
  }

  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-depth-row:not(.public-matchday-depth-row-single) > .public-below-headline-side .public-complement-body p {
    color: #526174;
    font-size: 13px;
    line-height: 1.3;
  }

  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-depth-row:not(.public-matchday-depth-row-single) > .public-below-headline-side .public-video-embed-fallback-label {
    right: auto;
    bottom: 10px;
    left: 10px;
    width: auto;
    min-height: 26px;
    padding: 0 9px;
    border-radius: 2px;
    background: rgba(5, 8, 12, 0.72);
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0;
  }

  .public-editorial-layout-panel .public-matchday-main-lower {
    display: block;
    min-width: 0;
    padding: 0;
    border: 0;
  }

  .public-editorial-layout-panel .public-matchday-depth-row > .public-matchday-main-lower,
  .public-editorial-layout-panel .public-matchday-depth-row > .public-matchday-cover-side,
  .public-editorial-layout-panel .public-roundup-video-content > .public-matchday-roundup,
  .public-editorial-layout-panel .public-roundup-video-content > .public-roundup-video-panel {
    border-left: 0 !important;
    border-right: 0 !important;
  }

  .public-editorial-layout-panel .public-matchday-depth-row > .public-below-headline-side .public-editorial-section-title,
  .public-editorial-layout-panel .public-matchday-depth-row > .public-below-headline-side .public-context-title {
    margin-top: 0 !important;
    padding-top: 0 !important;
    border-top: 0 !important;
  }

  .public-editorial-layout-panel .public-matchday-depth-row > .public-below-headline-side .public-editorial-section-title {
    text-transform: none;
  }

  .public-editorial-layout-panel .public-matchday-depth-row > .public-below-headline-side .public-editorial-section-title::before,
  .public-editorial-layout-panel .public-matchday-depth-row > .public-below-headline-side .public-editorial-section-title::after,
  .public-editorial-layout-panel .public-matchday-depth-row > .public-below-headline-side .public-context-title::before,
  .public-editorial-layout-panel .public-matchday-depth-row > .public-below-headline-side .public-context-title::after {
    content: none !important;
    display: none !important;
    border: 0 !important;
  }

  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-editorial h1,
  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-editorial h2,
  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-cover-headline p,
  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-below-headline-highlights .public-cover-story strong,
  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-below-headline-highlights .public-cover-story small,
  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-news-title,
  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-side-editorial-label,
  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-side-editorial-copy strong,
  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-side-editorial-copy p,
  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-depth-row .public-editorial-section-title,
  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-depth-row .public-complement-body strong,
  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-depth-row .public-complement-body p {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-editorial h1,
  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-editorial h2 {
    display: block;
    -webkit-line-clamp: unset;
    overflow: visible;
    text-overflow: clip;
  }

  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-cover-headline p {
    -webkit-line-clamp: 6;
  }

  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-below-headline-highlights .public-cover-story > span {
    display: none;
  }

  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-below-headline-highlights .public-cover-story strong {
    display: block;
    -webkit-box-orient: initial;
    -webkit-line-clamp: unset;
    overflow: visible;
    text-overflow: clip;
  }

  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-below-headline-highlights .public-cover-story small {
    -webkit-line-clamp: 3;
  }

  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-news .public-news-thumb {
    display: none;
  }

  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-news-title {
    display: block;
    -webkit-box-orient: initial;
    -webkit-line-clamp: unset;
    overflow: visible;
    text-overflow: clip;
  }

  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-side-editorial-label {
    -webkit-line-clamp: 2;
  }

  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-side-editorial-copy strong {
    display: block;
    -webkit-box-orient: initial;
    -webkit-line-clamp: unset;
    overflow: visible;
    text-overflow: clip;
  }

  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-side-editorial-copy p {
    -webkit-line-clamp: 15;
  }

  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-depth-row .public-editorial-section-title {
    -webkit-line-clamp: 1;
  }

  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-depth-row .public-complement-body p {
    -webkit-line-clamp: 3;
    line-clamp: 3;
  }

  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-depth-row .public-complement-body strong {
    display: block;
    -webkit-box-orient: initial;
    -webkit-line-clamp: unset;
    overflow: visible;
    text-overflow: clip;
  }

  .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-headline-author {
    margin: 0;
    color: #607086;
    font-size: 13px;
    font-weight: 700;
    line-height: 1.2;
  }

  .public-editorial-layout-panel .public-depth-zone-heading-placeholder {
    visibility: hidden;
    pointer-events: none;
  }

  @media (max-width: 1180px) {
    .public-editorial-layout-panel .public-matchday-lead-grid[data-top-columns="3"] {
      grid-template-columns: minmax(0, 1fr) minmax(210px, 230px);
    }

    .public-editorial-layout-panel .public-matchday-lead-grid[data-top-columns="3"] > .public-matchday-main-column {
      grid-column: 1;
      grid-row: 1;
    }

    .public-editorial-layout-panel .public-matchday-lead-grid[data-top-columns="3"] > .public-side-editorial-block {
      grid-column: 2;
      grid-row: 1;
    }

    .public-editorial-layout-panel .public-matchday-lead-grid[data-top-columns="3"] > .public-matchday-news {
      grid-column: 1 / -1;
      grid-row: 2;
      min-height: 0;
      padding: 20px 0 0;
      border-left: 0;
      border-top: 1px solid #dbe4ee;
    }

    .public-editorial-layout-panel .public-matchday-depth-row {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  @media (max-width: 840px) {
    .public-editorial-layout-panel .public-matchday-lead-grid,
    .public-editorial-layout-panel .public-matchday-depth-row {
      grid-template-columns: minmax(0, 1fr) !important;
      gap: 24px;
    }

    .public-editorial-layout-panel .public-matchday-lead-grid > * {
      grid-column: auto !important;
      grid-row: auto !important;
    }

    .public-editorial-layout-panel .public-matchday-lead-grid > .public-matchday-news,
    .public-editorial-layout-panel .public-matchday-lead-grid > .public-side-editorial-block {
      grid-column: auto !important;
      min-height: 0;
      padding: 20px 0 0;
      border-left: 0;
      border-top: 1px solid #dbe4ee;
    }
  }
  @media (max-width: 760px) {
    .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-below-headline-highlights[data-highlight-count] .public-cover-story-strip {
      grid-template-columns: minmax(0, 1fr);
      gap: 24px;
    }

    .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-below-headline-highlights .public-cover-story {
      gap: 9px;
      padding: 0 0 24px;
      border-bottom: 1px solid #dfe5eb;
    }

    .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-below-headline-highlights .public-cover-story:last-child {
      padding-bottom: 0;
      border-bottom: 0;
    }

    .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-below-headline-highlights .public-cover-story > span {
      display: block;
    }

    .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-below-headline-highlights .public-cover-story strong {
      font-size: 21px;
      line-height: 1.25;
    }

    .public-editorial-layout-panel[data-editorial-scope="matchday"] .public-below-headline-highlights .public-cover-story small {
      display: block;
      overflow: visible;
      -webkit-line-clamp: unset;
      font-size: 14px;
      line-height: 1.5;
    }
  }

  @media (max-width: 680px) {
    .public-editorial-layout-panel .public-cover-headline {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas:
        "copy"
        "media";
      min-height: 0;
    }
  }

`;

export function PublicSideBlock({
  data,
  ariaLabel = "Bloco editorial lateral da jornada",
  sectionTitle,
  linkPortrait = false,
  constrainTextToMainColumn = false
}: {
  data: PublicSideBlockData;
  ariaLabel?: string;
  sectionTitle?: string;
  linkPortrait?: boolean;
  constrainTextToMainColumn?: boolean;
}) {
  // Keep the portrait and its headline in one keyboard stop. The image must
  // remain a direct child of the grid for the editorial crop and live score.
  const href = linkPortrait && data.isPublished && data.imageUrl && data.title?.trim()
    ? data.linkUrl?.trim() || undefined
    : undefined;
  const Inner = href ? "a" : "div";
  return (
    <aside className="public-matchday-feature public-side-editorial-block" aria-label={ariaLabel}
      data-side-composed={data.composition ? "true" : undefined}
      style={data.composition ? {
        "--side-top-adjust": (data.composition.top - PORTRAIT.top) / SIDE_REFERENCE_SCALE + "px",
        "--side-scale": data.composition.height / PORTRAIT.height,
      } as CSSProperties : undefined}>
      {sectionTitle ? <h3 className="public-context-title">{sectionTitle}</h3> : null}
      <Inner className="public-side-editorial-inner" href={href} aria-label={href ? data.title?.trim() : undefined}>
        {data.isPublished ? (
          <>
            {data.imageUrl ? (
              <div className="public-side-editorial-image">
                <PublicEditorialImage imageSize="card"
                  {...editorialImageFramingProps("standard")}
                  alt=""
                  src={data.imageUrl}
                />
                {data.score}
              </div>
            ) : null}
            <LiveSideCopy className="public-side-editorial-copy" copy={data.composition}>
              {data.label ? (
                <span className="public-side-editorial-label" style={data.labelColor ? { color: data.labelColor } : undefined}>
                  {data.label}
                </span>
              ) : null}
              {data.title ? (
                data.linkUrl && !href ? (
                  <a className="public-side-editorial-title-link" href={data.linkUrl}>
                    <strong style={data.titleColor ? { color: data.titleColor } : undefined}>{data.title}</strong>
                  </a>
                ) : (
                  <strong style={data.titleColor ? { color: data.titleColor } : undefined}>{data.title}</strong>
                )
              ) : null}
              {data.author ? <small>{data.author}</small> : null}
              {!data.composition && data.text ? (
                <PublicContextPostTitle text={data.text} constrainToMainColumn={constrainTextToMainColumn} />
              ) : null}
            </LiveSideCopy>
          </>
        ) : (
          <div className="public-side-editorial-placeholder">{data.placeholder ?? "Espaco editorial por definir"}</div>
        )}
      </Inner>
    </aside>
  );
}

export function PublicHeadlineBlock({ data, alignPhotoTitle = false }: { data: PublicHeadlineData; alignPhotoTitle?: boolean }) {
  const title = data.title || data.fallbackTitle;
  const subtitle = data.subtitle || data.fallbackSubtitle;
  const linkUrl = data.linkUrl?.trim();
  const TitleTag = data.titleTag ?? "h2";
  const inlineMedia = data.inlineMedia;
  const media = inlineMedia ? (
    <div className="public-editorial-main-image">
      <PublicInlineMediaPlayer
        fallbackPosterUrl={data.imageUrl}
        fallbackTitle={title}
        media={inlineMedia}
      />
    </div>
  ) : data.imageUrl ? (
    <div className="public-editorial-main-image">
      <PublicEditorialImage imageSize="headline"
        {...editorialImageFramingProps("wide")}
        src={data.imageUrl}
        alt=""
      />
      {data.score}
    </div>
  ) : null;

  const liveLabel = data.score && data.liveLabel ? data.liveLabel : null;
  const copy = (
    <div className="public-cover-headline-copy">
      {liveLabel ? (
        <LiveHeadline label={liveLabel} title={title} tag={TitleTag} color={data.titleColor}
          align={Boolean(alignPhotoTitle && data.imageUrl && !inlineMedia)} />
      ) : alignPhotoTitle && data.imageUrl && !inlineMedia ? (
        <PublicOpeningTitle tag={TitleTag} color={data.titleColor} title={title} />
      ) : (
        <TitleTag style={data.titleColor ? { color: data.titleColor } : undefined}>{title}</TitleTag>
      )}
      {data.author ? <small className="public-headline-author">{data.author}</small> : null}
      <p>{liveLabel ? <PublicLiveCopy label={liveLabel} field="subtitle" fallback={subtitle} /> : subtitle}</p>
    </div>
  );

  if (inlineMedia) {
    return (
      <article className="public-matchday-editorial">
        <div className="public-cover-headline">
          {linkUrl ? (
            <a
              aria-label={liveLabel ? undefined : `Abrir ${title}`}
              className="public-cover-headline-copy-link"
              href={linkUrl}
              style={{ color: "inherit", textDecoration: "none" }}
            >
              {copy}
            </a>
          ) : (
            copy
          )}
          {media}
        </div>
      </article>
    );
  }

  const content = (
    <>
      {copy}
      {media}
    </>
  );

  return (
    <article className="public-matchday-editorial" data-headline-format={data.fusion ? "fusion" : undefined}>
      {linkUrl ? (
        <a
          aria-label={liveLabel ? undefined : `Abrir ${title}`}
          className="public-cover-headline public-cover-headline-link"
          href={linkUrl}
          style={{ color: "inherit", textDecoration: "none" }}
        >
          {content}
        </a>
      ) : (
        <div className="public-cover-headline">{content}</div>
      )}
    </article>
  );
}

function PublicHighlightCard({ item, imageTitleOnly = false }: { item: PublicEditorialHighlight; imageTitleOnly?: boolean }) {
  const copy = (field: "title" | "label" | "subtitle") => item.score && item.label
    ? <PublicLiveCopy label={item.label} field={field} fallback={item[field]} />
    : item[field];
  const body = (
    <>
      <div className="public-highlight-image">
        {item.imageUrl ? (
          <PublicEditorialImage imageSize="card"
            {...editorialImageFramingProps("wide")}
            src={item.imageUrl}
            alt=""
          />
        ) : null}
        {item.imageUrl ? item.score : null}
      </div>
      {!imageTitleOnly && item.label ? <span style={item.labelColor ? { color: item.labelColor } : undefined}>{copy("label")}</span> : null}
      <strong>{copy("title")}</strong>
      {!imageTitleOnly && (item.subtitle || item.score) ? <small>{copy("subtitle")}</small> : null}
    </>
  );

  return item.linkUrl ? (
    <a className="public-cover-story" href={item.linkUrl}>
      {body}
    </a>
  ) : (
    <article className="public-cover-story">{body}</article>
  );
}

export function PublicHighlightsBlock({ highlights, imageTitleOnly = false }: { highlights: PublicEditorialHighlight[]; imageTitleOnly?: boolean }) {
  return (
    <div className="public-cover-story-strip">
      {highlights.map((item) => (
        <PublicHighlightCard item={item} key={item.id} imageTitleOnly={imageTitleOnly} />
      ))}
    </div>
  );
}

export function PublicComplementaryBlock({
  data,
  ariaLabel = "Bloco complementar da jornada",
  reserveHeadingSpace = false,
  sectionFlow = false,
  sectionTitle
}: {
  data: PublicComplementaryData;
  ariaLabel?: string;
  reserveHeadingSpace?: boolean;
  sectionFlow?: boolean;
  sectionTitle?: string;
}) {
  const inlineMedia = data.inlineMedia;
  const hasVisibleContent =
    data.isPublished &&
    Boolean(inlineMedia || data.imageUrl || data.title || data.text || data.linkUrl);

  if (!hasVisibleContent) {
    return null;
  }
  const media = inlineMedia ? (
    <div className="public-complement-media">
      <PublicInlineMediaPlayer
        fallbackPosterUrl={data.imageUrl}
        fallbackTitle={data.title || "Conteúdo complementar"}
        media={inlineMedia}
      />
    </div>
  ) : data.imageUrl ? (
    <div className="public-complement-media">
      <PublicEditorialImage imageSize="half"
        {...editorialImageFramingProps("wide")}
        src={data.imageUrl}
        alt=""
      />
    </div>
  ) : null;

  const Content = sectionFlow ? "div" : Fragment;

  return (
    <aside className="public-matchday-cover-side public-editorial-flex-block public-below-headline-side" data-editorial-slot="video-ou-imagem-noticia" aria-label={ariaLabel}>
      {sectionTitle ? (
        <h3
          className="public-editorial-section-title"
          style={!data.sectionTitle && data.labelColor
            ? { color: data.labelColor }
            : undefined}
        >
          {sectionTitle}
        </h3>
      ) : reserveHeadingSpace ? (
        <h3 aria-hidden="true" className="public-editorial-section-title public-depth-zone-heading-placeholder">
          Vídeo
        </h3>
      ) : null}
      <Content {...(sectionFlow ? { className: "public-complement-section-content" } : {})}>
        {media}
        <div className="public-complement-body">
          {data.title ? (
            data.linkUrl ? (
              <a className="public-complement-title-link" href={data.linkUrl}>
                <strong>{data.title}</strong>
              </a>
            ) : (
              <strong>{data.title}</strong>
            )
          ) : null}
          {data.text ? <p>{data.text}</p> : null}
        </div>
      </Content>
    </aside>
  );
}

function PublicHighlightsSection({ data, imageTitleOnly = false }: { data: PublicBelowHeadlineData; imageTitleOnly?: boolean }) {
  if (data.highlights.length === 0) {
    return null;
  }

  return (
    <section
      className="public-matchday-roundup public-below-headline-highlights public-editorial-flex-block public-editorial-highlights-section"
      data-editorial-slot="destaques-da-manchete"
      data-highlight-count={Math.min(data.highlights.length, 3)}
      aria-label={data.highlightHeading}
    >
      {data.highlightHeading.trim() ? (
        <div className="public-editorial-block-head">
          <span
            className="public-roundup-matchday-label"
            style={data.highlightHeadingColor ? { color: data.highlightHeadingColor } : undefined}
          >
            {data.highlightHeading}
          </span>
        </div>
      ) : null}
      <PublicHighlightsBlock highlights={data.highlights} imageTitleOnly={imageTitleOnly} />
    </section>
  );
}

function PublicRoundupSummary({ data, reserveHeadingSpace = false }: { data: PublicBelowHeadlineData; reserveHeadingSpace?: boolean }) {
  if (!data.showRoundupVideo || data.roundupItems.length === 0) {
    return null;
  }

  return (
    <div className="public-matchday-main-lower public-matchday-summary-column">
      <RoundupVideoSwitcher
        items={data.roundupItems}
        initialItemId={data.initialRoundupItemId ?? null}
        heading={data.roundupHeading}
        headingColor={data.roundupHeadingColor ?? null}
        matchdayNumber={data.matchdayNumber ?? null}
        reserveHeadingSpace={reserveHeadingSpace}
      />
    </div>
  );
}

export function PublicEditorialLayout({
  ariaLabel = "Capa da jornada",
  scope = "home",
  sideBlock,
  headline,
  belowHeadline,
  latestNews,
  liveEdition = false,
  curatedOpening = false,
  latestNewsTitle,
  latestNewsTitleColor,
  showHeadline = true,
  showSideBlock = true,
  showLatestNews = true,
  midContent = null,
  ownsSectionBoundary = true,
}: PublicEditorialLayoutProps) {
  const hasHighlights = belowHeadline.highlights.length > 0;
  const hasMainColumn = showHeadline || hasHighlights;
  const hasSideBlock = showSideBlock && sideBlock.isPublished;
  // Filter against this opening only, before measuring columns or fitting rows.
  const visibleLatestNews = showLatestNews
    ? excludeSelectedEditorialItemsFromLatest(latestNews, [
        ...(showHeadline ? [headline] : []),
        ...belowHeadline.highlights,
        ...(hasSideBlock ? [sideBlock] : []),
      ])
    : [];
  const hasLatestNews = visibleLatestNews.length > 0;
  const topColumnCount = [hasMainColumn, hasLatestNews, hasSideBlock].filter(Boolean).length;
  const hasRoundupSummary = belowHeadline.showRoundupVideo && belowHeadline.roundupItems.length > 0;
  const hasComplementary =
    belowHeadline.complementary.isPublished &&
    Boolean(
      belowHeadline.complementary.inlineMedia ||
      belowHeadline.complementary.imageUrl ||
      belowHeadline.complementary.title ||
      belowHeadline.complementary.text ||
      belowHeadline.complementary.linkUrl
    );
  const hasDepthRow = hasRoundupSummary || hasComplementary;

  if (topColumnCount === 0 && !hasDepthRow && !midContent) {
    return null;
  }

  return (
    <section
      className="public-matchday-panel public-editorial-layout-panel"
      data-editorial-scope={scope}
      data-owns-section-boundary={ownsSectionBoundary ? "true" : "false"}
      aria-label={ariaLabel}
    >
      <style>{publicEditorialLayoutPolishStyles}</style>
      {scope === "matchday" && topColumnCount > 0 ? <style>{publicLiveOpeningStyles}</style> : null}
      {scope === "matchday" && showHeadline && headline.fusion ? <style>{publicHeadlineFusionStyles}</style> : null}
      <div className="public-matchday-cover">
        {topColumnCount > 0 ? (
          <div
            className="public-matchday-lead-grid"
            data-live-opening={scope === "matchday" ? "true" : undefined}
            data-top-columns={topColumnCount}
            data-has-latest={hasLatestNews ? "true" : "false"}
            data-has-context={hasSideBlock ? "true" : "false"}
          >
            {hasMainColumn ? (
              <div className="public-matchday-main-column">
                {showHeadline ? (
                  <PublicHeadlineBlock data={headline} alignPhotoTitle={scope === "matchday" && (topColumnCount === 3 || !!headline.fusion)} />
                ) : null}
                <PublicHighlightsSection data={belowHeadline} imageTitleOnly={scope === "matchday"} />
              </div>
            ) : null}
            {hasLatestNews ? (
              <PublicLatestNewsBlock
                items={visibleLatestNews}
                title={latestNewsTitle}
                titleColor={latestNewsTitleColor}
                showFirstThumbnail={scope === "home"}
                constrainToMainColumn={scope === "matchday"}
                sharedOpeningHeading={liveEdition && scope === "matchday" && topColumnCount === 3}
                curatedOpening={scope === "matchday" && curatedOpening}
                fitLiveOpening={scope === "matchday" && (topColumnCount === 3 || curatedOpening)}
              />
            ) : null}
            {hasSideBlock ? (
              <PublicSideBlock
                data={sideBlock}
                ariaLabel="Leitura editorial do tema principal"
                linkPortrait={liveEdition && scope === "matchday"}
                constrainTextToMainColumn={scope === "matchday" && hasHighlights}
              />
            ) : null}
          </div>
        ) : null}


        {!hasRoundupSummary ? midContent : null}

        {hasDepthRow ? (
          <div className={`public-matchday-depth-row${hasRoundupSummary !== hasComplementary ? " public-matchday-depth-row-single" : ""}`}
            data-public-editorial-flow={!ownsSectionBoundary ? "shared" : undefined}>
            <PublicRoundupSummary data={belowHeadline} reserveHeadingSpace={hasRoundupSummary && hasComplementary} />
            <PublicComplementaryBlock
              data={belowHeadline.complementary}
              ariaLabel="Aprofundamento editorial"
              reserveHeadingSpace={hasRoundupSummary && hasComplementary}
              sectionFlow={!ownsSectionBoundary}
              sectionTitle={
                belowHeadline.complementary.sectionTitle
                ?? belowHeadline.complementary.label
                ?? undefined
              }
            />
          </div>
        ) : null}

        {hasRoundupSummary ? midContent : null}
      </div>
    </section>
  );
}
