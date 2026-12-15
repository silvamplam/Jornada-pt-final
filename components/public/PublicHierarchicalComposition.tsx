import PublicEditorialImage from "./PublicEditorialImage";
import { Fragment, type ReactNode } from "react";

import { HEADLINE_TITLE_COLOR_BY_CLASSIFICATION } from "@/lib/editorial-classifications";
import { leftLeadStyles } from "./publicLeftLeadStyles";
import { twoLeadStyles } from "./publicTwoLeadStyles";
import {
  hierarchicalCompositionMediaSnapshot,
  isPublishableHierarchicalCompositionEditorial,
  type HierarchicalCompositionEditorial,
  type HierarchicalCompositionSlot,
  type HierarchicalCompositionSlotKey,
} from "@/lib/editorial-hierarchical-composition";
import type { CSSProperties } from "react";
import type { HistoricalCompositionBlockKey } from "@/lib/editorial-historical-composition-workspace";
import {
  hierarchicalEditorialImageFramingProps,
} from "@/lib/editorial-image-framing";

import PublicBeyondMatchdayNews, { type PublicBeyondMatchdayNewsItem } from "./PublicBeyondMatchdayNews";
import { PublicEditorialLayout, PublicInlineMediaPlayer, type PublicComplementaryData } from "./PublicEditorialLayout";
import type { RoundupVideoItem } from "./RoundupVideoSwitcher";

type PublicHierarchicalCompositionProps = {
  blockOrder?: HistoricalCompositionBlockKey[] | null;
  editorial?: HierarchicalCompositionEditorial | null;
  editorialHref?: string | null;
  afterOpeningNews?: ReactNode;
  editorialAfter?: ReactNode;
  slots: HierarchicalCompositionSlot[];
  roundupItems?: RoundupVideoItem[];
  roundupHeading?: string | null;
  roundupHeadingColor?: string | null;
  matchdayNumber?: number | null;
  videoHighlight?: PublicComplementaryData | null;
  beyondMatchdayItems?: PublicBeyondMatchdayNewsItem[];
  headlineTitleColor?: string | null;
  zone1Title?: string | null;
  zone2Title?: string | null;
  showEmptySlots?: boolean;
  allowPartialSlots?: boolean;
  ariaLabel?: string;
  wrapLegacySection?: (children: ReactNode, key: string) => ReactNode;
  wrapVideoSection?: (children: ReactNode, key: string) => ReactNode;
};

export type PublicHierarchicalPosteriorMomentsProps = Pick<
  PublicHierarchicalCompositionProps,
  "roundupItems" | "roundupHeading" | "roundupHeadingColor" | "matchdayNumber" | "videoHighlight" | "beyondMatchdayItems" | "wrapLegacySection"
> & {
  includeV13PreviewStructure?: boolean;
  ownsSectionBoundary?: boolean;
  style?: CSSProperties;
};

const hierarchicalV13PreviewStructureStyles = `
  .public-hierarchical-v13-preview .public-roundup-scroll-frame,
  .public-hierarchical-v13-preview .public-roundup-video-panel,
  .public-hierarchical-v13-preview .public-roundup-video-block {
    min-width: 0;
  }

  .public-hierarchical-v13-preview .public-roundup-scroll-frame,
  .public-hierarchical-v13-preview .public-complement-media {
    position: relative;
    overflow: hidden;
  }

  .public-hierarchical-v13-preview .public-roundup-scroll-window {
    overflow-y: auto;
  }

  .public-hierarchical-v13-preview .public-roundup-switch-item {
    display: grid;
    align-items: center;
    min-width: 0;
  }

  .public-hierarchical-v13-preview .public-roundup-meta,
  .public-hierarchical-v13-preview .public-roundup-active-meta {
    display: flex;
    align-items: baseline;
    min-width: 0;
  }

  .public-hierarchical-v13-preview .public-roundup-video-block,
  .public-hierarchical-v13-preview .public-complement-body {
    display: grid;
    min-width: 0;
  }

  .public-hierarchical-v13-preview .public-roundup-switch-item strong,
  .public-hierarchical-v13-preview .public-roundup-switch-item small {
    min-width: 0;
  }

  .public-hierarchical-v13-preview .public-complement-media > img,
  .public-hierarchical-v13-preview .public-complement-media > video {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .public-hierarchical-v13-preview .public-complement-title-link {
    color: inherit;
    text-decoration: none;
  }
`;

const hierarchicalPosteriorMomentsStyles = `
  .public-hierarchical-posterior-moments {
    display: grid;
    gap: 34px;
    width: 100%;
    min-width: 0;
  }

  .public-hierarchical-videos {
    padding-top: 24px;
    border-top: 2px solid #10151b;
  }

  .public-hierarchical-posterior-moments[data-owns-section-boundary="false"] .public-hierarchical-videos {
    padding-top: 0;
    border-top: 0;
  }

  @media (max-width: 840px) {
    .public-hierarchical-posterior-moments {
      gap: 28px;
    }

    .public-hierarchical-videos {
      padding-top: 20px;
    }
  }

  @media (max-width: 680px) {
    .public-hierarchical-posterior-moments {
      gap: 24px;
    }

    .public-hierarchical-videos {
      padding-top: 18px;
    }
  }
`;

export const HIERARCHICAL_PUBLIC_INTERPRETIVE_SLOT_MAP = {
  dominant: "dominant_main",
  chronicles: ["other_chronicle_1", "other_chronicle_2", "other_chronicle_3"],
  analysis: {
    dominant: "secondary_strong_1",
    center: ["secondary_strong_2", "secondary_1", "secondary_2"],
    side: ["dominant_side_top", "dominant_side_bottom"],
  },
  otherGames: {
    primary: "secondary_3",
    second: "secondary_4",
    compact: ["closing_1", "closing_2", "closing_3"],
  },
} as const;

const hierarchicalCompositionStyles = `
  .public-hierarchical-composition {
    border: 0 !important;
    border-radius: 0 !important;
    background: var(--hierarchical-composition-paper, #ffffff) !important;
    box-shadow: none !important;
  }

  .public-hierarchical-composition,
  .public-hierarchical-composition * {
    box-shadow: none !important;
  }

  .public-hierarchical-live-layouts {
    margin-top: 0;
    padding-top: 0;
  }
  .composition-interpretive-preview {
    --composition-interpretive-preview-gap: 64px;

    display: grid;
    gap: var(--composition-interpretive-preview-gap);
    width: 100%;
    max-width: 1200px;
    min-width: 0;
    box-sizing: border-box;
    margin-inline: auto;
    background: var(--hierarchical-composition-paper, #ffffff);
    color: #10151b;
  }

  .composition-interpretive-preview[data-video-section-framed="true"] > [data-public-editorial-section-frame="video"] {
    margin-top: calc(var(--public-editorial-section-transition) - var(--composition-interpretive-preview-gap));
  }

  .composition-interpretive-preview[data-video-section-framed="true"] > .public-hierarchical-framed-video-group {
    margin-top: calc(0px - var(--composition-interpretive-preview-gap));
  }

  .composition-interpretive-opening {
    display: grid;
    grid-template-columns: repeat(12, minmax(0, 1fr));
    gap: 28px;
    min-width: 0;
  }

  .composition-interpretive-news {
    display: grid;
    grid-column: span 9;
    align-content: start;
    gap: 34px;
    min-width: 0;
  }

  .composition-interpretive-editorial {
    position: relative;
    grid-column: span 3;
    align-self: start;
    min-width: 0;
    padding-left: 24px;
    border-left: 1px solid #dfe5eb;
  }

  .composition-interpretive-editorial::before {
    display: block;
    width: 54px;
    height: 2px;
    margin-bottom: 14px;
    background: #d71920;
    content: "";
  }

  .composition-interpretive-editorial-kicker,
  .composition-interpretive-label,
  .composition-interpretive-title,
  .composition-interpretive-subtitle,
  .composition-interpretive-editorial h3,
  .composition-interpretive-editorial p {
    margin: 0;
    font-family: Arial, Helvetica, sans-serif;
  }

  .composition-interpretive-editorial-kicker {
    display: block;
    color: #10151b;
    font-size: 11px;
    font-weight: 900;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .composition-interpretive-mock-label {
    display: block;
    margin-top: 7px;
    color: #8a96a5;
    font-size: 9px;
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .composition-interpretive-editorial h3 {
    margin-top: 16px;
    font-family: Georgia, "Times New Roman", serif;
    font-size: 23px;
    font-weight: 700;
    line-height: 1.05;
    letter-spacing: -0.01em;
  }

  .composition-interpretive-editorial-body {
    display: grid;
    gap: 9px;
    margin-top: 14px;
  }

  .composition-interpretive-editorial-copy {
    margin: 0 !important;
    color: #3f4c5d;
    font-family: Georgia, "Times New Roman", serif !important;
    font-size: 13.5px;
    font-weight: 400;
    line-height: 1.5;
  }

  .composition-interpretive-editorial-signature {
    margin-top: 16px !important;
    padding-top: 10px;
    border-top: 1px solid #dfe5eb;
    color: #10151b;
    font-size: 12px;
    font-weight: 800;
  }

  .composition-interpretive-editorial-title-link {
    color: inherit;
    text-decoration: none;
  }

  .composition-interpretive-editorial-title-link:hover {
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 3px;
  }

  .composition-interpretive-editorial-more {
    display: inline-block;
    margin-top: 14px;
    color: #c40012;
    font-size: 11px;
    font-weight: 900;
    letter-spacing: 0.03em;
    text-decoration: none;
    text-transform: uppercase;
  }

  .composition-interpretive-editorial-more:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .composition-interpretive-editorial-ad-slot {
    display: flex;
    justify-content: center;
    margin-top: 20px;
    padding-top: 20px;
    border-top: 1px solid #dfe5eb;
  }

  .composition-interpretive-editorial-ad-slot > a {
    display: block;
    overflow: hidden;
    width: min(100%, 158px);
    background: #ffffff;
    color: inherit;
    text-decoration: none;
  }

  .composition-interpretive-editorial-ad-slot img {
    display: block;
    width: 100%;
    height: auto;
  }

  @media (min-width: 981px) {
    .composition-interpretive-editorial:has(.composition-interpretive-editorial-ad-slot) {
      display: flex;
      flex-direction: column;
      align-self: stretch;
    }

    /* Only the creative adapts to the space left by the natural editorial height. */
    .composition-interpretive-editorial-ad-slot {
      flex: 1;
      min-height: 0;
      contain: size;
    }

    .composition-interpretive-editorial-ad-slot > a {
      display: flex;
      justify-content: center;
      align-items: flex-start;
      height: 100%;
      max-height: 320px;
      background: transparent;
      overflow: visible;
    }

    .composition-interpretive-editorial-ad-slot img {
      width: auto;
      height: auto;
      max-width: min(100%, 120px);
      max-height: 100%;
      object-fit: contain;
    }
  }

  .composition-interpretive-dominant {
    display: grid;
    grid-template-columns: minmax(0, 5fr) minmax(0, 4fr);
    gap: 24px;
    min-width: 0;
    align-items: start;
  }

  .composition-interpretive-dominant .composition-interpretive-media {
    aspect-ratio: 3 / 2;
  }

  .composition-interpretive-dominant .composition-interpretive-copy {
    display: grid;
    align-content: start;
    gap: 10px;
    padding-top: 4px;
  }

  .composition-interpretive-dominant .composition-interpretive-title {
    font-family: Georgia, "Times New Roman", serif;
    font-size: clamp(28px, 1.7vw, 32px);
    font-weight: 700;
    line-height: 1.15;
    letter-spacing: -0.015em;
    -webkit-line-clamp: 4;
    line-clamp: 4;
  }

  .composition-interpretive-dominant .composition-interpretive-subtitle {
    font-size: 15px;
    line-height: 1.48;
    -webkit-line-clamp: 6;
    line-clamp: 6;
  }

  .composition-interpretive-chronicles {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 22px;
    min-width: 0;
  }

  .composition-interpretive-chronicle,
  .composition-interpretive-analysis-main,
  .composition-interpretive-analysis-medium,
  .composition-interpretive-analysis-side-item,
  .composition-interpretive-other-featured,
  .composition-interpretive-other-second-featured,
  .composition-interpretive-other-compact {
    min-width: 0;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
  }

  .composition-interpretive-chronicle {
    display: grid;
    align-content: start;
    gap: 8px;
  }

  .composition-interpretive-chronicle .composition-interpretive-media {
    aspect-ratio: 16 / 9;
  }

  .composition-interpretive-chronicle .composition-interpretive-title {
    font-size: 19px;
    font-weight: 800;
    line-height: 1.22;
    -webkit-line-clamp: 4;
    line-clamp: 4;
  }

  .composition-interpretive-chronicle .composition-interpretive-subtitle {
    color: #6d7989;
    font-size: 12.5px;
    line-height: 1.52;
    -webkit-line-clamp: 3;
    line-clamp: 3;
  }

  .composition-interpretive-section,
  .composition-interpretive-preview > [data-public-editorial-section-frame="zone"] {
    position: relative;
    min-width: 0;
    padding-top: 32px;
    border-top: 0;
  }

  .composition-interpretive-preview > [data-public-editorial-section-frame="zone"],
  .public-hierarchical-posterior-moments > [data-public-editorial-section-frame="zone"] {
    margin-top: 0;
  }

  .composition-interpretive-section[data-owns-section-boundary="false"],
  .public-hierarchical-posterior-moments > [data-public-editorial-section-frame="zone"] {
    padding-top: 0;
  }

  .public-hierarchical-composition [data-public-editorial-section-frame="zone"] .public-beyond-matchday-header {
    padding: 0;
    border: 0;
    background: transparent;
  }

  .composition-interpretive-preview > .composition-interpretive-section::before,
  .composition-interpretive-preview > .public-beyond-matchday::before {
    position: absolute;
    top: 5px;
    right: 0;
    left: 0;
    height: 1px;
    background: linear-gradient(
      90deg,
      rgba(108, 130, 154, 0.20) 0%,
      rgba(133, 153, 174, 0.09) 28%,
      rgba(144, 162, 181, 0) 100%
    );
    content: "";
    pointer-events: none;
  }

  .composition-interpretive-preview > .composition-interpretive-section::after,
  .composition-interpretive-preview > .public-beyond-matchday::after {
    position: absolute;
    top: 4px;
    right: 32%;
    left: 0;
    height: 10px;
    background: linear-gradient(
      90deg,
      rgba(178, 191, 205, 0.045) 0%,
      rgba(178, 191, 205, 0.018) 35%,
      rgba(182, 194, 208, 0) 100%
    );
    content: "";
    pointer-events: none;
  }


  .composition-interpretive-preview > :first-child {
    padding-top: 0;
  }

  .composition-interpretive-preview > :first-child::before {
    display: none;
    content: none;
  }

  .public-hierarchical-composition h2.composition-interpretive-section-heading {
    display: block;
    margin: 0 0 16px;
    color: #526173;
    font-family: "Segoe UI", Arial, Helvetica, sans-serif;
    font-size: 18px;
    font-weight: 800;
    letter-spacing: 0;
    line-height: 1.15;
    text-transform: uppercase;
  }

  .composition-interpretive-analysis-grid {
    display: grid;
    grid-template-columns: repeat(12, minmax(0, 1fr));
    align-items: stretch;
    gap: 28px;
    min-width: 0;
  }

  .composition-interpretive-analysis-main {
    display: grid;
    grid-column: span 4;
    align-content: start;
    gap: 9px;
  }

  .composition-interpretive-analysis-main .composition-interpretive-media {
    aspect-ratio: 2 / 1;
  }

  .composition-interpretive-analysis-main .composition-interpretive-copy {
    display: grid;
    gap: 7px;
  }

  .composition-interpretive-analysis-main .composition-interpretive-title {
    font-size: 24px;
    font-weight: 800;
    line-height: 1.22;
    -webkit-line-clamp: 3;
    line-clamp: 3;
  }

  .composition-interpretive-analysis-main .composition-interpretive-subtitle {
    font-size: 14px;
    line-height: 1.48;
    -webkit-line-clamp: 4;
    line-clamp: 4;
  }

  .composition-interpretive-analysis-center {
    display: grid;
    grid-column: span 5;
    grid-template-rows: repeat(3, auto);
    align-content: space-between;
    gap: 18px;
    height: 100%;
  }

  .composition-interpretive-analysis-medium {
    display: grid;
    grid-template-columns: minmax(156px, 1.08fr) minmax(0, 1.72fr);
    gap: 14px;
    align-items: stretch;
    padding-bottom: 18px;
    border-bottom: 1px solid #dfe5eb;
  }

  .composition-interpretive-analysis-medium:last-child {
    padding-bottom: 0;
    border-bottom: 0;
  }

  .composition-interpretive-analysis-medium .composition-interpretive-media-link {
    display: block;
    align-self: start;
    height: auto;
  }

  .composition-interpretive-analysis-medium .composition-interpretive-media {
    aspect-ratio: 4 / 3;
    height: auto;
    min-height: 0;
  }

  .composition-interpretive-analysis-medium .composition-interpretive-copy {
    display: grid;
    align-content: start;
    gap: 6px;
    min-height: 96px;
  }

  .composition-interpretive-analysis-medium .composition-interpretive-title {
    font-size: 16px;
    font-weight: 800;
    line-height: 1.22;
    -webkit-line-clamp: 3;
    line-clamp: 3;
  }

  .composition-interpretive-analysis-medium .composition-interpretive-subtitle {
    font-size: 11px;
    line-height: 1.46;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }

  .composition-interpretive-analysis-side {
    display: grid;
    grid-column: span 3;
    grid-template-rows: repeat(2, auto);
    align-content: space-between;
    gap: 18px;
    height: 100%;
  }

  .composition-interpretive-analysis-side-item {
    display: grid;
    align-content: start;
    gap: 6px;
    padding-bottom: 18px;
    border-bottom: 1px solid #dfe5eb;
  }

  .composition-interpretive-analysis-side-item:last-child {
    padding-bottom: 0;
    border-bottom: 0;
  }

  .composition-interpretive-analysis-side-item .composition-interpretive-media {
    aspect-ratio: 2.45 / 1;
  }

  .composition-interpretive-analysis-side-item .composition-interpretive-title {
    font-size: 15px;
    font-weight: 800;
    line-height: 1.22;
    -webkit-line-clamp: 3;
    line-clamp: 3;
  }

  .composition-interpretive-analysis-side-item .composition-interpretive-subtitle {
    font-size: 10.5px;
    line-height: 1.45;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }

  .composition-interpretive-other-games-layout {
    display: grid;
    grid-template-columns: repeat(12, minmax(0, 1fr));
    align-items: stretch;
    gap: 28px;
    min-width: 0;
  }

  .composition-interpretive-other-left {
    display: grid;
    grid-column: span 7;
    grid-template-rows: repeat(2, auto);
    align-content: space-between;
    gap: 24px;
    height: 100%;
    min-width: 0;
  }

  .composition-interpretive-other-featured {
    display: grid;
    align-content: start;
    gap: 9px;
  }

  .composition-interpretive-other-featured .composition-interpretive-media {
    aspect-ratio: 3 / 1;
  }

  .composition-interpretive-other-featured .composition-interpretive-title {
    font-size: 22px;
    font-weight: 800;
    line-height: 1.22;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }

  .composition-interpretive-other-featured .composition-interpretive-subtitle {
    font-size: 12.5px;
    line-height: 1.48;
    -webkit-line-clamp: 3;
    line-clamp: 3;
  }

  .composition-interpretive-other-second-featured {
    display: grid;
    grid-template-columns: minmax(0, 0.82fr) minmax(0, 1.58fr);
    gap: 14px;
    align-items: start;
    padding-top: 20px;
    border-top: 1px solid #dfe5eb;
  }

  .composition-interpretive-other-second-featured .composition-interpretive-media {
    aspect-ratio: 16 / 9;
  }

  .composition-interpretive-other-second-featured .composition-interpretive-copy {
    display: grid;
    align-content: start;
    gap: 7px;
  }

  .composition-interpretive-other-second-featured .composition-interpretive-title {
    font-size: 18px;
    font-weight: 800;
    line-height: 1.22;
    -webkit-line-clamp: 3;
    line-clamp: 3;
  }

  .composition-interpretive-other-second-featured .composition-interpretive-subtitle {
    font-size: 12.5px;
    line-height: 1.48;
    -webkit-line-clamp: 3;
    line-clamp: 3;
  }

  .composition-interpretive-other-compact-column {
    display: grid;
    grid-column: span 5;
    grid-template-rows: repeat(3, minmax(0, 1fr));
    align-content: stretch;
    gap: 0;
    height: 100%;
    min-width: 0;
  }

  .composition-interpretive-other-compact {
    display: grid;
    grid-template-columns: minmax(128px, 0.94fr) minmax(0, 1.46fr);
    column-gap: 14px;
    row-gap: 6px;
    align-items: stretch;
    padding-block: 14px;
    border-top: 1px solid #dfe5eb;
  }

  .composition-interpretive-other-compact:first-child {
    padding-top: 0;
    border-top: 0;
  }

  .composition-interpretive-other-compact:last-child {
    padding-bottom: 0;
  }

  .composition-interpretive-other-compact .composition-interpretive-media-link {
    display: block;
    align-self: start;
    height: auto;
  }

  .composition-interpretive-other-compact .composition-interpretive-media {
    aspect-ratio: 16 / 9;
    height: auto;
    min-height: 0;
  }

  .composition-interpretive-other-compact .composition-interpretive-copy {
    display: grid;
    align-content: start;
    gap: 6px;
    min-height: 92px;
  }

  .composition-interpretive-other-compact .composition-interpretive-title {
    min-height: calc(3 * 15px * 1.17);
    font-size: 15px;
    font-weight: 750;
    line-height: 1.22;
    -webkit-line-clamp: 3;
    line-clamp: 3;
  }

  .composition-interpretive-other-compact > .composition-interpretive-subtitle {
    grid-column: 1 / -1;
    align-self: start;
    font-size: 12.5px;
    line-height: 1.48;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }

  .composition-interpretive-media {
    display: block;
    overflow: hidden;
    width: 100%;
    min-width: 0;
    background: #e7ebef;
  }

  .composition-interpretive-media img,
  .composition-interpretive-media > video {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .composition-interpretive-media > .public-video-embed-root {
    width: 100%;
    height: 100%;
  }

  .composition-interpretive-media-missing,
  .composition-interpretive-slot-empty {
    display: grid;
    place-items: center;
    min-height: 120px;
    color: #6d7b8c;
    font-size: 10px;
    font-weight: 800;
    text-align: center;
    text-transform: uppercase;
  }

  .composition-interpretive-label {
    color: #526173;
    font-family: "Segoe UI", Arial, Helvetica, sans-serif;
    font-size: 12.5px;
    font-weight: 700;
    letter-spacing: 0;
    line-height: 1.22;
    text-transform: none;
  }

  .composition-interpretive-title {
    display: block !important;
    overflow: visible !important;
    color: #10151b;
    text-overflow: clip !important;
    -webkit-box-orient: initial !important;
    -webkit-line-clamp: unset !important;
    line-clamp: unset !important;
    height: auto;
    max-height: none;
    padding-block: 0.11em;
    box-sizing: border-box;
  }

  .composition-interpretive-title a {
    color: inherit;
    text-decoration: none;
  }

  .composition-interpretive-title a:hover {
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 3px;
  }

  .composition-interpretive-subtitle {
    display: -webkit-box;
    overflow: hidden;
    color: #5f6d7e;
    font-weight: 400;
    text-overflow: ellipsis;
    -webkit-box-orient: vertical;
  }



  /* JORNADA-SEPARADORES-FADE-LINE-INICIO */

  .composition-interpretive-preview > .composition-interpretive-section::before,
  .composition-interpretive-preview > .public-beyond-matchday::before {
    right: 0;
    left: 0;
    height: 1px;
    background: linear-gradient(
      90deg,
      rgba(76, 101, 128, 0.34) 0%,
      rgba(94, 118, 143, 0.25) 28%,
      rgba(117, 138, 159, 0.15) 56%,
      rgba(145, 162, 179, 0.07) 78%,
      rgba(171, 184, 198, 0) 100%
    );
  }

  .composition-interpretive-preview > .composition-interpretive-section::after,
  .composition-interpretive-preview > .public-beyond-matchday::after {
    display: none;
    content: none;
  }

  /* JORNADA-SEPARADORES-FADE-LINE-FIM */

  @media (max-width: 980px) {
    .composition-interpretive-preview {
      --composition-interpretive-preview-gap: 50px;
    }

    .composition-interpretive-section,
    .composition-interpretive-preview > [data-public-editorial-section-frame="zone"] {
      padding-top: 26px;
    }

    .composition-interpretive-preview > :first-child {
      padding-top: 0;
    }

    .composition-interpretive-opening {
      grid-template-columns: minmax(0, 1fr);
    }

    .composition-interpretive-news,
    .composition-interpretive-editorial {
      grid-column: 1;
    }

    .composition-interpretive-editorial {
      padding-top: 24px;
      padding-left: 0;
      border-top: 1px solid #dfe5eb;
      border-left: 0;
    }

    .composition-interpretive-analysis-grid {
      grid-template-columns: minmax(0, 1fr);
    }

    .composition-interpretive-analysis-main,
    .composition-interpretive-analysis-center,
    .composition-interpretive-analysis-side {
      grid-column: 1;
    }

    .composition-interpretive-other-games-layout {
      grid-template-columns: minmax(0, 1fr);
    }

    .composition-interpretive-other-left,
    .composition-interpretive-other-compact-column {
      grid-column: 1;
    }

    .composition-interpretive-analysis-medium .composition-interpretive-media {
      aspect-ratio: 16 / 9;
    }
  }

  @media (max-width: 720px) {
    .composition-interpretive-preview {
      --composition-interpretive-preview-gap: 38px;
    }

    .composition-interpretive-section,
    .composition-interpretive-preview > [data-public-editorial-section-frame="zone"] {
      padding-top: 22px;
    }

    .composition-interpretive-preview > :first-child {
      padding-top: 0;
    }

    .composition-interpretive-dominant,
    .composition-interpretive-chronicles,
    .composition-interpretive-analysis-medium,
    .composition-interpretive-other-second-featured,
    .composition-interpretive-other-compact {
      grid-template-columns: minmax(0, 1fr);
    }

    .composition-interpretive-other-compact-column {
      grid-template-rows: repeat(3, auto);
    }

    .composition-interpretive-other-compact .composition-interpretive-title {
      min-height: 0;
    }

  }

  .composition-interpretive-news-full {
    grid-column: 1 / -1;
  }

`;

function InterpretiveMedia({
  slot,
  slotKey,
  showEmptySlots,
  liveCardSize,
}: {
  slot: HierarchicalCompositionSlot | null;
  slotKey: HierarchicalCompositionSlotKey;
  showEmptySlots: boolean;
  liveCardSize?: "half" | "card";
}) {
  if (!slot && !showEmptySlots) return null;

  const inlineMedia = slotKey === "dominant_main" ? hierarchicalCompositionMediaSnapshot(slot) : null;
  const media = (
    <div className="composition-interpretive-media">
      {inlineMedia ? (
        <PublicInlineMediaPlayer
          fallbackPosterUrl={slot?.image_url_snapshot}
          fallbackTitle={slot?.title_snapshot}
          media={inlineMedia}
        />
      ) : slot?.image_url_snapshot ? (
        <PublicEditorialImage
          imageSize={liveCardSize ?? (slotKey === "dominant_main" ? "headline" : "card")}
          loading={liveCardSize ? "lazy" : undefined}
          {...hierarchicalEditorialImageFramingProps(slotKey)}
          alt=""
          src={slot.image_url_snapshot}
        />
      ) : (
        <span className="composition-interpretive-media-missing">Imagem em falta · {slotKey}</span>
      )}
    </div>
  );

  return slot?.link_url_snapshot && !inlineMedia ? (
    <a className="composition-interpretive-media-link" href={slot.link_url_snapshot}
      aria-label={liveCardSize ? slot.title_snapshot ?? undefined : undefined}>{media}</a>
  ) : media;
}

function clubForHeading(text: string) {
  switch (text.trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-PT")) {
    case "sporting":
    case "sporting cp": return "sporting";
    case "benfica":
    case "sl benfica": return "benfica";
    case "porto":
    case "fc porto": return "fc_porto";
    default: return null;
  }
}

type LiveHeading = { club: ReturnType<typeof clubForHeading> };

function LiveNewsLabel({ label, club }: LiveHeading & { label: string | null }) {
  const parts = label?.split("|").map(part => part.trim()).filter(Boolean) ?? [];
  // Only remove a redundant club tag, never part of a match or a score.
  const [topic, ...context] = parts.filter(part => !club || clubForHeading(part) !== club);
  if (!topic) return null;
  return (
    <span className="composition-interpretive-label">
      {topic}
      {context.length > 0 ? <> <span>{context.join(" | ")}</span></> : null}
    </span>
  );
}

// Group short expressions visually, leaving the saved headline and its text intact.
function liveTitle(title: string, slotKey: HierarchicalCompositionSlotKey) {
  let group: RegExp;
  if (slotKey === HIERARCHICAL_PUBLIC_INTERPRETIVE_SLOT_MAP.analysis.dominant) {
    group = /(\b\d+(?:[.,]\d+)? (?:anos?|mês|meses|dias?|horas?|minutos?|jogos?|golos?|pontos?|milhão|milhões)\b)/iu;
  } else if (LIVE_OTHER_GAMES_SLOT_KEYS.includes(slotKey)) {
    group = /(\b(?:Canal|Liga|Sport TV|Fórmula) \d{1,2}\b|\p{Lu}\p{L}+-\p{Lu}\p{L}+)/u;
  } else {
    return title;
  }
  return title.split(group).map((part, i) => i % 2 ? <span key={i}>{part}</span> : part);
}

function InterpretiveNewsCopy({
  slot,
  slotKey,
  showEmptySlots,
  showSubtitle = true,
  titleColor = null,
  liveHeading,
}: {
  slot: HierarchicalCompositionSlot | null;
  slotKey: HierarchicalCompositionSlotKey;
  showEmptySlots: boolean;
  showSubtitle?: boolean;
  titleColor?: string | null;
  liveHeading?: LiveHeading;
}) {
  if (!slot) {
    return showEmptySlots ? <div className="composition-interpretive-slot-empty">Lugar ainda vazio · {slotKey}</div> : null;
  }

  const isOpeningChronicle = HIERARCHICAL_PUBLIC_INTERPRETIVE_SLOT_MAP.chronicles.some((key) => key === slotKey);
  const title = liveHeading && slot.title_snapshot
    ? liveTitle(slot.title_snapshot, slotKey)
    : slot.title_snapshot;

  return (
    <div className="composition-interpretive-copy">
      {liveHeading
        ? <LiveNewsLabel label={slot.label_snapshot} club={liveHeading.club} />
        : <span className="composition-interpretive-label">{slot.label_snapshot}</span>}
      <h3 className="composition-interpretive-title" style={titleColor ? { color: titleColor } : undefined}>
        {slot.link_url_snapshot ? <a href={slot.link_url_snapshot}>{title}</a> : title}
      </h3>
      {showSubtitle ? (
        <p className="composition-interpretive-subtitle">
          {isOpeningChronicle ? <span>{slot.subtitle_snapshot}</span> : slot.subtitle_snapshot}
        </p>
      ) : null}
    </div>
  );
}

type InterpretiveSlotsByKey = Map<HierarchicalCompositionSlotKey, HierarchicalCompositionSlot>;

const LIVE_ANALYSIS_SLOT_KEYS: HierarchicalCompositionSlotKey[] = [
  HIERARCHICAL_PUBLIC_INTERPRETIVE_SLOT_MAP.analysis.dominant,
  ...HIERARCHICAL_PUBLIC_INTERPRETIVE_SLOT_MAP.analysis.center,
  ...HIERARCHICAL_PUBLIC_INTERPRETIVE_SLOT_MAP.analysis.side,
];

const LIVE_OTHER_GAMES_SLOT_KEYS: HierarchicalCompositionSlotKey[] = [
  HIERARCHICAL_PUBLIC_INTERPRETIVE_SLOT_MAP.otherGames.primary,
  HIERARCHICAL_PUBLIC_INTERPRETIVE_SLOT_MAP.otherGames.second,
  ...HIERARCHICAL_PUBLIC_INTERPRETIVE_SLOT_MAP.otherGames.compact,
];

function hasCompleteInterpretiveSlots(
  slotsByKey: InterpretiveSlotsByKey,
  slotKeys: readonly HierarchicalCompositionSlotKey[],
) {
  return slotKeys.every((slotKey) => {
    const slot = slotsByKey.get(slotKey);
    return Boolean(
      slot?.title_snapshot?.trim()
      && slot?.subtitle_snapshot?.trim()
      && slot?.image_url_snapshot?.trim()
      && slot?.link_url_snapshot?.trim(),
    );
  });
}

function hasAnyInterpretiveSlot(
  slotsByKey: InterpretiveSlotsByKey,
  slotKeys: readonly HierarchicalCompositionSlotKey[],
) {
  return slotKeys.some((slotKey) =>
    slotsByKey.has(slotKey)
  );
}

function InterpretiveAnalysisSection({
  slotsByKey,
  showEmptySlots,
  heading = "Arbitragem e reações",
  leftLead,
  wrapSection,
}: {
  slotsByKey: InterpretiveSlotsByKey;
  showEmptySlots: boolean;
  heading?: string | null;
  leftLead?: LiveHeading;
  wrapSection?: PublicHierarchicalCompositionProps["wrapLegacySection"];
}) {
  const analysisMainKey = HIERARCHICAL_PUBLIC_INTERPRETIVE_SLOT_MAP.analysis.dominant;
  const layout = leftLead ? "composition-left-lead" : "composition-interpretive-analysis";
  const accent = leftLead?.club ? HEADLINE_TITLE_COLOR_BY_CLASSIFICATION[leftLead.club] : null;

  function story(slotKey: HierarchicalCompositionSlotKey) {
    const slot = slotsByKey.get(slotKey) ?? null;
    const main = slotKey === analysisMainKey;
    return (
      <>
        <InterpretiveMedia showEmptySlots={showEmptySlots} slot={slot} slotKey={slotKey}
          liveCardSize={leftLead ? (main ? "half" : "card") : undefined} />
        <InterpretiveNewsCopy
          showEmptySlots={showEmptySlots}
          slot={slot}
          slotKey={slotKey}
          showSubtitle={main || !leftLead}
          titleColor={main ? accent : null}
          liveHeading={leftLead}
        />
      </>
    );
  }

  const section = (
    <section
      className="composition-interpretive-section composition-interpretive-analysis"
      data-owns-section-boundary={wrapSection ? "false" : undefined}
      data-public-editorial-flow={wrapSection && heading ? "single" : undefined}
      aria-label={heading ? undefined : "Zona editorial de 6 notícias"}
      aria-labelledby={heading ? "public-interpretive-analysis-title" : undefined}
    >
      {heading ? <h2 className="composition-interpretive-section-heading" data-public-editorial-heading={wrapSection ? true : undefined} id="public-interpretive-analysis-title">{heading}</h2> : null}
      <div className={`${layout}-grid`}>
        <article className={`${layout}-main`} data-editorial-weight="main" data-slot={analysisMainKey}>
          {story(analysisMainKey)}
        </article>

        <div className={`${layout}-center`} data-editorial-weight="development">
          {HIERARCHICAL_PUBLIC_INTERPRETIVE_SLOT_MAP.analysis.center.map((slotKey) => (
            <article className={`${layout}-medium`} data-orientation="media-copy" data-slot={slotKey} key={slotKey}>
              {story(slotKey)}
            </article>
          ))}
        </div>

        <div className={`${layout}-side`} data-editorial-weight="complement">
          {HIERARCHICAL_PUBLIC_INTERPRETIVE_SLOT_MAP.analysis.side.map((slotKey) => (
            <article className={`${layout}-side-item`} data-orientation="media-above" data-slot={slotKey} key={slotKey}>
              {story(slotKey)}
            </article>
          ))}
        </div>
      </div>
    </section>
  );
  return wrapSection ? wrapSection(section, "zone_1") : section;
}

function InterpretiveOtherGamesSection({
  slotsByKey,
  showEmptySlots,
  heading = "Outros jogos da jornada",
  twoLeads = false,
  wrapSection,
}: {
  slotsByKey: InterpretiveSlotsByKey;
  showEmptySlots: boolean;
  heading?: string | null;
  twoLeads?: boolean;
  wrapSection?: PublicHierarchicalCompositionProps["wrapLegacySection"];
}) {
  const { primary, second, compact } = HIERARCHICAL_PUBLIC_INTERPRETIVE_SLOT_MAP.otherGames;
  const layout = twoLeads ? "composition-two-leads" : "composition-interpretive-other";
  const liveHeading = twoLeads ? { club: null } : undefined;

  function story(slotKey: HierarchicalCompositionSlotKey) {
    const slot = slotsByKey.get(slotKey) ?? null;
    const featured = slotKey === primary || slotKey === second;
    return (
      <>
        <InterpretiveMedia showEmptySlots={showEmptySlots} slot={slot} slotKey={slotKey}
          liveCardSize={twoLeads ? (slotKey === primary ? "half" : "card") : undefined} />
        <InterpretiveNewsCopy showEmptySlots={showEmptySlots} slot={slot} slotKey={slotKey}
          showSubtitle={featured} liveHeading={liveHeading} />
        {!twoLeads && !featured && slot?.subtitle_snapshot ? (
          <p className="composition-interpretive-subtitle">{slot.subtitle_snapshot}</p>
        ) : null}
      </>
    );
  }

  const section = (
    <section
      className="composition-interpretive-section composition-interpretive-other-games"
      data-owns-section-boundary={wrapSection ? "false" : undefined}
      data-public-editorial-flow={wrapSection && heading ? "single" : undefined}
      aria-label={heading ? undefined : "Zona editorial de 5 notícias"}
      aria-labelledby={heading ? "public-interpretive-other-games-title" : undefined}
    >
      {heading ? <h2 className="composition-interpretive-section-heading" data-public-editorial-heading={wrapSection ? true : undefined} id="public-interpretive-other-games-title">{heading}</h2> : null}
      <div className={twoLeads ? "composition-two-leads-grid" : "composition-interpretive-other-games-layout"}>
        <div className={`${layout}-left`}>
          <article className={`${layout}-featured`} data-editorial-weight="featured-primary" data-slot={primary}>
            {story(primary)}
          </article>

          <article className={`${layout}-second-featured`} data-editorial-weight="featured-secondary" data-orientation="media-copy" data-slot={second}>
            {story(second)}
          </article>
        </div>

        <div className={`${layout}-compact-column`}>
          {compact.map((slotKey) => (
            <article className={`${layout}-compact`} data-editorial-weight="compact" data-orientation="media-copy" data-slot={slotKey} key={slotKey}>
              {story(slotKey)}
            </article>
          ))}
        </div>
      </div>
    </section>
  );
  return wrapSection ? wrapSection(section, "zone_2") : section;
}

export function PublicHierarchicalLiveLayouts({
  slots,
  beyondMatchdayItems = [],
  matchdayNumber,
  ariaLabel = "Layouts editoriais da atualidade",
  allowPartialSlots = false,
  historical = false,
}: Pick<PublicHierarchicalCompositionProps, "slots" | "beyondMatchdayItems" | "matchdayNumber" | "ariaLabel" | "allowPartialSlots"> & {
  historical?: boolean;
}) {
  const slotsByKey = new Map(slots.map((slot) => [slot.slot_key, slot] as const));
  const showAnalysis = allowPartialSlots
    ? hasAnyInterpretiveSlot(slotsByKey, LIVE_ANALYSIS_SLOT_KEYS)
    : hasCompleteInterpretiveSlots(slotsByKey, LIVE_ANALYSIS_SLOT_KEYS);
  const showOtherGames = allowPartialSlots
    ? hasAnyInterpretiveSlot(slotsByKey, LIVE_OTHER_GAMES_SLOT_KEYS)
    : hasCompleteInterpretiveSlots(slotsByKey, LIVE_OTHER_GAMES_SLOT_KEYS);
  const showBeyondMatchday = beyondMatchdayItems.length === 5;

  if (!showAnalysis && !showOtherGames && !showBeyondMatchday) return null;
  const twoLeads = showOtherGames && !historical;
  const leftLead: LiveHeading | undefined = showAnalysis && !historical
    ? { club: clubForHeading(ariaLabel) }
    : undefined;

  return (
    <section
      className="public-matchday-panel public-hierarchical-composition public-hierarchical-live-layouts"
      aria-label={ariaLabel}
      data-public-hierarchical-layout="live-selected"
      data-left-lead={leftLead ? true : undefined}
      data-two-leads={twoLeads || undefined}
    >
      <style>{hierarchicalCompositionStyles}</style>
      {leftLead ? <style>{leftLeadStyles}</style> : null}
      {twoLeads ? <style>{twoLeadStyles}</style> : null}
      <div className="composition-interpretive-preview">
        {showAnalysis ? (
          <InterpretiveAnalysisSection heading={null} leftLead={leftLead}
            showEmptySlots={false} slotsByKey={slotsByKey} />
        ) : null}
        {showOtherGames ? <InterpretiveOtherGamesSection heading={null} twoLeads={twoLeads}
          showEmptySlots={false} slotsByKey={slotsByKey} /> : null}
        {showBeyondMatchday ? (
          <PublicBeyondMatchdayNews
            ariaLabel="Zona editorial de 5 notícias"
            contextLabel=""
            heading={null}
            items={beyondMatchdayItems}
            ownsSectionBoundary={false}
          />
        ) : null}
      </div>
    </section>
  );
}

export function PublicHierarchicalPosteriorMoments({
  roundupItems = [],
  roundupHeading,
  roundupHeadingColor,
  matchdayNumber,
  videoHighlight = null,
  beyondMatchdayItems = [],
  includeV13PreviewStructure = false,
  ownsSectionBoundary = true,
  wrapLegacySection,
  style,
}: PublicHierarchicalPosteriorMomentsProps) {
  if (roundupItems.length === 0 && beyondMatchdayItems.length === 0) return null;

  const beyondSection = beyondMatchdayItems.length > 0 ? (
    <PublicBeyondMatchdayNews
      contextLabel={`ATUALIDADE NO MOMENTO DA JORNADA ${String(matchdayNumber ?? "").padStart(2, "0")}`}
      items={beyondMatchdayItems}
      ownsSectionBoundary={!wrapLegacySection}
    />
  ) : null;

  return (
    <div
      className={`public-hierarchical-posterior-moments${includeV13PreviewStructure ? " public-hierarchical-v13-preview" : ""}`}
      data-hierarchical-posterior-moments="true"
      data-owns-section-boundary={ownsSectionBoundary ? "true" : "false"}
      style={style}
    >
      <style>{hierarchicalPosteriorMomentsStyles}</style>
      {includeV13PreviewStructure ? <style>{hierarchicalV13PreviewStructureStyles}</style> : null}
      {roundupItems.length > 0 ? (
        <div className="public-hierarchical-videos">
          <PublicEditorialLayout
            ariaLabel="A Jornada em Vídeo"
            ownsSectionBoundary={ownsSectionBoundary}
            scope="matchday"
            showHeadline={false}
            showLatestNews={false}
            showSideBlock={false}
            sideBlock={{ isPublished: false }}
            headline={{ fallbackTitle: "", fallbackSubtitle: "" }}
            belowHeadline={{
              highlightHeading: "",
              highlights: [],
              roundupItems,
              showRoundupVideo: roundupItems.length > 0,
              roundupHeading: roundupHeading || "A JORNADA EM VÍDEO",
              roundupHeadingColor,
              matchdayNumber,
              complementary: videoHighlight ?? { isPublished: false },
            }}
            latestNews={[]}
          />
        </div>
      ) : null}
      {beyondSection && wrapLegacySection
        ? wrapLegacySection(beyondSection, "beyond")
        : beyondSection}
    </div>
  );
}

export default function PublicHierarchicalComposition({
  blockOrder = null,
  editorial = null,
  editorialHref = null,
  afterOpeningNews = null,
  editorialAfter = null,
  slots,
  roundupItems = [],
  roundupHeading,
  roundupHeadingColor,
  matchdayNumber,
  videoHighlight = null,
  beyondMatchdayItems = [],
  headlineTitleColor = null,
  zone1Title = null,
  zone2Title = null,
  showEmptySlots = false,
  ariaLabel = "Composição hierárquica da jornada",
  wrapLegacySection,
  wrapVideoSection,
}: PublicHierarchicalCompositionProps) {
  const slotsByKey = new Map(slots.map((slot) => [slot.slot_key, slot] as const));
  const dominantSlot = slotsByKey.get(HIERARCHICAL_PUBLIC_INTERPRETIVE_SLOT_MAP.dominant) ?? null;
  const hasEditorial = isPublishableHierarchicalCompositionEditorial(editorial);
  const editorialExcerpt = editorial?.excerpt?.trim() || null;
  const opening = (
    <section className="composition-interpretive-opening" aria-label="Abertura interpretativa da Jornada">
      <div className={`composition-interpretive-news${hasEditorial ? "" : " composition-interpretive-news-full"}`}>
        <article className="composition-interpretive-dominant" data-slot={HIERARCHICAL_PUBLIC_INTERPRETIVE_SLOT_MAP.dominant}>
          <InterpretiveMedia
            showEmptySlots={showEmptySlots}
            slot={dominantSlot}
            slotKey={HIERARCHICAL_PUBLIC_INTERPRETIVE_SLOT_MAP.dominant}
          />
          <InterpretiveNewsCopy
            showEmptySlots={showEmptySlots}
            slot={dominantSlot}
            slotKey={HIERARCHICAL_PUBLIC_INTERPRETIVE_SLOT_MAP.dominant}
            titleColor={headlineTitleColor}
          />
        </article>

        <div className="composition-interpretive-chronicles" aria-label="Outras três crónicas">
          {HIERARCHICAL_PUBLIC_INTERPRETIVE_SLOT_MAP.chronicles.map((slotKey) => {
            const slot = slotsByKey.get(slotKey) ?? null;
            return (
              <article className="composition-interpretive-chronicle" data-slot={slotKey} key={slotKey}>
                <InterpretiveMedia showEmptySlots={showEmptySlots} slot={slot} slotKey={slotKey} />
                <InterpretiveNewsCopy showEmptySlots={showEmptySlots} slot={slot} slotKey={slotKey} />
              </article>
            );
          })}
        </div>
      </div>

      {hasEditorial ? (
        <aside
          className="composition-interpretive-editorial"
          data-editorial-source="hierarchical-composition"
          aria-label="Editorial da Jornada"
        >
          <span className="composition-interpretive-editorial-kicker">Editorial da Jornada</span>
          <h3>
            {editorialHref ? (
              <a
                className="composition-interpretive-editorial-title-link"
                href={editorialHref}
              >
                {editorial?.title}
              </a>
            ) : editorial?.title}
          </h3>

          {editorialExcerpt ? (
            <div className="composition-interpretive-editorial-body">
              <p className="composition-interpretive-editorial-copy">
                {editorialExcerpt}
              </p>
            </div>
          ) : null}

          <p className="composition-interpretive-editorial-signature">
            {editorial?.author}
          </p>

          {editorialHref ? (
            <a
              className="composition-interpretive-editorial-more"
              href={editorialHref}
            >
              Ler editorial completo
            </a>
          ) : null}

          {editorialAfter ? (
            <div className="composition-interpretive-editorial-ad-slot">
              {editorialAfter}
            </div>
          ) : null}
        </aside>
      ) : null}
    </section>
  );

  const openingBlock = (
    <Fragment key="opening">
      {opening}
      {afterOpeningNews}
    </Fragment>
  );

  const hasVideoBlock = roundupItems.length > 0;

  const renderVideoBlock = (key: string) => {
    if (!hasVideoBlock) return null;

    const videoBlock = (
      <PublicHierarchicalPosteriorMoments
        beyondMatchdayItems={[]}
        key={wrapVideoSection ? undefined : key}
        matchdayNumber={matchdayNumber}
        ownsSectionBoundary={!wrapVideoSection}
        roundupHeading={roundupHeading}
        roundupHeadingColor={roundupHeadingColor}
        roundupItems={roundupItems}
        videoHighlight={videoHighlight}
      />
    );

    return wrapVideoSection ? wrapVideoSection(videoBlock, key) : videoBlock;
  };

  const configuredBlocks = blockOrder?.map((blockKey) => {
    if (blockKey === "opening") return openingBlock;
    if (blockKey === "zone_1") {
      return (
        <InterpretiveAnalysisSection
          wrapSection={wrapLegacySection}
          heading={zone1Title?.trim() || "Arbitragem e Reações"}
          key={blockKey}
          showEmptySlots={showEmptySlots}
          slotsByKey={slotsByKey}
        />
      );
    }
    if (blockKey === "zone_2") {
      return (
        <InterpretiveOtherGamesSection
          wrapSection={wrapLegacySection}
          heading={zone2Title?.trim() || "Outros jogos da jornada"}
          key={blockKey}
          showEmptySlots={showEmptySlots}
          slotsByKey={slotsByKey}
        />
      );
    }
    if (blockKey === "video") {
      return renderVideoBlock(blockKey);
    }
    return (
      <PublicHierarchicalPosteriorMoments
        beyondMatchdayItems={beyondMatchdayItems}
        wrapLegacySection={wrapLegacySection}
        key={blockKey}
        matchdayNumber={matchdayNumber}
        roundupItems={[]}
        videoHighlight={null}
      />
    );
  });

  return (
    <section className="public-matchday-panel public-hierarchical-composition" aria-label={ariaLabel} data-public-hierarchical-layout="interpretive">
      <style>{hierarchicalCompositionStyles}</style>
      <div
        className="composition-interpretive-preview"
        data-video-section-framed={wrapVideoSection && hasVideoBlock ? "true" : undefined}
      >
        {configuredBlocks ?? (
          <>
            {openingBlock}
            <InterpretiveAnalysisSection wrapSection={wrapLegacySection} showEmptySlots={showEmptySlots} slotsByKey={slotsByKey} />
            <InterpretiveOtherGamesSection wrapSection={wrapLegacySection} showEmptySlots={showEmptySlots} slotsByKey={slotsByKey} />
            {wrapVideoSection && hasVideoBlock ? (
              <div
                className="public-hierarchical-posterior-moments public-hierarchical-framed-video-group"
                key="posterior"
              >
                {renderVideoBlock("video")}
                <PublicHierarchicalPosteriorMoments
                  beyondMatchdayItems={beyondMatchdayItems}
                  wrapLegacySection={wrapLegacySection}
                  matchdayNumber={matchdayNumber}
                  roundupItems={[]}
                  videoHighlight={null}
                />
              </div>
            ) : (
              <PublicHierarchicalPosteriorMoments
                beyondMatchdayItems={beyondMatchdayItems}
                wrapLegacySection={wrapLegacySection}
                matchdayNumber={matchdayNumber}
                roundupHeading={roundupHeading}
                roundupHeadingColor={roundupHeadingColor}
                roundupItems={roundupItems}
                videoHighlight={videoHighlight}
              />
            )}
          </>
        )}
      </div>
    </section>
  );
}
