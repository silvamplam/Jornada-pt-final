import { currentClubSeason } from "@/lib/public-club-scope";
import { competitionEdition, coverLeagues } from "@/lib/public-cover";
import { otherGames } from "@/lib/public-other-games.server";
import { announcementCalls, fixtureForStory, openingLeagueGames, showLeagueCall } from "@/lib/public-announcement-opening";
import PublicOtherOpening from "@/components/public/PublicOtherOpening";
import { coverCalendar } from "@/lib/public-cover-calendar.server";
import PublicLeagueArchive from "@/components/public/PublicLeagueArchive";
import { readLeagueArchive, readLeagueSource } from "@/lib/public-league-source.server";
import { leagueGroups, leagueReserve, ligaEdition, ligaLatest, remainingLeagueStories, storiesForLeague } from "@/lib/public-liga-edition";
import { headlineFormat } from "@/lib/live-headline-fusion";
import { columnGroupMember } from "@/lib/editorial-column-groups";
import { readHistoricalColumnGroups } from "@/lib/editorial-column-groups-reader";
import { editorialVisualFamilyPublicationPositionsAreValid } from "@/lib/editorial-visual-families";
import { liveSectionIndex } from "@/lib/public-live-sections";
import { composePublicEditorialColumnRuns } from "@/lib/public-editorial-column-runs";
import PublicEditorialColumnRunLayout from "@/components/public/PublicEditorialColumnRunLayout";
import PublicMatchdayHeader from "@/components/public/PublicMatchdayHeader";
import PublicHorizontalAdvertisement from "@/components/public/PublicHorizontalAdvertisement";
import { renderPublicAdvertisingBoundary } from "@/components/public/renderPublicAdvertisingBoundary";
import { buildAccumulatedClassification } from "@/lib/classification";
import PublicMatchdayClassification from "@/components/public/PublicMatchdayClassification";
import { getPublicLiveMinute } from "@/lib/live-match-clock";
import { getPublicMatchdayDiagnostic, seasonLabelToUrlSegment, type PublicMatchdayContext, type PublicReferenceCompositionItem, type PublicSeasonMatch } from "@/lib/public-matchday";
import {
  readPublicMatchdayEditorialSnapshot,
  resolvePublicMatchdayEditorialAuthority,
} from "@/lib/public-matchday-editorial";
import { getPublicCompetitionMenu } from "@/lib/public-competition-menu";
import { createPublicMatchdayStructuralReaders } from "@/lib/public-matchday-structural-context";
import { resolveMatchdayHorizontalNewsItems } from "@/lib/editorial-horizontal-news";
import {
  DEFAULT_MATCHDAY_ROUNDUP_VIDEO_HEADING,
  DEFAULT_MATCHDAY_VIDEO_HIGHLIGHT_SECTION_TITLE,
  matchdayVideoSectionTitle,
} from "@/lib/editorial-matchday-video-section-titles";
import { buildPublicMatchdayEditorialVisibility, hasPublicMatchdayRoundupContent } from "@/lib/public-matchday-editorial-visibility";
import {
  composeHistoricalPublicEditorialBody,
  composeLivePublicEditorialBody,
  composeThematicPublicEditorialBody,
} from "@/lib/public-matchday-editorial-body";
import {
  LIVE_MATCHDAY_HIERARCHICAL_LAYOUT_POSITIONS,
  hierarchicalCompositionMediaSnapshot,
  isPublishableHierarchicalBeyondMatchday,
  isPublishableHierarchicalComposition,
  type HierarchicalCompositionSlot,
} from "@/lib/editorial-hierarchical-composition";
import {
  normalizeHistoricalCompositionBlockOrder,
  normalizeHistoricalCompositionHeadlineTitleColor,
} from "@/lib/editorial-historical-composition-workspace";
import { getPublicTeamName } from "@/lib/public-team-name";
import { fetchSupabaseAdminTable } from "@/lib/supabase";
import BroadcastChannelLogo from "@/components/public/BroadcastChannelLogo";
import { PublicEditorialLayout } from "@/components/public/PublicEditorialLayout";
import PublicFourNewsLatestLayout, { type PublicFourNewsLatestItem } from "@/components/public/PublicFourNewsLatestLayout";
import PublicLatestOnlyLayout from "@/components/public/PublicThematicLatestOnlyLayout";
import PublicLatestCompanionLayout from "@/components/public/PublicLatestCompanionLayout";
import type { PublicBeyondMatchdayNewsItem } from "@/components/public/PublicBeyondMatchdayNews";
import PublicHierarchicalComposition, {
  PublicHierarchicalLiveLayouts,
  PublicHierarchicalPosteriorMoments,
} from "@/components/public/PublicHierarchicalComposition";
import PublicFlexibleZoneLayout, {
  createPublicFlexibleZone,
  type PublicFlexibleZone,
} from "@/components/public/PublicFlexibleZoneLayout";
import PublicHorizontalNewsStrip from "@/components/public/PublicHorizontalNewsStrip";
import PublicMatchMeta from "@/components/public/PublicMatchMeta";
import PublicMatchdayEditorialSectionFrame from "@/components/public/PublicMatchdayEditorialSectionFrame";
import { readPublicMatchChronicleLinks } from "@/lib/public-match-chronicles";
import PublicMatchStrip from "@/components/public/PublicMatchStrip";
import PublicMatchStripProvider from "@/components/public/PublicMatchStripProvider";
import PublicOpeningScore from "@/components/public/PublicOpeningScore";
import { projectLigaPreviews } from "@/lib/public-liga-preview-relevance";
import { orderedOpening } from "@/lib/live-opening-picks";
import { resolveSidePublication } from "@/lib/live-side-composition";
import { chronicleHeadlineColor, openingCoverageLinks, openingMatchForLabel } from "@/lib/public-opening-score";
import { readMatchSummariesForDays } from "@/lib/public-match-strip-summaries.server";
import PublicSideAdvertisement from "@/components/public/PublicSideAdvertisement";
import PublicTeamBadge, { type PublicTeamBadgeVariant } from "@/components/public/PublicTeamBadge";
import PublicThematicZoneLayout from "@/components/public/PublicThematicZoneLayout";
import { withPublicContinuity, publicMissing, PublicReadFailure, readSupplement } from "@/components/public/PublicContinuity";
import { makeEdition, saveEdition, forgetEdition } from "@/lib/public-edition.server";
import { currentPublicReader } from "@/lib/public-read-context";
import { redirect } from "next/navigation";
import type { CSSProperties } from "react";
import styles from "./page.module.css";
import editionStyles from "@/components/public/PublicMatchdayEdition.module.css";

export const dynamic = "force-dynamic";

type PublicMatchdayPageProps = {
  params: Promise<{
    competitionSlug: string;
    seasonLabel: string;
    matchdayNumber: string;
  }>;
  searchParams?: Promise<{
    debug_logos?: string;
    edicao?: string;
  }>;
};

type HistoricalDynamicZoneVisualFamily =
  | "six_news"
  | "six_news_1_2_3"
  | "five_news_balanced"
  | "five_news_secondary"
  | "five_news_column";

type HistoricalDynamicZoneRow = {
  id: string;
  composition_id: string;
  sort_order: number;
  public_title: string;
  public_title_color: string | null;
  visual_family: HistoricalDynamicZoneVisualFamily;
};

type HistoricalDynamicZoneItemRow = {
  id: string;
  composition_id: string;
  zone_id: string;
  position: number;
  bank_item_id: string | null;
  source_identity: string;
  label_snapshot: string | null;
  title_snapshot: string | null;
  subtitle_snapshot: string | null;
  image_url_snapshot: string | null;
  link_url_snapshot: string | null;
};

type HistoricalDynamicPublicZoneState = {
  sortOrder: number;
  complete: boolean;
  zone: PublicFlexibleZone;
};

async function readPublicHistoricalDynamicZones(
  compositionId: string,
): Promise<HistoricalDynamicPublicZoneState[]> {
  const [zoneRows, itemRows, columnGroups] = await Promise.all([
    fetchSupabaseAdminTable<HistoricalDynamicZoneRow>(
      `matchday_historical_composition_zones?select=id,composition_id,sort_order,public_title,public_title_color,visual_family&composition_id=eq.${encodeURIComponent(
        compositionId,
      )}&order=sort_order.asc`,
    ).catch(() => []),
    fetchSupabaseAdminTable<HistoricalDynamicZoneItemRow>(
      `matchday_historical_composition_zone_items?select=id,composition_id,zone_id,position,bank_item_id,source_identity,label_snapshot,title_snapshot,subtitle_snapshot,image_url_snapshot,link_url_snapshot&composition_id=eq.${encodeURIComponent(
        compositionId,
      )}&order=position.asc`,
    ).catch(() => []),
    readHistoricalColumnGroups(compositionId),
  ]);

  return zoneRows.map((row, zoneIndex) => {
    const sourceItems = itemRows
      .filter((item) => item.zone_id === row.id)
      .sort((left, right) => left.position - right.position);

    const zone = createPublicFlexibleZone({
      key: `historical:${row.id}`,
      visualFamily: row.visual_family,
      publicTitle: row.public_title.trim(),
      publicTitleColor: row.public_title_color,
      columnGroup: columnGroupMember(columnGroups, row.id),
      items: sourceItems.map((item) => ({
        id: item.id,
        sourceId:
          item.bank_item_id
          ?? item.source_identity,
        sortOrder: item.position,
        label:
          item.label_snapshot?.trim()
          || null,
        title:
          item.title_snapshot?.trim()
          || "",
        subtitle:
          item.subtitle_snapshot?.trim()
          || "",
        imageUrl:
          item.image_url_snapshot?.trim()
          || "",
        linkUrl:
          item.link_url_snapshot?.trim()
          || "",
        publishedAt: null,
      })),
    });

    const positions =
      sourceItems.map((item) => item.position);

    const complete =
      row.sort_order === zoneIndex + 1
      && editorialVisualFamilyPublicationPositionsAreValid(row.visual_family, positions)
      && sourceItems.every(
        (item) =>
          Boolean(item.label_snapshot?.trim())
          && Boolean(item.title_snapshot?.trim())
          && Boolean(item.subtitle_snapshot?.trim())
          && Boolean(item.image_url_snapshot?.trim())
          && Boolean(item.link_url_snapshot?.trim()),
      );

    return {
      sortOrder: row.sort_order,
      complete,
      zone,
    };
  });
}

const publicMatchdayStyles = `
  body {
    margin: 0;
    overflow-x: hidden;
    background: #ffffff;
    color: #10151b;
    font-family: Arial, Helvetica, sans-serif;
  }

  .public-matchday-shell {
    min-height: 100vh;
    padding: 0 24px 28px;
  }

  #jogos,
  #classificacao {
    scroll-margin-top: 132px;
  }

  #classificacao {
    width: min(100%, 1200px);
    max-width: 1200px;
    margin-left: auto;
    margin-right: auto;
    margin-top: 28px;
  }

  .public-matchday-hero,
  .public-matchday-panel {
    border: 1px solid #dde4ec;
    border-radius: 8px;
    background: #ffffff;
    box-shadow: 0 14px 28px rgba(12, 22, 34, 0.08);
  }

  .public-matchday-hero {
    display: none;
  }

  .public-matchday-hero p,
  .public-matchday-hero h1 {
    margin: 0;
  }

  .public-matchday-hero p {
    color: #e5252a;
    font-size: 13px;
    font-weight: 900;
    text-transform: uppercase;
  }

  .public-matchday-hero h1 {
    margin-top: 6px;
    font-size: 34px;
    line-height: 1;
  }

  .public-matchday-hero span {
    display: block;
    margin-top: 8px;
    color: #526174;
    font-size: 15px;
  }

  .public-matchday-panel {
    max-width: 1512px;
    margin-left: auto;
    margin-right: auto;
    margin-top: 12px;
    overflow: visible;
  }

  .public-matchday-scoreboard-panel + .public-matchday-panel {
    margin-top: 10px;
  }

  .public-matchday-panel[aria-label="Capa da jornada"] {
    border: 0;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
    overflow: visible;
    max-width: 1512px;
    width: 100%;
  }

  .public-matchday-editorial-region {
    width: min(100%, 1200px);
    max-width: 1200px;
    min-width: 0;
    margin-left: auto;
    margin-right: auto;
  }

  .public-matchday-hierarchical-region {
    width: 100%;
    max-width: 1200px;
    min-width: 0;
    box-sizing: border-box;
    margin-inline: auto;
  }

  .public-matchday-hierarchical-region > .public-hierarchical-composition {
    width: 100%;
    max-width: 100%;
    min-width: 0;
    box-sizing: border-box;
    border: 0;
    border-radius: 0;
    background: #ffffff;
    box-shadow: none;
  }

  .public-matchday-panel header {
    padding: 18px 20px;
    border-bottom: 1px solid #e6ebf1;
    background: #f8fafc;
  }

  .public-matchday-panel h2,
  .public-matchday-panel h3,
  .public-matchday-panel p {
    margin: 0;
  }

  .public-matchday-panel h2 {
    font-size: 24px;
    text-transform: uppercase;
  }

  .public-matchday-panel p {
    margin-top: 6px;
    color: #607086;
  }

  .public-matchday-list {
    display: grid;
    gap: 18px;
    padding: 20px;
  }

  .public-matchday-live-label {
    color: #10151b;
  }

  .public-matchday-live-minute {
    color: #16a34a;
  }

  .public-live-pulse-dots {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    margin-left: 5px;
    vertical-align: middle;
  }

  .public-live-pulse-dots span {
    width: 4px;
    height: 4px;
    border-radius: 999px;
    background: #16a34a;
    opacity: 0.35;
    animation: public-live-dot-alternate 1.15s infinite ease-in-out;
  }

  .public-live-pulse-dots span:nth-child(2) {
    animation-delay: 0.55s;
  }

  .public-live-minute-prime {
    display: inline-block;
    color: inherit;
  }

  .public-live-minute-prime-active {
    animation: public-live-prime-pulse 1s infinite ease-in-out;
  }

  @keyframes public-live-dot-alternate {
    0%,
    100% {
      opacity: 0.35;
    }

    50% {
      opacity: 1;
    }
  }

  @keyframes public-live-prime-pulse {
    0%,
    100% {
      opacity: 0.35;
    }

    50% {
      opacity: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .public-live-pulse-dots span {
      animation: none;
      opacity: 0.75;
      transform: none;
    }

    .public-live-minute-prime-active {
      animation: none;
      opacity: 1;
    }
  }

  .public-matchday-cover {
    --public-cover-rule-color: #10151b;
    --public-cover-rule-gap: 8px;
    --public-cover-rule-size: 4px;
    display: grid;
    grid-template-columns:
      minmax(220px, 240px)
      minmax(0, 1fr)
      minmax(240px, 280px);
    grid-template-areas: "feature main news";
    gap: 20px;
    width: 100%;
    max-width: 100%;
    box-sizing: border-box;
    margin: 0 auto;
    padding: 16px 0 18px;
    align-items: stretch;
    min-height: 408px;
  }

  .public-matchday-cover > *,
  .public-matchday-main-column,
  .public-matchday-main-lower > * {
    min-width: 0;
  }

  .public-matchday-editorial,
  .public-matchday-feature,
  .public-matchday-main-column,
  .public-matchday-roundup,
  .public-matchday-cover-side,
  .public-matchday-news {
    display: grid;
    gap: 10px;
    align-content: start;
    min-width: 0;
    box-sizing: border-box;
    padding: 16px;
    border: 1px solid #dbe4ee;
    background: #ffffff;
    box-shadow: 0 8px 20px rgba(15, 23, 42, 0.045);
  }

  .public-matchday-main-column {
    grid-area: main;
    gap: 8px;
    padding: 0;
    border: 0;
    grid-template-rows: auto 1fr;
  }

  .public-matchday-editorial {
    align-content: start;
    min-height: 0;
    padding: 0;
    border: 0;
  }

  .public-matchday-feature {
    grid-area: feature;
    padding: 0 14px 14px;
  }

  .public-side-editorial-block {
    color: #263241;
  }

  .public-side-editorial-inner {
    display: grid;
    gap: 12px;
    align-content: start;
    min-width: 0;
  }

  .public-side-editorial-image {
    width: 100%;
    aspect-ratio: 16 / 9;
    overflow: hidden;
    border-radius: 6px;
    background: #eef2f6;
  }

  .public-side-editorial-image img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .public-side-editorial-copy {
    display: grid;
    gap: 8px;
    min-width: 0;
  }

  .public-side-editorial-label {
    color: #c40012;
    font-size: 10.5px;
    font-weight: 900;
    line-height: 1;
    letter-spacing: 0.03em;
    text-transform: uppercase;
  }

  .public-side-editorial-copy strong {
    display: block;
    color: #10151b;
    font-family: Georgia, "Times New Roman", serif;
    font-size: 16.5px;
    font-weight: 700;
    line-height: 1.18;
  }

  .public-side-editorial-copy small {
    color: #607086;
    font-size: 11px;
    font-weight: 800;
    line-height: 1.2;
  }

  .public-side-editorial-copy p {
    margin: 0;
    color: #526174;
    font-size: 13px;
    line-height: 1.48;
  }

  .public-side-editorial-card-link {
    display: grid;
    gap: 12px;
    align-content: start;
    min-width: 0;
    color: inherit;
    text-decoration: none;
    border-radius: 6px;
  }

  .public-side-editorial-card-link:hover .public-side-editorial-copy strong {
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 3px;
  }

  .public-side-editorial-card-link:focus-visible {
    outline: 2px solid #003f8f;
    outline-offset: 4px;
  }

  .public-side-editorial-placeholder {
    padding: 10px 0;
    color: #7a8796;
    font-size: 11px;
    font-weight: 800;
    line-height: 1.35;
  }

  .public-matchday-cover-side {
    min-height: 100%;
  }

  .public-matchday-news {
    grid-area: news;
    min-height: 100%;
    padding-top: 0;
  }

  .public-matchday-editorial h2,
  .public-cover-support h4,
  .public-matchday-roundup h3,
  .public-matchday-cover-side h3,
  .public-matchday-news h3 {
    margin: 0;
  }

  .public-matchday-editorial h2 {
    color: #c40012;
    font-family: Georgia, "Times New Roman", serif;
    max-width: 100%;
    font-size: 30px;
    line-height: 1.02;
    letter-spacing: 0;
  }

  .public-cover-headline {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1.45fr) minmax(260px, 0.95fr);
    gap: 16px;
    align-items: start;
    min-height: 0;
    overflow: visible;
    padding: 0 0 6px;
    border-bottom: 1px solid #dfe5ec;
    background: #ffffff;
    color: #10151b;
  }

  .public-cover-headline::before {
    content: none;
  }

  .public-cover-headline > div {
    position: relative;
    z-index: 1;
  }

  .public-cover-headline-title-link {
    color: inherit;
    text-decoration: none;
  }

  .public-cover-headline-title-link:hover {
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 3px;
  }

  .public-editorial-main-image {
    width: 100%;
    aspect-ratio: 16 / 9;
    max-height: 285px;
    overflow: hidden;
    border-radius: 6px;
    background: #eef2f6;
  }

  .public-editorial-main-image iframe,
  .public-editorial-main-image video,
  .public-editorial-main-image img {
    display: block;
    width: 100%;
    height: 100%;
    border: 0;
    object-fit: cover;
  }

  .public-editorial-main-image video {
    background: #0f141b;
    object-fit: contain;
  }

  .public-cover-headline p {
    max-width: 100%;
    color: #526174;
    font-size: 14px;
    line-height: 1.35;
  }

  .public-matchday-main-lower {
    display: grid;
    grid-template-columns: minmax(0, 1.65fr) minmax(280px, 0.95fr);
    gap: 24px;
    align-items: stretch;
    min-width: 0;
  }

  .public-matchday-main-lower:has(.public-roundup-video-panel) {
    --public-roundup-top-align: 0px;
    --public-roundup-scroll-control-height: 14px;
    --public-roundup-visible-list-height: 285px;
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
  }

  .public-roundup-video-layout {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: minmax(0, 340px) minmax(0, 372px);
    justify-content: end;
    gap: 14px;
    align-items: stretch;
    width: 100%;
    min-width: 0;
  }

  .public-roundup-video-layout > .public-matchday-roundup {
    justify-self: end;
    width: min(100%, 340px);
    margin-right: 0;
    margin-left: auto;
  }

  .public-matchday-main-lower:has(.public-roundup-video-panel) .public-matchday-roundup,
  .public-matchday-main-lower:has(.public-roundup-video-panel) .public-roundup-video-panel {
    border: 0;
    background: transparent;
    height: 100%;
  }

  .public-matchday-main-lower:has(.public-roundup-video-panel) .public-matchday-roundup {
    --public-roundup-visible-list-height: 285px;
    grid-column: 1;
    grid-row: 1;
    grid-template-rows: auto 1fr;
    align-content: stretch;
    justify-self: end;
    width: min(100%, 340px);
    margin-right: 0;
    margin-left: auto;
    padding: var(--public-roundup-top-align) 6px 0 0;
  }

  .public-matchday-main-lower:has(.public-roundup-video-panel) .public-roundup-video-panel {
    grid-column: 2;
    grid-row: 1;
  }

  .public-matchday-main-lower:has(.public-roundup-video-panel) .public-roundup-scroll-window {
    max-height: var(--public-roundup-visible-list-height);
  }

  .public-matchday-main-lower:has(.public-roundup-video-panel) .public-roundup-scroll-frame {
    border-color: #edf2f7;
  }

  .public-editorial-flex-block {
    position: relative;
  }

  .public-cover-support h4,
  .public-editorial-block-head,
  .public-matchday-news h3 {
    padding-top: var(--public-cover-rule-gap);
    border-top: var(--public-cover-rule-size) solid var(--public-cover-rule-color);
  }

  .public-editorial-block-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .public-matchday-roundup .public-editorial-block-head {
    justify-content: flex-end;
  }

  .public-below-headline-highlights .public-editorial-block-head {
    justify-content: flex-start;
    padding: 0 0 8px;
    border-top: 0;
  }

  .public-below-headline-heading-copy {
    display: grid;
    gap: 4px;
  }

  .public-below-headline-subtitle {
    margin: 0;
    color: #5d6b7a;
    font-size: 13px;
    font-weight: 600;
    line-height: 1.35;
  }

  .public-matchday-main-lower:has(.public-roundup-video-panel) .public-matchday-roundup .public-editorial-block-head {
    padding-top: 0;
    padding-right: 6px;
    padding-bottom: 1px;
    padding-left: 6px;
    border-top: 0;
    justify-content: flex-start;
  }

  .public-matchday-main-lower:has(.public-roundup-video-panel) .public-editorial-block-head .public-roundup-matchday-label {
    color: #263241;
    font-size: 10.5px;
  }

  .public-editorial-block-head h3,
  .public-matchday-roundup h3 {
    font-size: 14px;
    font-weight: 900;
    text-transform: uppercase;
  }

  .public-editorial-block-head a,
  .public-editorial-block-head .public-roundup-matchday-label,
  .public-editorial-more-link {
    color: #003f8f;
    font-size: 11px;
    font-weight: 900;
    text-decoration: none;
    text-transform: uppercase;
  }

  .public-matchday-feature {
    color: #263241;
  }

  .public-matchday-feature p {
    font-size: 13px;
  }

  .public-cover-support {
    display: grid;
    gap: 12px;
    align-content: start;
    height: auto;
    padding: 0;
    border: 0;
    background: #ffffff;
  }

  .public-cover-support h4 {
    margin: 0;
    padding-top: 0;
    border-top: 0;
    font-size: 13px;
    font-weight: 900;
    line-height: 1.05;
    letter-spacing: 0.03em;
    text-transform: uppercase;
  }

  .public-cover-support p {
    margin: 0;
    color: #607086;
    font-size: 13px;
    line-height: 1.35;
  }

  .public-cover-story-strip {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
    padding-top: 4px;
  }

  .public-matchday-roundup .public-cover-story-strip {
    grid-template-columns: 1fr;
    gap: 0;
    padding-top: 0;
  }

  .public-matchday-roundup {
    --public-roundup-scroll-control-height: 14px;
    --public-roundup-visible-list-height: 224px;
  }

  .public-roundup-scroll-frame {
    position: relative;
    height: 100%;
    min-height: 0;
    overflow: visible;
    border-top: 1px solid #eef2f6;
    border-bottom: 1px solid #eef2f6;
  }

  .public-roundup-has-scroll .public-roundup-scroll-frame {
    display: block;
    height: var(--public-roundup-visible-list-height);
    max-height: var(--public-roundup-visible-list-height);
  }

  .public-roundup-has-scroll .public-roundup-scroll-frame::before,
  .public-roundup-has-scroll .public-roundup-scroll-frame::after {
    content: none;
    position: absolute;
    right: 0;
    left: 0;
    z-index: 1;
    height: 30px;
    pointer-events: none;
  }

  .public-roundup-has-scroll .public-roundup-scroll-frame::before {
    top: 0;
    background: linear-gradient(#ffffff, rgba(255, 255, 255, 0));
  }

  .public-roundup-has-scroll .public-roundup-scroll-frame::after {
    bottom: 0;
    background: linear-gradient(rgba(255, 255, 255, 0), #ffffff);
  }

  .public-matchday-roundup .public-roundup-scroll-window {
    height: 100%;
    max-height: var(--public-roundup-visible-list-height);
    overflow-y: auto;
    scroll-behavior: smooth;
    scrollbar-color: rgba(96, 112, 134, 0.32) transparent;
    scrollbar-width: thin;
  }

  .public-roundup-has-scroll .public-roundup-scroll-window {
    height: var(--public-roundup-visible-list-height);
    max-height: var(--public-roundup-visible-list-height);
    padding-right: 4px;
    box-sizing: border-box;
    scrollbar-gutter: stable;
  }

  .public-matchday-roundup .public-roundup-scroll-window::-webkit-scrollbar {
    width: 4px;
  }

  .public-matchday-roundup .public-roundup-scroll-window::-webkit-scrollbar-track {
    background: transparent;
  }

  .public-matchday-roundup .public-roundup-scroll-window::-webkit-scrollbar-thumb {
    border-radius: 999px;
    background: rgba(96, 112, 134, 0.28);
  }

  .public-roundup-scroll-button {
    position: absolute;
    right: 4px;
    left: 0;
    z-index: 2;
    display: grid;
    place-items: center;
    width: auto;
    height: var(--public-roundup-scroll-control-height);
    border: 0;
    border-radius: 0;
    background: linear-gradient(90deg, rgba(255, 255, 255, 0), #f5f7fa 18%, #f5f7fa 82%, rgba(255, 255, 255, 0));
    color: #526174;
    font-size: 10px;
    font-weight: 900;
    line-height: 1;
    cursor: pointer;
    box-shadow: none;
  }

  .public-roundup-scroll-button-top {
    top: 0;
    border-bottom: 1px solid #edf2f7;
  }

  .public-roundup-scroll-button-bottom {
    bottom: 0;
    border-top: 1px solid #edf2f7;
  }

  .public-cover-story {
    display: grid;
    gap: 6px;
    align-content: start;
  }

  .public-matchday-roundup .public-cover-story {
    grid-template-columns: 44px minmax(0, 1fr) auto auto;
    gap: 2px 9px;
    align-items: center;
    box-sizing: border-box;
    min-height: 56px;
    padding: 5px 0;
    border-bottom: 1px solid #e6ebf1;
  }

  .public-matchday-main-lower:has(.public-roundup-video-panel) .public-matchday-roundup .public-cover-story {
    min-height: calc(var(--public-roundup-visible-list-height) / 5);
    gap: 3px 14px;
    padding: 7px 6px;
    border-bottom-color: #edf2f7;
  }

  .public-roundup-has-scroll .public-cover-story {
    min-height: calc(var(--public-roundup-visible-list-height) / 5);
  }

  .public-matchday-roundup .public-highlight-image {
    position: relative;
    grid-column: 1 / 2;
    grid-row: 1 / 4;
    width: 44px;
    height: 44px;
    aspect-ratio: 1 / 1;
    overflow: hidden;
    background: #eef2f6;
  }

  .public-matchday-main-lower:has(.public-roundup-video-panel) .public-matchday-roundup .public-highlight-image {
    width: 48px;
    height: 48px;
    border-radius: 4px;
  }

  .public-matchday-roundup .public-highlight-image img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .public-below-headline-highlights .public-cover-story-strip {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 14px;
    padding-top: 0;
  }

  .public-below-headline-highlights .public-cover-story {
    display: grid;
    grid-template-columns: 1fr;
    gap: 7px;
    align-items: start;
    padding: 0;
    border-bottom: 0;
  }

  .public-below-headline-highlights .public-highlight-image {
    grid-column: auto;
    grid-row: auto;
    width: 100%;
    height: auto;
    aspect-ratio: 16 / 9;
    border-radius: 4px;
  }

  .public-media-play {
    position: absolute;
    inset: 50% auto auto 50%;
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.9);
    color: #10151b;
    font-size: 11px;
    font-weight: 900;
    transform: translate(-50%, -50%);
  }

  .public-media-play-icon-only::before {
    content: "";
    width: 0;
    height: 0;
    margin-left: 2px;
    border-top: 5px solid transparent;
    border-bottom: 5px solid transparent;
    border-left: 7px solid currentColor;
  }

  .public-matchday-roundup .public-highlight-image .public-media-play {
    width: 18px;
    height: 18px;
    background: rgba(255, 255, 255, 0.76);
    color: rgba(16, 21, 27, 0.62);
    font-size: 8px;
    font-weight: 800;
    text-transform: uppercase;
    box-shadow: 0 1px 2px rgba(16, 21, 27, 0.08);
  }

  .public-matchday-roundup .public-highlight-image .public-media-play-icon-only::before {
    margin-left: 1px;
    border-top-width: 4px;
    border-bottom-width: 4px;
    border-left-width: 6px;
  }

  .public-matchday-roundup .public-cover-story span,
  .public-matchday-roundup .public-cover-story strong,
  .public-matchday-roundup .public-cover-story small {
    min-width: 0;
  }

  .public-matchday-roundup .public-cover-story span {
    grid-column: 2 / 5;
    grid-row: 1 / 2;
  }

  .public-matchday-roundup .public-cover-story .public-roundup-meta {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 5px;
    grid-column: 2 / 5;
    grid-row: 1 / 2;
    min-width: 0;
    line-height: 1;
  }

  .public-matchday-roundup .public-cover-story .public-roundup-meta span {
    grid-column: auto;
    grid-row: auto;
    min-width: 0;
  }

  .public-matchday-roundup .public-cover-story strong {
    grid-column: 2 / 3;
    grid-row: 2 / 3;
    font-size: 13px;
    line-height: 1.1;
  }

  .public-matchday-roundup .public-cover-story small {
    grid-column: 2 / 5;
    grid-row: 3 / 4;
    color: #607086;
    font-size: 11px;
    font-weight: 800;
    line-height: 1.15;
  }

  .public-roundup-duration,
  .public-roundup-arrow {
    color: #263241;
    font-size: 11px;
    font-weight: 900;
    white-space: nowrap;
  }

  .public-roundup-duration {
    grid-column: auto;
    grid-row: auto;
    justify-self: end;
  }

  .public-roundup-arrow {
    grid-column: 4 / 5;
    grid-row: 2 / 3;
    text-decoration: none;
  }

  .public-roundup-switch-item {
    width: 100%;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .public-roundup-switch-item[aria-pressed="true"] {
    border-radius: 4px;
    background: #f8fafc;
    outline: 1px solid #dde5ed;
    outline-offset: -1px;
    box-shadow: inset 2px 0 0 rgba(96, 112, 134, 0.36), 0 1px 4px rgba(16, 21, 27, 0.03);
  }

  .public-matchday-main-lower:has(.public-roundup-video-panel) .public-matchday-roundup .public-cover-story strong {
    grid-column: 2 / 4;
    font-size: 13.5px;
    line-height: 1.14;
  }

  .public-matchday-main-lower:has(.public-roundup-video-panel) .public-matchday-roundup .public-cover-story small {
    color: #6b7786;
    line-height: 1.2;
  }

  .public-below-headline-highlights .public-cover-story span,
  .public-below-headline-highlights .public-cover-story strong,
  .public-below-headline-highlights .public-cover-story small {
    grid-column: auto;
    grid-row: auto;
  }

  .public-below-headline-highlights .public-cover-story strong {
    font-family: Georgia, "Times New Roman", serif;
    font-size: 16px;
    line-height: 1.15;
  }

  .public-below-headline-highlights .public-cover-story small {
    margin: 0;
    color: #607086;
    font-size: 13px;
    font-weight: 400;
    line-height: 1.35;
  }

  .public-highlight-image-link,
  .public-cover-story-title-link {
    color: inherit;
    text-decoration: none;
  }

  .public-highlight-image-link {
    display: block;
  }

  .public-cover-story-title-link:hover {
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 3px;
  }

  .public-matchday-main-lower:has(.public-below-headline-highlights) .public-below-headline-side {
    padding-top: 22px;
  }

  .public-editorial-more-link {
    display: inline-flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-top: 10px;
  }

  .public-complement-media {
    position: relative;
    aspect-ratio: 16 / 9;
    overflow: hidden;
    border-radius: 6px;
    background: #eef2f6;
  }

  .public-complement-media img,
  .public-complement-media iframe,
  .public-complement-media video {
    display: block;
    width: 100%;
    height: 100%;
    border: 0;
  }

  .public-complement-media img,
  .public-complement-media video {
    object-fit: cover;
  }

  .public-complement-media video {
    background: #0f141b;
    object-fit: contain;
  }

  .public-roundup-video-panel {
    align-self: stretch;
    display: flex;
    justify-content: flex-end;
    align-items: flex-start;
    padding: 0;
  }

  .public-roundup-video-block {
    display: flex;
    flex-direction: column;
    width: 100%;
    max-width: 372px;
    margin-left: auto;
    overflow: hidden;
  }

  .public-roundup-video-panel .public-complement-media {
    width: 100%;
    max-height: 210px;
    aspect-ratio: 16 / 9;
    overflow: hidden;
  }

  .public-roundup-video-panel .public-roundup-active-body {
    gap: 4px;
    width: 100%;
    box-sizing: border-box;
    padding: 7px 0 0;
  }

  .public-roundup-active-meta {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 8px;
    padding-bottom: 5px;
    border-bottom: 1px solid #eef2f6;
    color: #263241;
    font-size: 11px;
    font-weight: 900;
    line-height: 1;
    text-transform: uppercase;
  }

  .public-roundup-active-meta span:last-child {
    color: #607086;
    white-space: nowrap;
  }

  .public-complement-body {
    display: grid;
    gap: 6px;
  }

  .public-complement-label {
    color: #c40012;
    font-size: 11px;
    font-weight: 900;
    text-transform: uppercase;
  }

  .public-complement-body strong {
    font-family: Georgia, "Times New Roman", serif;
    font-size: 17px;
    line-height: 1.18;
  }

  .public-roundup-video-panel .public-complement-body strong {
    margin-top: 2px;
    font-size: 16.5px;
  }

  .public-roundup-video-panel .public-complement-body p {
    max-width: 96%;
    color: #526174;
    line-height: 1.28;
  }

  .public-complement-title-link {
    color: inherit;
    text-decoration: none;
  }

  .public-complement-title-link:hover {
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 3px;
  }

  .public-complement-body p {
    margin: 0;
    color: #607086;
    font-size: 13px;
    line-height: 1.35;
  }

  .public-highlight-image {
    width: 100%;
    aspect-ratio: 16 / 9;
    overflow: hidden;
    border-radius: 4px;
    background: #eef2f6;
  }

  .public-highlight-image img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  /* The match overlay has its own clock, team and goal styles. */
  .public-cover-story span:not(:where([data-match-score] *)) {
    color: #c40012;
    font-size: 11px;
    font-weight: 900;
    text-transform: uppercase;
  }

  .public-cover-story strong {
    font-family: Georgia, "Times New Roman", serif;
    font-size: 16px;
    line-height: 1.15;
  }

  .public-matchday-editorial p,
  .public-matchday-feature p,
  .public-matchday-cover-side p {
    margin: 0;
    color: #607086;
  }

  .public-matchday-cover-side h3 {
    padding-top: 8px;
    border-top: 4px solid #10151b;
    font-size: 14px;
    font-weight: 900;
    text-transform: uppercase;
  }

  .public-matchday-news h3 {
    padding-top: 0;
    border-top: 0;
    font-size: 14px;
    font-weight: 800;
    line-height: 1.1;
    text-transform: none;
  }

  .public-matchday-news {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    gap: 10px;
    min-height: 100%;
    padding-right: 0;
    border-right: 0;
  }

  .public-news-list {
    display: grid;
    gap: 0;
    align-content: start;
    min-height: 0;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
    scrollbar-width: none;
  }

  .public-news-list::-webkit-scrollbar {
    width: 0;
    height: 0;
  }

  .public-news-list::-webkit-scrollbar-track {
    background: transparent;
  }

  .public-news-list::-webkit-scrollbar-thumb {
    border-radius: 999px;
    background: rgba(96, 112, 134, 0.28);
  }

  .public-news-item {
    display: grid;
    gap: 7px;
    padding: 0 0 14px;
    border-bottom: 1px solid #e6ebf1;
  }

  .public-news-item + .public-news-item {
    padding-top: 14px;
  }

  .public-news-thumb {
    width: 100%;
    aspect-ratio: 16 / 9;
    overflow: hidden;
    border-radius: 4px;
    background: #eef2f6;
  }

  .public-news-thumb img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .public-news-copy {
    display: grid;
    gap: 5px;
    min-width: 0;
  }

  .public-news-list time {
    display: block;
    max-width: 100%;
    overflow: hidden;
    color: #c40012;
    font-size: 12px;
    font-weight: 900;
    line-height: 1.2;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .public-news-title {
    display: block;
    color: inherit;
    font-family: Georgia, "Times New Roman", serif;
    font-size: 16px;
    line-height: 1.15;
    text-decoration: none;
  }

  .public-news-title:hover {
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 3px;
  }

  .public-news-subtitle {
    margin: 0;
    color: #607086;
    font-size: 12px;
    line-height: 1.35;
  }

  .public-important-news {
    display: grid;
    gap: 16px;
    padding: 18px;
  }

  .public-important-news-head h2 {
    margin: 0;
    font-size: 18px;
    font-weight: 900;
    line-height: 1;
    text-transform: uppercase;
  }

  .public-important-news-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
    gap: 14px;
  }

  .public-important-news-card {
    display: grid;
    align-content: start;
    gap: 8px;
    min-width: 0;
  }

  .public-important-news-image,
  .public-important-news-image-link {
    display: block;
    width: 100%;
    aspect-ratio: 16 / 9;
    overflow: hidden;
    border-radius: 4px;
    background: #eef2f6;
  }

  .public-important-news-image img,
  .public-important-news-image-link img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center;
  }

  .public-important-news-label {
    color: #c40012;
    font-size: 11px;
    font-weight: 900;
    line-height: 1;
    text-transform: uppercase;
  }

  .public-important-news-title {
    display: block;
    color: inherit;
    font-family: Georgia, "Times New Roman", serif;
    font-size: 17px;
    font-weight: 700;
    line-height: 1.15;
    text-decoration: none;
  }

  .public-important-news-title:hover {
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 3px;
  }

  .public-important-news-card p {
    margin: 0;
    color: #607086;
    font-size: 13px;
    line-height: 1.35;
  }

  .public-matchday-summary {
    display: grid;
    gap: 0;
  }

  .public-matchday-summary span {
    padding: 8px 0;
    border-bottom: 1px solid #e6ebf1;
    border-radius: 0;
    background: transparent;
    color: #34404d;
    font-size: 13px;
    font-weight: 900;
    line-height: 1.32;
  }

  .public-matchday-feature-game {
    display: grid;
    grid-template-columns: 1fr;
    gap: 9px;
    align-items: center;
    min-height: 210px;
    padding: 14px;
    border: 1px solid #dde4ec;
    border-radius: 0;
    background: #f8fafc;
  }

  .public-matchday-feature-team {
    display: grid;
    justify-items: center;
    gap: 8px;
    text-align: center;
    font-weight: 900;
  }

  .public-matchday-feature-score {
    min-width: 74px;
    text-align: center;
  }

  .public-matchday-feature-score strong {
    display: block;
    font-size: 24px;
  }

  .public-matchday-future {
    padding: 20px;
    color: #607086;
  }

  .public-matchday-group {
    display: grid;
    gap: 10px;
  }

  .public-matchday-group h3 {
    color: #263241;
    font-size: 14px;
    font-weight: 900;
    text-transform: uppercase;
  }

  .public-matchday-card {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    gap: 10px;
    align-items: center;
    width: min(760px, 100%);
    margin: 0 auto;
    padding: 10px 12px;
    border: 1px solid #e3e9f0;
    border-radius: 8px;
    background: #ffffff;
  }

  .public-matchday-card-finished {
    border-color: #e3e9f0;
    background: #ffffff;
  }

  .public-matchday-card-live {
    border-color: #e3e9f0;
    background: #ffffff;
  }

  .public-matchday-card-halftime {
    border-color: #e3e9f0;
    background: #ffffff;
  }

  .public-matchday-card-scheduled {
    border-color: #e3e9f0;
    background: #ffffff;
  }

  .public-matchday-card-unknown {
    border-color: #d8dee6;
    background: #ffffff;
  }

  .public-matchday-team:first-child {
    text-align: right;
  }

  .public-matchday-team:last-of-type {
    text-align: left;
  }

  .public-matchday-team {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .public-matchday-team:first-child {
    justify-content: flex-end;
  }

  .public-matchday-team:last-of-type {
    justify-content: flex-start;
  }

  .public-matchday-team-copy {
    min-width: 0;
  }

  .public-matchday-team strong,
  .public-matchday-score strong {
    display: block;
    font-size: 14px;
  }

  .public-matchday-team small,
  .public-matchday-score small {
    display: block;
    margin-top: 3px;
    color: #66717f;
    font-size: 10px;
    font-weight: 800;
    text-transform: uppercase;
  }

  .public-matchday-team-winner strong {
    color: #137a3a;
  }

  .public-matchday-score {
    min-width: 72px;
    text-align: center;
  }

  .public-matchday-score strong {
    font-size: 18px;
    letter-spacing: 0;
  }

  .public-matchday-status {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 2px 6px;
    border-radius: 999px;
    background: #eef2f6;
    font-size: 9.5px;
  }

  .public-matchday-status-finished {
    background: #e9edf2;
    color: #4e5b69;
  }

  .public-matchday-status-live {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    background: transparent;
    color: #10151b;
    white-space: nowrap;
  }

  .public-matchday-status-halftime {
    background: #edf7f1;
    color: #286943;
  }

  .public-matchday-status-scheduled {
    background: #f4f1e8;
    color: #6b5a22;
  }

  .public-matchday-status-unknown {
    background: #eef2f6;
    color: #506075;
  }

  .public-matchday-meta {
    grid-column: 1 / -1;
    justify-content: center;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    color: #607086;
    font-size: 11px;
  }

  .public-logo-diagnostic {
    margin-top: 18px;
    padding: 16px;
    border: 1px solid #d8dee6;
    border-radius: 8px;
    background: #f8fafc;
    color: #26313d;
  }

  .public-logo-diagnostic h2,
  .public-logo-diagnostic p {
    margin: 0;
  }

  .public-logo-diagnostic p {
    margin-top: 6px;
    color: #667282;
    font-size: 13px;
  }

  .public-logo-diagnostic table {
    width: 100%;
    margin-top: 12px;
    border-collapse: collapse;
    font-size: 12px;
  }

  .public-logo-diagnostic th,
  .public-logo-diagnostic td {
    padding: 8px;
    border-top: 1px solid #e1e6ed;
    text-align: left;
    vertical-align: top;
  }

  .public-logo-diagnostic code {
    word-break: break-all;
  }

  @media (max-width: 760px) {
    .public-matchday-shell {
      padding: 0 16px 16px;
    }

    #jogos,
    #classificacao {
      scroll-margin-top: 156px;
    }

    .public-matchday-hero h1 {
      font-size: 32px;
    }

    .public-matchday-card {
      grid-template-columns: 1fr;
      text-align: left;
    }

    .public-matchday-cover {
      grid-template-columns: 1fr;
      grid-template-areas:
        "feature"
        "main"
        "news";
    }

    .public-cover-headline,
    .public-matchday-main-lower {
      grid-template-columns: 1fr;
    }

    .public-matchday-main-lower:has(.public-roundup-video-panel) {
      grid-template-columns: 1fr;
    }

    .public-roundup-video-layout {
      grid-template-columns: 1fr;
    }

    .public-matchday-main-lower:has(.public-roundup-video-panel) .public-matchday-roundup,
    .public-matchday-main-lower:has(.public-roundup-video-panel) .public-roundup-video-panel {
      grid-column: auto;
      grid-row: auto;
    }

    .public-matchday-main-lower:has(.public-roundup-video-panel) .public-matchday-roundup {
      justify-self: stretch;
      width: 100%;
      margin-left: 0;
    }

    .public-cover-story-strip {
      grid-template-columns: 1fr;
    }

    .public-matchday-editorial,
    .public-matchday-feature,
    .public-matchday-cover-side,
    .public-matchday-news {
      padding-right: 0;
      border-right: 0;
    }

    .public-matchday-team:first-child,
    .public-matchday-team:last-of-type,
    .public-matchday-score {
      text-align: left;
    }
  }

  @media (max-width: 1200px) {

    .public-matchday-cover {
      grid-template-columns:
        minmax(180px, 220px)
        minmax(0, 1fr)
        minmax(210px, 240px);
      gap: 14px;
    }

    .public-matchday-feature,
    .public-matchday-roundup,
    .public-matchday-cover-side,
    .public-matchday-news {
      padding: 14px;
    }

    .public-cover-headline {
      grid-template-columns: minmax(0, 1.25fr) minmax(220px, 0.85fr);
      gap: 12px;
    }

    .public-matchday-main-lower {
      grid-template-columns: minmax(0, 1.35fr) minmax(220px, 0.85fr);
      gap: 16px;
    }

    .public-roundup-video-layout {
      grid-template-columns: minmax(0, 300px) minmax(0, 330px);
      gap: 12px;
    }
  }

  @media (max-width: 1080px) {
    .public-matchday-cover {
      grid-template-columns: minmax(180px, 220px) minmax(0, 1fr);
      grid-template-areas:
        "feature main"
        "news news";
      min-height: 0;
    }

    .public-matchday-news {
      min-height: 0;
    }

    .public-news-list {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
      overflow-y: visible;
    }

    .public-matchday-main-lower,
    .public-matchday-main-lower:has(.public-roundup-video-panel) {
      grid-template-columns: minmax(0, 1fr);
    }

    .public-roundup-video-layout {
      grid-template-columns: minmax(0, 1fr);
      justify-content: stretch;
    }

    .public-roundup-video-layout > .public-matchday-roundup,
    .public-matchday-main-lower:has(.public-roundup-video-panel) .public-matchday-roundup {
      justify-self: stretch;
      width: 100%;
      margin-left: 0;
    }

    .public-matchday-main-lower:has(.public-roundup-video-panel) .public-matchday-roundup,
    .public-matchday-main-lower:has(.public-roundup-video-panel) .public-roundup-video-panel {
      grid-column: auto;
      grid-row: auto;
    }
  }

  @media (max-width: 980px) {

    .public-matchday-cover {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas:
        "feature"
        "main"
        "news";
      gap: 14px;
    }

    .public-cover-headline,
    .public-matchday-main-lower,
    .public-matchday-main-lower:has(.public-roundup-video-panel),
    .public-roundup-video-layout {
      grid-template-columns: minmax(0, 1fr);
    }

    .public-matchday-main-lower:has(.public-roundup-video-panel) .public-matchday-roundup {
      padding: 0;
    }
  }
  .public-matchday-cover[data-editorial-layout="feature-main"],
  .public-matchday-cover[data-editorial-layout="feature-news"],
  .public-matchday-cover[data-editorial-layout="main-news"],
  .public-matchday-cover[data-editorial-layout="feature"],
  .public-matchday-cover[data-editorial-layout="main"],
  .public-matchday-cover[data-editorial-layout="news"] {
    min-height: 0;
  }

  .public-matchday-cover[data-editorial-layout="feature-main"] {
    grid-template-columns: minmax(220px, 240px) minmax(0, 1fr);
    grid-template-areas: "feature main";
  }

  .public-matchday-cover[data-editorial-layout="feature-news"] {
    grid-template-columns: minmax(220px, 240px) minmax(0, 1fr);
    grid-template-areas: "feature news";
  }

  .public-matchday-cover[data-editorial-layout="main-news"] {
    grid-template-columns: minmax(0, 1fr) minmax(240px, 280px);
    grid-template-areas: "main news";
  }

  .public-matchday-cover[data-editorial-layout="feature"] {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: "feature";
  }

  .public-matchday-cover[data-editorial-layout="main"] {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: "main";
  }

  .public-matchday-cover[data-editorial-layout="news"] {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: "news";
  }

  .public-matchday-main-lower.public-matchday-main-lower-single {
    grid-template-columns: minmax(0, 1fr);
  }

  .public-matchday-main-lower.public-matchday-main-lower-single > * {
    grid-column: 1 / -1;
  }

  .public-cover-headline[data-headline-layout="copy-only"],
  .public-cover-headline[data-headline-layout="media-only"] {
    grid-template-columns: minmax(0, 1fr);
  }

  @media (max-width: 980px) {
    .public-matchday-cover[data-editorial-layout="feature-main"],
    .public-matchday-cover[data-editorial-layout="feature-news"],
    .public-matchday-cover[data-editorial-layout="main-news"] {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas: none;
    }

    .public-matchday-cover[data-editorial-layout="feature-main"] > *,
    .public-matchday-cover[data-editorial-layout="feature-news"] > *,
    .public-matchday-cover[data-editorial-layout="main-news"] > * {
      grid-area: auto;
    }
  }

  .public-matchday-panel,
  .public-matchday-editorial,
  .public-matchday-feature,
  .public-matchday-main-column,
  .public-matchday-roundup,
  .public-matchday-cover-side,
  .public-matchday-news {
    box-shadow: none !important;
  }
`;

const civilMonthNames = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro"
];

const compactMonthNames = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];

function parseCivilDate(value: string | null | undefined) {
  const cleanValue = value ?? "";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(cleanValue);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const validationDate = new Date(Date.UTC(year, month - 1, day));
  if (
    validationDate.getUTCFullYear() !== year ||
    validationDate.getUTCMonth() !== month - 1 ||
    validationDate.getUTCDate() !== day
  ) {
    return null;
  }

  return { day, month, year, key: cleanValue };
}

function formatCivilDate(value: string) {
  const date = parseCivilDate(value);
  return date ? `${String(date.day).padStart(2, "0")}/${String(date.month).padStart(2, "0")}/${date.year}` : null;
}

function formatKickoff(scheduledDate: string, value: string | null) {
  if (value) {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) {
      return new Intl.DateTimeFormat("pt-PT", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Europe/Lisbon"
      }).format(date);
    }
  }

  const dateLabel = formatCivilDate(scheduledDate);
  return dateLabel ? `${dateLabel} · Hora por definir` : "Hora por definir";
}

function formatKickoffTime(value: string | null) {
  if (!value) return "Hora por definir";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Hora por definir";

  return new Intl.DateTimeFormat("pt-PT", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Lisbon"
  }).format(date);
}

function formatMiniCardKickoff(scheduledDate: string, value: string | null) {
  if (!value) {
    const date = parseCivilDate(scheduledDate);
    return date
      ? `${String(date.day).padStart(2, "0")}/${String(date.month).padStart(2, "0")} · Hora por definir`
      : "Hora por definir";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return formatKickoff(scheduledDate, null);

  const dayMonth = new Intl.DateTimeFormat("pt-PT", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "Europe/Lisbon"
  }).format(date);

  return `${dayMonth} · ${formatKickoffTime(value)}`;
}

function formatMatchdayDateContext(matches: PublicSeasonMatch[]) {
  const scheduledDates = matches
    .map((match) => parseCivilDate(match.scheduled_date))
    .filter((date): date is NonNullable<typeof date> => date !== null)
    .sort((firstDate, secondDate) => firstDate.key.localeCompare(secondDate.key));

  if (scheduledDates.length === 0) return "Data por definir";

  const firstDate = scheduledDates[0];
  const lastDate = scheduledDates[scheduledDates.length - 1];
  const shortMonth = (month:number) => civilMonthNames[month - 1].slice(0,3) + ".";
  const firstLabel = `${firstDate.day} ${shortMonth(firstDate.month)}`;
  const lastLabel = `${lastDate.day} ${shortMonth(lastDate.month)}`;
  if (firstDate.key === lastDate.key) return firstLabel;

  if (firstDate.year === lastDate.year && firstDate.month === lastDate.month) {
    return `${firstDate.day} a ${lastLabel}`;
  }

  return `${firstLabel} a ${lastLabel}`;
}

function validKickoffTime(value: string | null) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("pt-PT", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Lisbon"
  }).format(date);
}

function kickoffCivilDate(value: string | null) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Europe/Lisbon"
  }).formatToParts(date);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const day = Number(parts.find((part) => part.type === "day")?.value);
  return year && month && day
    ? { day, month, year, key: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}` }
    : null;
}

function matchSchedulePresentation(match: Pick<PublicSeasonMatch, "scheduled_date" | "kickoff_at" | "matchday">, compact: boolean) {
  const scheduledDate = parseCivilDate(match.scheduled_date);
  const kickoffTime = validKickoffTime(match.kickoff_at);

  if (kickoffTime) {
    const civilDate = scheduledDate ?? kickoffCivilDate(match.kickoff_at);
    if (civilDate) {
      return {
        visual: `${String(civilDate.day).padStart(2, "0")} ${compactMonthNames[civilDate.month - 1]} · ${kickoffTime}`,
        accessible: `${civilDate.day} de ${civilMonthNames[civilDate.month - 1]} de ${civilDate.year}, às ${kickoffTime.replace(":", "h")}`,
        dateTime: match.kickoff_at
      };
    }
  }

  if (scheduledDate) {
    return {
      visual: `${String(scheduledDate.day).padStart(2, "0")} ${compactMonthNames[scheduledDate.month - 1]} · ${compact ? "A DEFINIR" : "HORA POR DEFINIR"}`,
      accessible: `${scheduledDate.day} de ${civilMonthNames[scheduledDate.month - 1]} de ${scheduledDate.year}, hora por definir`,
      dateTime: match.scheduled_date
    };
  }

  const matchdayNumber = match.matchday?.number ?? null;
  return {
    visual: compact ? (matchdayNumber === null ? "A DEFINIR" : `J${matchdayNumber} · A DEFINIR`) : "DATA E HORA POR DEFINIR",
    accessible: matchdayNumber === null ? "Data e hora por definir" : `Jornada ${matchdayNumber}, data e hora por definir`,
    dateTime: null
  };
}

function statusLabel(status: string) {
  const normalized = status.trim().toLowerCase();
  if (normalized === "finished") return "Finalizado";
  if (normalized === "scheduled") return "Agendado";
  if (normalized === "live") return "Live";
  if (normalized === "halftime") return "Intervalo";
  if (normalized === "postponed") return "Adiado";
  if (normalized === "cancelled") return "Cancelado";
  return status;
}

function statusKind(status: string) {
  const normalized = status.trim().toLowerCase();
  if (normalized === "finished") return "finished";
  if (normalized === "live") return "live";
  if (normalized === "halftime") return "halftime";
  if (normalized === "scheduled") return "scheduled";
  return "unknown";
}

function sideBlockTypeLabel(value?: string | null) {
  const labels: Record<string, string> = {
    opiniao: "OPINIÃO",
    arbitragem: "ARBITRAGEM",
    balanco: "BALANÇO",
    analise: "ANÁLISE",
    cronica: "CRÓNICA",
    "figura-da-jornada": "FIGURA DA JORNADA",
    outro: "EDITORIAL"
  };

  return value ? labels[value] ?? null : null;
}

function cleanPublicSideBlockText(value?: string | null) {
  const trimmed = value?.trim();
  if (!trimmed) return null;

  const debugLinePattern = /^(estado|status|side_block_status)\s*:\s*(published|draft)$/i;
  const statusOnlyPattern = /^(published|draft)$/i;
  const cleanLines = trimmed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !debugLinePattern.test(line) && !statusOnlyPattern.test(line));

  return cleanLines.join("\n").trim() || null;
}

function cleanReferenceSnapshotText(value?: string | null) {
  const trimmed = value?.trim();
  return trimmed || null;
}

function normalizeReferenceLabel(value?: string | null) {
  return cleanReferenceSnapshotText(value)?.toLowerCase() ?? "";
}

function normalizeReferenceSourceType(sourceType?: string | null) {
  const normalized = normalizeReferenceLabel(sourceType);

  if (normalized === "matchday_editorials") return "matchday_editorial";
  if (normalized === "matchday_highlights") return "matchday_highlight";
  if (normalized === "matchday_roundup_items") return "matchday_roundup_item";
  if (normalized === "articles") return "article";

  return normalized;
}

function isArtificialFreeZoneReferenceLabel(item: PublicReferenceCompositionItem) {
  const label = normalizeReferenceLabel(item.label_snapshot);
  const sourceType = normalizeReferenceSourceType(item.source_type);

  if (!label) return false;
  if (label === "zona editorial final" || label === "mais noticias da jornada" || label === "mais notícias da jornada") return true;
  if (sourceType === "matchday_editorial") {
    return label === "manchete" || label === "complemento" || label === "complemento da manchete" || label === "bloco lateral";
  }
  if (sourceType === "article") {
    return label === "artigo / noticia" || label === "artigo / notícia";
  }

  return false;
}

function publicFreeZoneReferenceLabel(item: PublicReferenceCompositionItem) {
  return isArtificialFreeZoneReferenceLabel(item) ? "" : cleanReferenceSnapshotText(item.label_snapshot) || "";
}

function firstReferenceSlotItem(items?: PublicReferenceCompositionItem[]) {
  return items?.[0] ?? null;
}

function hasReferenceSlotContent(item?: PublicReferenceCompositionItem | null) {
  return Boolean(
    cleanReferenceSnapshotText(item?.title_snapshot) ||
      cleanReferenceSnapshotText(item?.subtitle_snapshot) ||
      cleanReferenceSnapshotText(item?.image_url_snapshot) ||
      cleanReferenceSnapshotText(item?.link_url_snapshot) ||
      cleanReferenceSnapshotText(item?.label_snapshot)
  );
}

function matchResult(match: PublicSeasonMatch) {
  const hasScore = match.home_score !== null && match.away_score !== null;
  const kind = statusKind(match.status);
  if ((kind !== "finished" && kind !== "live" && kind !== "halftime") || !hasScore) {
    return "vs";
  }

  return `${match.home_score} - ${match.away_score}`;
}

function isWinner(match: PublicSeasonMatch, side: "home" | "away") {
  if (match.status !== "finished" || match.home_score === null || match.away_score === null || match.home_score === match.away_score) {
    return false;
  }

  return side === "home" ? match.home_score > match.away_score : match.away_score > match.home_score;
}

function TeamBadge({ team, variant = "default" }: { team?: PublicSeasonMatch["homeTeam"]; variant?: PublicTeamBadgeVariant }) {
  return (
    <PublicTeamBadge
      altLabel={getPublicTeamName(
        { name: team?.name, publicName: team?.public_name, shortName: team?.short_name, code: team?.code },
        "full"
      )}
      fallbackLabel={getPublicTeamName(
        { name: team?.name, publicName: team?.public_name, shortName: team?.short_name, code: team?.code },
        "badge"
      )}
      logoUrl={team?.logo_url}
      slug={team?.slug}
      variant={variant}
    />
  );
}

function LivePulseDots() {
  return (
    <span className="public-live-pulse-dots" aria-hidden="true">
      <span />
      <span />
    </span>
  );
}

function MatchCard({ match }: { match: PublicSeasonMatch }) {
  const kind = statusKind(match.status);
  const publicMinute = getPublicLiveMinute(match);
  const broadcastChannelName = match.broadcastChannel?.name?.trim();
  const livePrimeClassName = "public-live-minute-prime public-live-minute-prime-active";
  const statusText = kind === "live" ? (
    <>
      <span className="public-matchday-live-label">Live</span>
      {publicMinute !== null ? (
        <span className="public-matchday-live-minute">{publicMinute}<span className={livePrimeClassName}>'</span></span>
      ) : null}
      {broadcastChannelName ? (
        <BroadcastChannelLogo
          logoUrl={match.broadcastChannel?.logo_url}
          name={broadcastChannelName}
          variant="matchMeta"
        />
      ) : null}
    </>
  ) : statusLabel(match.status);
  const homeWinner = isWinner(match, "home");
  const awayWinner = isWinner(match, "away");
  const schedule = matchSchedulePresentation(match, false);

  return (
    <article className={`public-matchday-card public-matchday-card-${kind}`} key={match.id}>
      <div className={`public-matchday-team ${homeWinner ? "public-matchday-team-winner" : ""}`}>
        <div className="public-matchday-team-copy">
          <strong title={getPublicTeamName({ name: match.homeTeam?.name, publicName: match.homeTeam?.public_name, shortName: match.homeTeam?.short_name, code: match.homeTeam?.code }, "full")}>
            {getPublicTeamName({ name: match.homeTeam?.name, publicName: match.homeTeam?.public_name, shortName: match.homeTeam?.short_name, code: match.homeTeam?.code }, "compact")}
          </strong>
          <small>Casa</small>
        </div>
        <TeamBadge team={match.homeTeam} />
      </div>
      <div className="public-matchday-score">
        <strong>{matchResult(match)}</strong>
        <small className={`public-matchday-status public-matchday-status-${kind}`}>
          {statusText}
          {kind === "live" ? <LivePulseDots /> : null}
        </small>
      </div>
      <div className={`public-matchday-team ${awayWinner ? "public-matchday-team-winner" : ""}`}>
        <TeamBadge team={match.awayTeam} />
        <div className="public-matchday-team-copy">
          <strong title={getPublicTeamName({ name: match.awayTeam?.name, publicName: match.awayTeam?.public_name, shortName: match.awayTeam?.short_name, code: match.awayTeam?.code }, "full")}>
            {getPublicTeamName({ name: match.awayTeam?.name, publicName: match.awayTeam?.public_name, shortName: match.awayTeam?.short_name, code: match.awayTeam?.code }, "compact")}
          </strong>
          <small>Fora</small>
        </div>
      </div>
      <div className="public-matchday-meta">
        <PublicMatchMeta
          channelLogoUrl={match.broadcastChannel?.logo_url}
          channelName={kind === "live" ? null : broadcastChannelName}
          dateTime={schedule.dateTime ? (
            <time dateTime={schedule.dateTime} aria-label={schedule.accessible}>{schedule.visual}</time>
          ) : (
            <span aria-label={schedule.accessible}>{schedule.visual}</span>
          )}
        />
        {match.venue ? <span>{match.venue}</span> : null}
      </div>
    </article>
  );
}

function logoDiagnosticStatus(logoUrl?: string | null) {
  const value = logoUrl?.trim();

  if (!value) {
    return "sem logo_url";
  }

  if (!/^https?:\/\//i.test(value)) {
    return "valor nao URL";
  }

  if (/Special:(FilePath|Redirect)/i.test(value)) {
    return "URL Wikimedia Special";
  }

  if (/upload\.wikimedia\.org/i.test(value)) {
    return "URL direta Wikimedia";
  }

  return "URL http/https";
}

function LogoDiagnosticPanel({ context }: { context: PublicMatchdayContext }) {
  const rowsById = new Map<
    string,
    {
      name: string;
      publicName: string | null;
      shortName: string;
      code: string | null;
      slug: string;
      logoUrl: string | null;
      sources: Set<string>;
    }
  >();
  const addTeam = (
    team: PublicSeasonMatch["homeTeam"],
    source: string
  ) => {
    if (!team) {
      return;
    }

    const existing = rowsById.get(team.id);
    if (existing) {
      existing.sources.add(source);
      return;
    }

    rowsById.set(team.id, {
      name: team.name,
      publicName: team.public_name ?? null,
      shortName: team.short_name,
      code: team.code ?? null,
      slug: team.slug,
      logoUrl: team.logo_url,
      sources: new Set([source])
    });
  };

  context.participants.forEach((participant, index) => {
    addTeam(participant.team, `participante ${index + 1}`);
  });
  context.matchesForMatchday.forEach((match) => {
    addTeam(match.homeTeam, `J${context.matchday.number} casa`);
    addTeam(match.awayTeam, `J${context.matchday.number} fora`);
  });
  const rows = Array.from(rowsById.values()).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <section className="public-logo-diagnostic" aria-label="Diagnóstico temporário dos emblemas">
      <h2>Diagnóstico temporário dos emblemas</h2>
      <p>
        Esta caixa só aparece com <code>?debug_logos=1</code>. A consola do browser também indica os URLs que falham no carregamento.
      </p>
      <table>
        <thead>
          <tr>
            <th>Clube</th>
            <th>Slug</th>
            <th>Logo recebido</th>
            <th>Estado</th>
            <th>Origem</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.slug}>
              <td>{getPublicTeamName({ name: row.name, publicName: row.publicName, shortName: row.shortName, code: row.code }, "full")}</td>
              <td>{row.slug}</td>
              <td>{row.logoUrl ? <code>{row.logoUrl}</code> : "—"}</td>
              <td>{logoDiagnosticStatus(row.logoUrl)}</td>
              <td>{Array.from(row.sources).join(", ")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export default async function PublicMatchdayPage({ params, searchParams }: PublicMatchdayPageProps) {
  const initialNowMs = Date.now();
  const { competitionSlug, seasonLabel, matchdayNumber } = await params;
  const query = searchParams ? await searchParams : {};

  if (competitionSlug === "liga-espanha") {
    redirect(`/competicoes/la-liga/${seasonLabel}/jornadas/${matchdayNumber}`);
  }

  const path = `/competicoes/${competitionSlug}/${seasonLabel}/jornadas/${matchdayNumber}`;
  return withPublicContinuity(path, () => renderMatchday({ competitionSlug, seasonLabel, matchdayNumber }, query, path, initialNowMs));
}

async function renderMatchday(
  { competitionSlug, seasonLabel, matchdayNumber }: Awaited<PublicMatchdayPageProps["params"]>,
  query: { debug_logos?: string; edicao?: string }, path: string, initialNowMs: number,
) {
  const matchdayNumberValue = Number(matchdayNumber);
  const structure = createPublicMatchdayStructuralReaders();
  const { context, diagnostic } = await getPublicMatchdayDiagnostic({
    competitionSlug,
    seasonLabel,
    matchdayNumber: matchdayNumberValue,
    includeLeagueClubs: query.edicao === "liga" && coverLeagues.has(competitionSlug),
  }, structure.diagnostic);

  if (!context) {
    if (diagnostic.step === "load-error") throw new PublicReadFailure();
    return publicMissing(path);
  }
  const liveContext = context;
  const isManagedByEditorialDesk = context.editorialDeskControl.isManaged;

  const isPortugal = competitionSlug === "liga-portugal";
  const ligaOnly = isPortugal && isManagedByEditorialDesk && query.edicao === "liga";
  const contemporary = !context.seasons.some(s => s.is_current && s.id !== context.season.id);
  const clubTeams = context.leagueClubs?.length ? context.leagueClubs
    : context.matchesForMatchday.flatMap(m => [m.homeTeam, m.awayTeam].flatMap(t => t ? [t] : []));
  const general = isPortugal && isManagedByEditorialDesk && !ligaOnly && contemporary;
  const round = { slug:competitionSlug, number:context.matchday.number, href:competitionEdition(path),
    dates:formatMatchdayDateContext(context.matchesForMatchday) };
  // An announcement lives only in the open edition. Never merge its result
  // into the matchday used for the table, archives or the outage snapshot.
  const currentTab = contemporary && coverLeagues.has(competitionSlug)
    && currentClubSeason(context.season,new Date(initialNowMs))
    && !context.historicalRepublishedReferenceComposition
    && (isManagedByEditorialDesk || !context.hasPublishedReferenceComposition)
    && (general || ligaOnly || (!isPortugal && query.edicao === "liga"));
  const [editorialRead, publicCompetitionMenuBase, calendar, other] = await Promise.all([
    readPublicMatchdayEditorialSnapshot(context.matchday.id),
    getPublicCompetitionMenu(structure.menu).catch(() => []),
    contemporary && coverLeagues.has(competitionSlug)
      ? readSupplement(() => coverCalendar(structure.menu, new Set(context.matchesForMatchday.map(m=>m.id)), initialNowMs))
      : Promise.resolve([]),
    currentTab ? readSupplement(() => otherGames(structure.menu, initialNowMs)) : [],
  ]);
  const cups = other.filter(m => m.coverage_override !== false &&
    (general || m.announcement?.leagues.includes(competitionSlug)));
  const roundMatches = context.matchesForMatchday.map(m => ({...m, matchdayNumber: context.matchday.number}));
  // A bookmark or a card link can open the same current round without
  // the tab query. Keep the transient score there, never in the archive.
  const leagueScores = currentTab || (!isPortugal && contemporary && coverLeagues.has(competitionSlug)
    && currentClubSeason(context.season,new Date(initialNowMs))
    && !context.historicalRepublishedReferenceComposition && !context.hasPublishedReferenceComposition);
  const selected = leagueScores ? openingLeagueGames(
    general ? [...roundMatches, ...calendar] : roundMatches, competitionSlug, initialNowMs,
  ) : [];
  const advertised = [...cups, ...selected];
  const openingGames = [...roundMatches, ...cups, ...selected.filter(m => m.otherRound)];
  const linksRead = readPublicMatchChronicleLinks(openingGames);
  const knownLinks = advertised.length ? await linksRead : {};

  const hasAvailablePublishedReferenceComposition =
    context.hasPublishedReferenceComposition && !isManagedByEditorialDesk;
  const publicEditorialAuthority = resolvePublicMatchdayEditorialAuthority({
    editorialReadKind: editorialRead.kind,
    hasPublishedReferenceComposition:
      hasAvailablePublishedReferenceComposition,
    historicalRepublishedReferenceComposition:
      context.historicalRepublishedReferenceComposition,
    sourceDeskIsManaged: isManagedByEditorialDesk,
  });
  const usePublishedReferenceComposition =
    publicEditorialAuthority === "published_reference_composition";

  const previews = publicEditorialAuthority === "editorial_snapshot" && editorialRead.kind === "physical"
    && isManagedByEditorialDesk && competitionSlug === "liga-portugal"
    ? projectLigaPreviews(editorialRead, context.matchesForMatchday) : null;
  const physicalSnapshot =
    publicEditorialAuthority === "editorial_snapshot"
    && editorialRead.kind === "physical"
      ? ligaOnly ? ligaEdition(previews?.layout ?? editorialRead, context.matchesForMatchday, clubTeams, openingGames)
        : previews?.layout ?? editorialRead
      : null;

  const thematicSnapshot =
    publicEditorialAuthority === "editorial_snapshot"
    && editorialRead.kind === "legacy_thematic"
    && editorialRead.snapshot.competitionSlug
      === context.competition.slug
      ? editorialRead.snapshot
      : null;

  const hasLegacyThematicAuthority =
    editorialRead.kind === "legacy_thematic"
    || editorialRead.kind === "invalid_legacy_snapshot";

  const isGenuineLegacy =
    editorialRead.kind === "legacy";

  const publicEditorialUnavailable =
    !usePublishedReferenceComposition
    && (
      editorialRead.kind === "invalid_physical_snapshot"
      || editorialRead.kind === "invalid_legacy_snapshot"
      || (
        editorialRead.kind === "legacy_thematic"
        && thematicSnapshot === null
      )
    );

  if (publicEditorialUnavailable) {
    if (currentPublicReader()?.unavailable || currentPublicReader()?.denied ||
        (editorialRead.kind === "invalid_physical_snapshot" && editorialRead.reason === "workspace-read-failed")) {
      throw new PublicReadFailure();
    }
    if (!ligaOnly) await forgetEdition(path);
  }
  const showLogoDiagnostic = query.debug_logos === "1";

  const seasonSegment = seasonLabelToUrlSegment(context.season.label);

  const classificationRows = buildAccumulatedClassification({
    competitionSlug: context.competition.slug,
    seasonLabel: context.season.label,
    participants: context.participants,
    matches: context.matchesForSeason,
    matchdays: context.matchdays,
    selectedMatchday: context.matchday
  });
  const classificationTeamsById = new Map(
    context.participants.map((participant) => [participant.team_id, participant.team] as const)
  );
  const publicClassificationRows = classificationRows.map((row) => {
    const team = classificationTeamsById.get(row.teamId);
    const nameInput = {
      name: team?.name ?? row.name,
      publicName: team?.public_name,
      shortName: team?.short_name,
      code: team?.code
    };

    return {
      ...row,
      badge: <TeamBadge team={team} variant="compact" />,
      publicName: getPublicTeamName(nameInput, "compact"),
      fullName: getPublicTeamName(nameInput, "full")
    };
  });
  const matchdayHref = (number: number) => `/competicoes/${context.competition.slug}/${seasonSegment}/jornadas/${number}`;
  const liveMatches = context.matchesForMatchday.filter((match) => statusKind(match.status) === "live");
  const halftimeMatches = context.matchesForMatchday.filter((match) => statusKind(match.status) === "halftime");
  const editorial = context.editorial;
  const publishedHeadline = editorial?.status === "published" ? editorial : null;
  const editorialCarryover =
    isGenuineLegacy
    && isManagedByEditorialDesk
      ? context.editorialDeskControl.carryover
      : null;

  const physicalOpeningItem = (position: number) =>
    physicalSnapshot?.opening.slots.find(
      (slot) => slot.position === position,
    )?.item ?? null;
  const openingScore = (item: ReturnType<typeof physicalOpeningItem>) => {
    if (!isManagedByEditorialDesk || usePublishedReferenceComposition) return null;
    const fixture = advertised.length ? fixtureForStory(item, openingGames, knownLinks)
      : openingMatchForLabel(item?.label, context.matchesForMatchday);
    if (!fixture || openingGames.some(m => m.id === fixture.id && m.coverage_override === false)) return null;
    const automatic = selected.some(m => m.id === fixture.id && (m.otherRound?.slug ?? competitionSlug) !== "liga-portugal");
    return <PublicOpeningScore fixture={automatic ? {...fixture, lineups:false} : fixture} />;
  };
  const physicalHeadline = physicalOpeningItem(1);
  const physicalContext = physicalOpeningItem(5);
  const sideScore = openingScore(physicalContext);
  const sidePublication = resolveSidePublication(
    context.editorialDeskControl.sideComposition, physicalContext,
    isManagedByEditorialDesk && !usePublishedReferenceComposition, Boolean(sideScore),
  );

  const carryoverLiveLayoutItemBySlotType = new Map(
    (editorialCarryover?.liveLayoutItems ?? []).map(
      (item) => [item.slot_type, item] as const
    )
  );

  const hasCurrentHeadline = Boolean(
    !physicalSnapshot
    && publishedHeadline &&
      (
        publishedHeadline.title?.trim() ||
        publishedHeadline.summary?.trim() ||
        publishedHeadline.image_url?.trim() ||
        publishedHeadline.headline_link_url?.trim()
      )
  );

  const currentHeadline =
    hasCurrentHeadline ? publishedHeadline : null;

  const inheritedHeadline =
    currentHeadline
      ? null
      : editorialCarryover?.headline ?? null;

  const carryoverSideBlock =
    editorialCarryover?.sideBlock ?? null;

  const useHierarchicalReferenceComposition =
    usePublishedReferenceComposition && context.referenceComposition?.presentation_mode === "hierarchical";

  const historicalDynamicZoneStates =
    useHierarchicalReferenceComposition
    && context.referenceComposition
      ? await readPublicHistoricalDynamicZones(
          context.referenceComposition.id,
        )
      : [];

  const useHistoricalDynamicZones =
    historicalDynamicZoneStates.length > 0;

  const hasValidHistoricalDynamicZones =
    useHistoricalDynamicZones
    && historicalDynamicZoneStates.every(
      (state) => state.complete,
    );

  const historicalDynamicZones =
    historicalDynamicZoneStates.map(
      (state) => state.zone,
    );

  const historicalDynamicBodyBlocks =
    composeHistoricalPublicEditorialBody(
      historicalDynamicZones,
      context.referenceComposition
        ?.hierarchical_video_position
        ?? historicalDynamicZones.length,
    );

  const historicalDynamicVisualBlocks = composePublicEditorialColumnRuns(
    historicalDynamicBodyBlocks, (block) => block.kind === "zone" ? block.zone : undefined,
  );

  const historicalOpeningKeys = [
    "dominant_main",
    "other_chronicle_1",
    "other_chronicle_2",
    "other_chronicle_3",
  ] as const;

  const historicalOpeningSlotByKey =
    new Map(
      context.hierarchicalCompositionSlots.map(
        (slot) => [slot.slot_key, slot] as const,
      ),
    );

  const hasValidHistoricalOpening =
    historicalOpeningKeys.every((slotKey) => {
      const slot =
        historicalOpeningSlotByKey.get(slotKey);

      return Boolean(
        slot
        && slot.label_snapshot?.trim()
        && slot.title_snapshot?.trim()
        && slot.subtitle_snapshot?.trim()
        && slot.image_url_snapshot?.trim()
        && slot.link_url_snapshot?.trim(),
      );
    });

  const hierarchicalEditorial = useHierarchicalReferenceComposition && context.referenceComposition
    ? {
        title: context.referenceComposition.hierarchical_editorial_title,
        excerpt: context.referenceComposition.hierarchical_editorial_excerpt,
        text: context.referenceComposition.hierarchical_editorial_text,
        author: context.referenceComposition.hierarchical_editorial_author,
      }
    : null;

  const hierarchicalEditorialHref =
    useHierarchicalReferenceComposition
      ? `${matchdayHref(context.matchday.number)}/editorial`
      : null;
  const referenceBeyondMatchdayItems = usePublishedReferenceComposition
    ? context.referenceSlots.beyond_matchday ?? []
    : [];
  const hierarchicalBeyondReferenceItems = useHierarchicalReferenceComposition
    ? referenceBeyondMatchdayItems
    : [];
  const hasValidHierarchicalReferenceComposition =
    useHierarchicalReferenceComposition
    && (
      useHistoricalDynamicZones
        ? (
            hasValidHistoricalOpening
            && hasValidHistoricalDynamicZones
          )
        : (
            isPublishableHierarchicalComposition(
              context.hierarchicalCompositionSlots,
            )
            && isPublishableHierarchicalBeyondMatchday(
              hierarchicalBeyondReferenceItems,
            )
          )
    );
  const referenceBankItemIds = usePublishedReferenceComposition
    ? Array.from(
        new Set(
          context.referenceCompositionItems
            .filter((item) => item.source_type === "matchday_editorial_bank_item")
            .map((item) => item.source_id)
            .filter((value): value is string => Boolean(value))
        )
      )
    : [];
  const referenceBankItems = referenceBankItemIds.length > 0
    ? await fetchSupabaseAdminTable<{ id: string; source_type: string | null; source_id: string | null }>(
        `matchday_editorial_bank_items?select=id,source_type,source_id&id=in.(${referenceBankItemIds.join(",")})`
      ).catch(() => [])
    : [];
  const editorialArticleIdByBankItemId = new Map(
    referenceBankItems
      .filter((item) => item.source_type?.trim().toLowerCase() === "editorial_article" && item.source_id)
      .map((item) => [item.id, item.source_id as string])
  );
  const referenceEditorialArticleIds = Array.from(new Set(editorialArticleIdByBankItemId.values()));
  const referenceEditorialArticles = referenceEditorialArticleIds.length > 0
    ? await fetchSupabaseAdminTable<{ id: string; author: string | null }>(
        `editorial_articles?select=id,author&id=in.(${referenceEditorialArticleIds.join(",")})`
      ).catch(() => [])
    : [];
  const referenceEditorialArticleById = new Map(referenceEditorialArticles.map((article) => [article.id, article]));
  const referenceHeadline = usePublishedReferenceComposition ? firstReferenceSlotItem(context.referenceSlots.headline) : null;
  const referenceComplement = usePublishedReferenceComposition ? firstReferenceSlotItem(context.referenceSlots.complement) : null;
  const referenceSideBlock = usePublishedReferenceComposition ? firstReferenceSlotItem(context.referenceSlots.side_block) : null;
  const referenceEditorialLineItems = usePublishedReferenceComposition ? context.referenceSlots.editorial_line_item ?? [] : [];
  const useReferenceRoundupItems = usePublishedReferenceComposition && context.hasReferenceRoundupItems;
  const effectiveRoundupItems = (
    useHierarchicalReferenceComposition
      ? context.referenceRoundupItems
      : useReferenceRoundupItems
        ? context.referenceRoundupItems
        : context.roundupItems
  ).filter(hasPublicMatchdayRoundupContent);
  const headlineTitle = physicalSnapshot
    ? physicalHeadline?.title ?? null
    : referenceHeadline
      ? cleanReferenceSnapshotText(referenceHeadline.title_snapshot)
      : currentHeadline
        ? currentHeadline.title?.trim() || null
        : inheritedHeadline?.title ?? null;
  const headlineSummary = physicalSnapshot
    ? physicalHeadline?.subtitle ?? null
    : referenceHeadline
      ? cleanReferenceSnapshotText(referenceHeadline.subtitle_snapshot)
      : currentHeadline
        ? currentHeadline.summary?.trim() || null
        : inheritedHeadline?.summary ?? null;
  const headlineImageUrl = physicalSnapshot
    ? physicalHeadline?.imageUrl ?? null
    : referenceHeadline
      ? cleanReferenceSnapshotText(referenceHeadline.image_url_snapshot)
      : currentHeadline
        ? currentHeadline.image_url?.trim() || null
        : inheritedHeadline?.imageUrl ?? null;
  const headlineLinkUrl = physicalSnapshot
    ? physicalHeadline?.linkUrl ?? null
    : referenceHeadline
      ? cleanReferenceSnapshotText(referenceHeadline.link_url_snapshot)
      : currentHeadline
        ? cleanReferenceSnapshotText(currentHeadline.headline_link_url)
        : inheritedHeadline?.linkUrl ?? null;
  const referenceHeadlineEditorialArticleId =
    referenceHeadline?.source_type === "matchday_editorial_bank_item" && referenceHeadline.source_id
      ? editorialArticleIdByBankItemId.get(referenceHeadline.source_id) ?? null
      : null;
  const headlineAuthor = physicalSnapshot
    ? physicalHeadline?.author ?? null
    : referenceHeadlineEditorialArticleId
      ? referenceEditorialArticleById.get(referenceHeadlineEditorialArticleId)?.author?.trim() || null
      : null;
  const headlineMedia =
    physicalSnapshot
      ? null
      : usePublishedReferenceComposition || currentHeadline
        ? context.headlineMedia
        : null;
  const hasPublishedHeadline = usePublishedReferenceComposition
    ? Boolean(
        headlineTitle ||
        headlineSummary ||
        headlineImageUrl ||
        headlineMedia
      )
    : physicalSnapshot
      ? physicalHeadline !== null
      : Boolean(currentHeadline || inheritedHeadline);
  const complementaryMode = physicalSnapshot
    ? physicalSnapshot.video.active
      ? "roundup_video"
      : "none"
    : editorial?.complementary_mode ?? "none";
  const highlightColorById = new Map(
    context.highlights.map((item) => [item.id, item.label_color?.trim() || null])
  );
  const referenceHighlightItems = usePublishedReferenceComposition
    ? [...(context.referenceSlots.highlight ?? [])]
        .filter(hasReferenceSlotContent)
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((item) => ({
          id: item.id,
          label: cleanReferenceSnapshotText(item.label_snapshot),
          labelColor:
            item.source_type === "matchday_highlight" && item.source_id
              ? highlightColorById.get(item.source_id) ?? null
              : null,
          title: cleanReferenceSnapshotText(item.title_snapshot) || "",
          subtitle: cleanReferenceSnapshotText(item.subtitle_snapshot),
          imageUrl: cleanReferenceSnapshotText(item.image_url_snapshot),
          linkUrl: cleanReferenceSnapshotText(item.link_url_snapshot)
        }))
        .filter((item) => item.title.length > 0)
    : [];
  const currentHighlightByOrder = new Map(
    context.highlights.map((highlight) => [
      highlight.sort_order,
      {
        id: highlight.id,
        label: highlight.label?.trim() || null,
        labelColor: highlight.label_color?.trim() || null,
        title: highlight.title?.trim() || "",
        subtitle: highlight.subtitle?.trim() || null,
        imageUrl: highlight.image_url?.trim() || null,
        linkUrl: highlight.link_url?.trim() || null,
      },
    ] as const)
  );

  const carryoverHighlightByOrder = new Map(
    (editorialCarryover?.highlights ?? []).map(
      (item) => [
        item.sortOrder,
        {
          id:
            `carryover:${editorialCarryover?.sourceCompositionId ?? "unknown"}:highlight:${item.sortOrder}`,
          label: item.label,
          labelColor: item.labelColor,
          title: item.title ?? "",
          subtitle: item.subtitle,
          imageUrl: item.imageUrl,
          linkUrl: item.linkUrl,
        },
      ] as const
    )
  );

  const continuityHighlights = [1, 2, 3]
    .map(
      (position) =>
        currentHighlightByOrder.get(position) ??
        carryoverHighlightByOrder.get(position)
    )
    .filter(
      (item): item is NonNullable<typeof item> =>
        Boolean(item?.title)
    );

  const physicalHighlights = physicalSnapshot
    ? physicalSnapshot.opening.slots.flatMap((slot) => {
        if (slot.role !== "highlight" || !slot.item) return [];
        return [{
          id: slot.item.id,
          label: slot.item.label,
          labelColor: null,
          title: slot.item.title,
          subtitle: slot.item.subtitle,
          imageUrl: slot.item.imageUrl,
          score: openingScore(slot.item),
          linkUrl: slot.item.linkUrl,
        }];
      })
    : [];
  const highlightsAreActive = physicalSnapshot
    ? physicalHighlights.length > 0
    : editorial
      ? editorial.below_headline_mode !== "roundup"
      : referenceHighlightItems.length > 0 ||
        continuityHighlights.length > 0;
  const roundupIsActive = physicalSnapshot
    ? physicalSnapshot.video.active
    : editorial
      ? complementaryMode === "roundup_video"
      : useReferenceRoundupItems;
  const belowHeadlineHeading =
    physicalSnapshot
      ? ""
      : editorial?.below_headline_heading?.trim() ?? "";
  const belowHeadlineHeadingColor =
    physicalSnapshot
      ? undefined
      : editorial?.below_headline_heading_color?.trim();
  const effectiveHighlights = physicalSnapshot
    ? physicalHighlights
    : referenceHighlightItems.length > 0
      ? referenceHighlightItems
      : continuityHighlights;
  const visibleHighlights = highlightsAreActive ? effectiveHighlights : [];
  const visibleRoundupItems = roundupIsActive ? effectiveRoundupItems : [];
  const roundupVideoHeading = matchdayVideoSectionTitle(
    physicalSnapshot?.video.roundupHeading ?? editorial?.roundup_video_heading,
    DEFAULT_MATCHDAY_ROUNDUP_VIDEO_HEADING,
  );
  const videoHighlightSectionTitle = matchdayVideoSectionTitle(
    physicalSnapshot?.video.highlightSectionTitle
      ?? editorial?.video_highlight_section_title,
    DEFAULT_MATCHDAY_VIDEO_HIGHLIGHT_SECTION_TITLE,
  );
  const physicalVideoHighlight = physicalSnapshot?.video.highlight ?? null;
  const complementaryImageUrl = physicalSnapshot
    ? physicalVideoHighlight?.imageUrl ?? null
    : usePublishedReferenceComposition
      ? cleanReferenceSnapshotText(referenceComplement?.image_url_snapshot)
      : editorial?.complementary_image_url?.trim() || null;
  const complementaryLabel = physicalSnapshot
    ? physicalVideoHighlight?.label ?? null
    : usePublishedReferenceComposition
      ? cleanReferenceSnapshotText(referenceComplement?.label_snapshot)
      : editorial?.complementary_label?.trim() || null;
  const complementaryLabelColor = physicalSnapshot
    ? null
    : usePublishedReferenceComposition
      ? cleanReferenceSnapshotText(referenceComplement?.label_color_snapshot)
      : editorial?.complementary_text_color?.trim() || null;
  const complementaryTitle = physicalSnapshot
    ? physicalVideoHighlight?.title ?? null
    : usePublishedReferenceComposition
      ? cleanReferenceSnapshotText(referenceComplement?.title_snapshot)
      : editorial?.complementary_title?.trim() || null;
  const complementaryText = physicalSnapshot
    ? physicalVideoHighlight?.subtitle ?? null
    : usePublishedReferenceComposition
      ? cleanReferenceSnapshotText(referenceComplement?.subtitle_snapshot)
      : editorial?.complementary_text?.trim() || null;
  const complementaryLinkUrl = physicalSnapshot
    ? physicalVideoHighlight?.linkUrl ?? null
    : usePublishedReferenceComposition
      ? cleanReferenceSnapshotText(referenceComplement?.link_url_snapshot)
      : editorial?.complementary_link_url?.trim() || null;
  const complementMedia = physicalSnapshot ? null : context.complementMedia;
  const complementaryIsActive = physicalSnapshot
    ? physicalSnapshot.video.active && physicalVideoHighlight !== null
    : editorial
      ? editorial.complementary_status === "published"
      : Boolean(referenceComplement);
  const hasPublishedComplementaryStory =
    complementaryIsActive &&
    Boolean(complementaryTitle || complementaryText || complementaryImageUrl || complementMedia);
  const hasCurrentSideBlock = Boolean(
    !physicalSnapshot
    && editorial?.side_block_status === "published" &&
      (
        editorial.side_block_title?.trim() ||
        editorial.side_block_text?.trim() ||
        editorial.side_block_image_url?.trim() ||
        editorial.side_block_link_url?.trim()
      )
  );

  const useCarryoverSideBlock = Boolean(
    !usePublishedReferenceComposition &&
      !hasCurrentSideBlock &&
      carryoverSideBlock &&
      (
        carryoverSideBlock.title ||
        carryoverSideBlock.text ||
        carryoverSideBlock.author
      )
  );

  const sideBlockImageUrl = physicalSnapshot
    ? physicalContext?.imageUrl ?? null
    : usePublishedReferenceComposition
      ? cleanReferenceSnapshotText(referenceSideBlock?.image_url_snapshot)
      : useCarryoverSideBlock
        ? carryoverSideBlock?.imageUrl ?? null
        : editorial?.side_block_image_url?.trim() || null;

  const explicitSideBlockLabel = physicalSnapshot
    ? physicalContext?.label ?? null
    : usePublishedReferenceComposition
      ? cleanReferenceSnapshotText(referenceSideBlock?.label_snapshot)
      : useCarryoverSideBlock
        ? carryoverSideBlock?.label ?? null
        : cleanPublicSideBlockText(editorial?.side_block_label);

  const sideBlockLabel = physicalSnapshot
    ? explicitSideBlockLabel
    : usePublishedReferenceComposition
      ? explicitSideBlockLabel
      : useCarryoverSideBlock
        ? explicitSideBlockLabel
        : explicitSideBlockLabel ||
          sideBlockTypeLabel(editorial?.side_block_type);

  const referenceSideBlockUsesEditorialColor = Boolean(
    usePublishedReferenceComposition
      && referenceSideBlock?.source_id === editorial?.id
      && ["matchday_editorial", "matchday_editorial_side_block"].includes(
        referenceSideBlock?.source_type ?? ""
      )
  );

  const sideBlockLabelColor = physicalSnapshot
    ? null
    : usePublishedReferenceComposition
      ? referenceSideBlockUsesEditorialColor
        ? editorial?.side_block_label_color?.trim() || null
        : null
      : useCarryoverSideBlock
        ? carryoverSideBlock?.labelColor ?? null
        : editorial?.side_block_label_color?.trim() || null;

  const sideBlockTitle = physicalSnapshot
    ? physicalContext?.title ?? null
    : usePublishedReferenceComposition
      ? cleanReferenceSnapshotText(referenceSideBlock?.title_snapshot)
      : useCarryoverSideBlock
        ? carryoverSideBlock?.title ?? null
        : cleanPublicSideBlockText(editorial?.side_block_title);

  const sideBlockTitleColor = physicalSnapshot
    ? null
    : usePublishedReferenceComposition
      ? null
      : useCarryoverSideBlock
        ? carryoverSideBlock?.titleColor ?? null
        : editorial?.side_block_title_color?.trim() || null;

  const sideBlockAuthor = physicalSnapshot
    ? physicalContext?.author ?? null
    : usePublishedReferenceComposition
      ? null
      : useCarryoverSideBlock
        ? carryoverSideBlock?.author ?? null
        : cleanPublicSideBlockText(editorial?.side_block_author);

  const sideBlockText = physicalSnapshot
    ? physicalContext?.subtitle ?? null
    : usePublishedReferenceComposition
      ? cleanReferenceSnapshotText(referenceSideBlock?.subtitle_snapshot)
      : useCarryoverSideBlock
        ? carryoverSideBlock?.text ?? null
        : cleanPublicSideBlockText(editorial?.side_block_text);

  const sideBlockLinkUrl = physicalSnapshot
    ? physicalContext?.linkUrl ?? null
    : usePublishedReferenceComposition
      ? cleanReferenceSnapshotText(referenceSideBlock?.link_url_snapshot)
      : useCarryoverSideBlock
        ? carryoverSideBlock?.linkUrl ?? null
        : editorial?.side_block_link_url?.trim() || null;

  const hasPublishedSideBlock = physicalSnapshot
    ? physicalContext !== null
    : usePublishedReferenceComposition
      ? Boolean(sideBlockImageUrl || sideBlockTitle || sideBlockText)
      : hasCurrentSideBlock || useCarryoverSideBlock;
  const latestZoneMode = physicalSnapshot
    ? physicalSnapshot.latest.mode
    : editorial?.latest_zone_mode === "editorial_line"
      ? "editorial_line"
      : "latest_news";
  const physicalLatestDestination = physicalSnapshot?.latest.destination ?? null;
  const latestZonePlacement =
    physicalSnapshot
      ? physicalLatestDestination?.kind === "headline"
        ? "top"
        : physicalLatestDestination?.kind === "hidden"
          ? "hidden"
          : physicalLatestDestination?.kind === "zone"
            ? "four_news"
            : physicalLatestDestination?.storagePlacement
              ?? "top"
      : thematicSnapshot
        ? thematicSnapshot.pageControls.latestZonePlacement
        : editorial?.latest_zone_placement === "hidden"
          ? "hidden"
          : editorial?.latest_zone_placement === "four_news"
            ? "four_news"
            : "top";
  const configuredLatestZoneTitle = physicalSnapshot
    ? physicalSnapshot.latest.title.trim()
    : thematicSnapshot
      ? thematicSnapshot.pageControls.latestZoneTitle.trim()
      : editorial?.latest_zone_title?.trim() ?? "";
  const latestZoneTitle = physicalSnapshot || thematicSnapshot
    ? configuredLatestZoneTitle
    : usePublishedReferenceComposition
      ? ""
      : latestZoneMode === "latest_news"
        ? configuredLatestZoneTitle || "Últimas notícias"
        : configuredLatestZoneTitle;
  const configuredLatestZoneTitleColor = physicalSnapshot
    ? physicalSnapshot.latest.titleColor ?? ""
    : editorial?.latest_zone_title_color?.trim() ?? "";
  const latestZoneTitleColor =
    !usePublishedReferenceComposition && /^#[0-9A-Fa-f]{6}$/.test(configuredLatestZoneTitleColor)
      ? configuredLatestZoneTitleColor
      : null;
  const latestNewsColorById = new Map(
    context.latestNews.map((item) => [item.id, item.time_label_color?.trim() || null])
  );
  const chronologicalItems = usePublishedReferenceComposition
    ? referenceEditorialLineItems.map((item) => ({
        id: item.id,
        timeLabel: publicFreeZoneReferenceLabel(item),
        timeLabelColor:
          item.source_type === "matchday_latest_news" && item.source_id
            ? latestNewsColorById.get(item.source_id) ?? null
            : null,
        title: cleanReferenceSnapshotText(item.title_snapshot) || "",
        subtitle: cleanReferenceSnapshotText(item.subtitle_snapshot) || "",
        imageUrl: cleanReferenceSnapshotText(item.image_url_snapshot),
        linkUrl: cleanReferenceSnapshotText(item.link_url_snapshot)
      }))
    : context.latestNews.filter(item => !previews || previews.keepLatest(item)).map((item) => ({
        id: item.id,
        timeLabel: item.time_label || "",
        timeLabelColor: item.time_label_color?.trim() || null,
        title: item.title?.trim() || "",
        subtitle: item.subtitle?.trim() || "",
        imageUrl: item.image_url?.trim() || null,
        linkUrl: item.link_url?.trim() || null
      })).filter((item) => item.title.length > 0);
  // Only the managed opening owns this order. A historical edition or
  // a companion list in a lower zone keeps its existing source.
  const picks = isManagedByEditorialDesk && physicalLatestDestination?.kind === "headline" &&
    !usePublishedReferenceComposition ? context.editorialDeskControl.openingPicks : null;
  const selectedNews = picks ? orderedOpening(
    picks.items.filter(row => !previews || previews.keepLatest({
      link_url: row.linkUrl, time_label: row.time, title: row.title,
    })).map(row => ({
      id: row.id, title: row.title, linkUrl: row.linkUrl, timeLabel: row.time,
      timeLabelColor: null, subtitle: "", imageUrl: null,
    })), chronologicalItems, picks.unavailable,
  ) : chronologicalItems;
  const leagueCalls = ligaOnly && physicalSnapshot
    ? ligaLatest(selectedNews, physicalSnapshot, context.matchesForMatchday, clubTeams) : null;
  const latestNewsItems = leagueCalls && leagueCalls.length < 5 && physicalSnapshot
    && physicalLatestDestination?.kind === "headline" && physicalSnapshot.opening.slots.some(slot => slot.item)
    ? orderedOpening(leagueCalls, leagueReserve(physicalSnapshot).filter(item => !previews || previews.keepLatest({
        title: item.title, time_label: item.timeLabel, link_url: item.linkUrl,
      })), picks?.unavailable).slice(0, 5)
    : leagueCalls ?? selectedNews;
  const importantNewsItems = physicalSnapshot
    ? physicalSnapshot.faixa.slots.flatMap((slot) => slot.item
      ? [{
          id: slot.item.id,
          label: slot.item.label,
          labelColor: null,
          title: slot.item.title,
          subtitle: slot.item.subtitle,
          imageUrl: slot.item.imageUrl,
          linkUrl: slot.item.linkUrl,
          sortOrder: slot.position,
        }]
      : [])
    : resolveMatchdayHorizontalNewsItems({
        hasPublishedReferenceComposition: usePublishedReferenceComposition,
        isManagedByDesk:
          hasLegacyThematicAuthority
            ? false
            : useHierarchicalReferenceComposition
              ? false
              : isManagedByEditorialDesk,
        faixaVisible:
          hasLegacyThematicAuthority
            ? true
            : context.editorialDeskControl.faixaVisible,
        referenceItems: [...(context.referenceSlots.important_item ?? [])]
          .filter(hasReferenceSlotContent)
          .map((item) => ({
            id: item.id,
            label: publicFreeZoneReferenceLabel(item),
            labelColor: cleanReferenceSnapshotText(item.label_color_snapshot),
            title: cleanReferenceSnapshotText(item.title_snapshot),
            subtitle: cleanReferenceSnapshotText(item.subtitle_snapshot),
            imageUrl: cleanReferenceSnapshotText(item.image_url_snapshot),
            linkUrl: cleanReferenceSnapshotText(item.link_url_snapshot),
            sortOrder: item.sort_order
          })),
        liveItems: context.horizontalNews.map((item) => ({
          id: item.id,
          label: item.label,
          labelColor: item.label_color ?? null,
          title: item.title,
          subtitle: item.subtitle,
          imageUrl: item.image_url,
          linkUrl: item.link_url,
          sortOrder: item.sort_order
        }))
      });
  const visibleImportantNewsItems =
    thematicSnapshot
      ? importantNewsItems.slice(0, 20)
      : importantNewsItems;
  const faixaPublicTitle = useHierarchicalReferenceComposition
    ? context.referenceComposition?.hierarchical_faixa_title?.trim() ?? ""
    : physicalSnapshot?.faixa.publicTitle ?? "";

  const editorialVisibility = buildPublicMatchdayEditorialVisibility({
    hasHeadline: hasPublishedHeadline,
    hasSideBlock: hasPublishedSideBlock,
    highlightCount: visibleHighlights.length,
    roundupCount: visibleRoundupItems.length,
    hasComplementaryStory: hasPublishedComplementaryStory,
    latestNewsCount: physicalLatestDestination?.kind === "ineligible_host" ? 0 : latestNewsItems.length,
    latestZonePlacement,
    importantNewsCount: visibleImportantNewsItems.length
  });

  const hierarchicalVideoHighlightMedia = hierarchicalCompositionMediaSnapshot(referenceComplement);
  const hierarchicalVideoHighlight = useHierarchicalReferenceComposition && referenceComplement
    ? {
        isPublished: true,
        sectionTitle: videoHighlightSectionTitle,
        label: complementaryLabel,
        title: complementaryTitle,
        text: complementaryText,
        imageUrl: complementaryImageUrl,
        linkUrl: complementaryLinkUrl,
        inlineMedia: hierarchicalVideoHighlightMedia,
      }
    : null;
  const referenceBeyondMatchdayNews = [...referenceBeyondMatchdayItems]
    .sort((left, right) => left.sort_order - right.sort_order)
    .reduce<PublicBeyondMatchdayNewsItem[]>((items, item) => {
      const title = cleanReferenceSnapshotText(item.title_snapshot);
      const linkUrl = cleanReferenceSnapshotText(item.link_url_snapshot);
      if (!title || !linkUrl) return items;

      items.push({
        id: item.id,
        label: cleanReferenceSnapshotText(item.label_snapshot),
        title,
        subtitle: cleanReferenceSnapshotText(item.subtitle_snapshot),
        imageUrl: cleanReferenceSnapshotText(item.image_url_snapshot),
        linkUrl,
      });
      return items;
    }, []);
  const hierarchicalBeyondMatchdayNews = useHierarchicalReferenceComposition
    ? referenceBeyondMatchdayNews
    : [];
  const liveLayoutItemBySlotType = new Map(
    context.liveLayoutItems.map((item) => [item.slot_type, item] as const)
  );
  const liveHierarchicalLayoutSlots =
    LIVE_MATCHDAY_HIERARCHICAL_LAYOUT_POSITIONS.reduce<HierarchicalCompositionSlot[]>(
      (slots, position) => {
        if (position.storage !== "hierarchical") return slots;

        const item =
          liveLayoutItemBySlotType.get(position.transferSlotType);

        if (item) {
          slots.push({
            id: item.id,
            // Renderer-only adapter: the live zone has no composition state.
            composition_id: "",
            slot_key: position.slotKey,
            bank_item_id: null,
            source_identity:
              `live:${item.slot_type}:${item.id}`,
            label_snapshot: item.label,
            title_snapshot: item.title,
            subtitle_snapshot: item.subtitle,
            image_url_snapshot: item.image_url,
            link_url_snapshot: item.link_url,
            created_at: item.created_at,
            updated_at: item.updated_at,
          });
          return slots;
        }

        const inherited =
          carryoverLiveLayoutItemBySlotType.get(
            position.transferSlotType
          );

        if (!inherited) return slots;

        slots.push({
          id:
            `carryover:${editorialCarryover?.sourceCompositionId ?? "unknown"}:${position.transferSlotType}`,
          composition_id: "",
          slot_key: position.slotKey,
          bank_item_id: null,
          source_identity:
            `carryover:${editorialCarryover?.sourceCompositionId ?? "unknown"}:${position.transferSlotType}`,
          label_snapshot: inherited.label,
          title_snapshot: inherited.title,
          subtitle_snapshot: inherited.subtitle,
          image_url_snapshot: inherited.image_url,
          link_url_snapshot: inherited.link_url,
          created_at: inherited.created_at,
          updated_at: inherited.updated_at,
        });

        return slots;
      },
      []
    );
  const liveBeyondMatchdayNews =
    LIVE_MATCHDAY_HIERARCHICAL_LAYOUT_POSITIONS.reduce<PublicBeyondMatchdayNewsItem[]>(
      (items, position) => {
        if (position.storage !== "beyond_matchday") {
          return items;
        }

        const currentItem =
          liveLayoutItemBySlotType.get(
            position.transferSlotType
          );

        const item =
          currentItem ??
          carryoverLiveLayoutItemBySlotType.get(
            position.transferSlotType
          );

        const title =
          item?.title?.trim() || null;
        const linkUrl =
          item?.link_url?.trim() || null;

        if (!item || !title || !linkUrl) {
          return items;
        }

        items.push({
          id: currentItem
            ? item.id
            : `carryover:${editorialCarryover?.sourceCompositionId ?? "unknown"}:${position.transferSlotType}`,
          label: item.label?.trim() || null,
          title,
          subtitle: item.subtitle?.trim() || null,
          imageUrl: item.image_url?.trim() || null,
          linkUrl,
        });

        return items;
      },
      []
    );

  const liveFourNewsItems = physicalSnapshot
    ? []
    : LIVE_MATCHDAY_HIERARCHICAL_LAYOUT_POSITIONS.reduce<PublicFourNewsLatestItem[]>(
        (items, position) => {
          if (position.storage !== "four_news") return items;
          const item =
            thematicSnapshot
              ? liveLayoutItemBySlotType.get(
                  position.transferSlotType,
                )
              : liveLayoutItemBySlotType.get(
                  position.transferSlotType,
                )
                ?? carryoverLiveLayoutItemBySlotType.get(
                  position.transferSlotType,
                );
          const title = item?.title?.trim() || null;
          const linkUrl = item?.link_url?.trim() || null;
          if (!item || !title || !linkUrl) return items;

          items.push({
            id: item.id,
            label: item.label?.trim() || null,
            title,
            subtitle: item.subtitle?.trim() || null,
            imageUrl: item.image_url?.trim() || null,
            linkUrl,
          });
          return items;
        },
        [],
      );

  const showBodyLatestBlock =
    latestZonePlacement === "four_news"
    && physicalLatestDestination?.kind !== "ineligible_host"
    && latestNewsItems.length > 0;

  const showFourNewsLatestLayout =
    physicalSnapshot || thematicSnapshot
      ? showBodyLatestBlock
        && liveFourNewsItems.length > 0
      : latestZonePlacement === "four_news"
        && latestNewsItems.length > 0
        && liveFourNewsItems.length === 4;

  const thematicEditorialBodyBlocks =
    thematicSnapshot
      ? composeThematicPublicEditorialBody(
          thematicSnapshot.pageControls
            .thematicBlockOrder,
          thematicSnapshot.zones,
        )
      : [];

  const physicalZoneById = new Map(
    physicalSnapshot?.zones.map((zone) => [zone.zoneId, zone] as const) ?? [],
  );

  const physicalVisualBlocks = composePublicEditorialColumnRuns(
    physicalSnapshot?.blocks ?? [], (block) => {
      const zone = block.kind === "zone" ? physicalZoneById.get(block.zoneId) : undefined;
      return zone ? { key: zone.zoneId, visualFamily: zone.layoutId,
        publicTitle: zone.publicTitle, publicTitleColor: zone.publicTitleColor, columnGroup: zone.columnGroup, slots: zone.slots } : undefined;
    },
  );
  const showPhysicalVideo = Boolean(physicalSnapshot?.video.active
    && editorialVisibility.showRoundup && (ligaOnly || hasPublishedComplementaryStory));
  const sectionIndex = isManagedByEditorialDesk && physicalSnapshot
    ? liveSectionIndex(physicalVisualBlocks, physicalZoneById, showPhysicalVideo, ligaOnly ? 1 : 4)
    : null;

  const thematicVisualBlocks = composePublicEditorialColumnRuns(
    thematicEditorialBodyBlocks, (block) => block.kind === "zone"
      ? createPublicFlexibleZone({ ...block.zone, items: block.zone.items }) : undefined,
  );

  const physicalLatestCompanionZone =
    physicalLatestDestination?.kind === "zone"
      ? physicalZoneById.get(physicalLatestDestination.zoneId) ?? null
      : null;

  const showPhysicalLatestCompanion =
    Boolean(physicalSnapshot)
    && showBodyLatestBlock
    && physicalLatestCompanionZone !== null;

  const showPhysicalLegacyLatestBlock =
    physicalLatestDestination?.kind === "legacy_incomplete"
    && physicalLatestDestination.storagePlacement === "four_news"
    && latestNewsItems.length > 0;

  const liveEditorialBodyBlocks =
    composeLivePublicEditorialBody(
      context.editorialDeskControl.liveZoneOrder,
    );

  function liveHierarchicalSlotsForGroup(
    group: "six_news" | "five_news_balanced",
  ) {
    const slotKeys = new Set<string>(
      LIVE_MATCHDAY_HIERARCHICAL_LAYOUT_POSITIONS.reduce<string[]>(
        (keys, position) => {
          if (
            position.storage === "hierarchical" &&
            position.group === group
          ) {
            keys.push(position.slotKey);
          }
          return keys;
        },
        [],
      ),
    );

    return liveHierarchicalLayoutSlots.filter((slot) =>
      slotKeys.has(slot.slot_key)
    );
  }

  const liveSixNewsSlots = liveHierarchicalSlotsForGroup("six_news");
  const liveFiveNewsBalancedSlots =
    liveHierarchicalSlotsForGroup("five_news_balanced");

  function renderLivePublicZone(
    zone: PublicMatchdayContext["editorialDeskControl"]["liveZoneOrder"][number],
  ) {
    if (zone === "video") {
      if (
        !editorialVisibility.showRoundup &&
        !hasPublishedComplementaryStory
      ) {
        return null;
      }

      return (
        <PublicMatchdayEditorialSectionFrame kind="video" key={zone} anchor={sectionIndex?.anchors.get("video")}>
          <PublicEditorialLayout
            ariaLabel={roundupVideoHeading}
            ownsSectionBoundary={false}
            scope="matchday"
            showHeadline={false}
            showSideBlock={false}
            showLatestNews={false}
            sideBlock={{ isPublished: false }}
            headline={{ fallbackTitle: "", fallbackSubtitle: "" }}
            belowHeadline={{
              highlightHeading: "",
              highlights: [],
              roundupItems: visibleRoundupItems,
              showRoundupVideo: editorialVisibility.showRoundup,
              roundupHeading: roundupVideoHeading,
              roundupHeadingColor:
                physicalSnapshot
                  ? null
                  : editorial?.roundup_video_heading_color ??
                    belowHeadlineHeadingColor ??
                    null,
              initialRoundupItemId:
                physicalSnapshot
                  ? null
                  : editorial?.complementary_roundup_item_id ?? null,
              matchdayNumber: liveContext.matchday.number,
              complementary: {
                isPublished: hasPublishedComplementaryStory,
                sectionTitle: videoHighlightSectionTitle,
                label: complementaryLabel,
                labelColor: complementaryLabelColor,
                title: complementaryTitle,
                text: complementaryText,
                imageUrl: complementaryImageUrl,
                linkUrl: complementaryLinkUrl,
                inlineMedia: complementMedia
                  ? {
                      kind: complementMedia.kind,
                      embedUrl: complementMedia.embed_url,
                      videoUrl: complementMedia.video_url,
                      posterUrl: complementMedia.poster_url,
                      caption: complementMedia.caption,
                      contentSlug: complementMedia.content_slug,
                      contentType: complementMedia.content_type,
                      title: complementMedia.title
                    }
                  : null
              }
            }}
            latestNews={[]}
          />
        </PublicMatchdayEditorialSectionFrame>
      );
    }

    if (zone === "four_news") {
      if (!showFourNewsLatestLayout) return null;

      return (
        <div className="public-matchday-editorial-region" key={zone}>
          <PublicFourNewsLatestLayout
            items={liveFourNewsItems}
            latestNews={latestNewsItems}
            latestNewsTitle={latestZoneTitle}
            latestNewsTitleColor={latestZoneTitleColor}
          />
        </div>
      );
    }

    if (zone === "six_news") {
      if (liveSixNewsSlots.length !== 6) return null;

      const content = PublicHierarchicalLiveLayouts({
        ariaLabel: "Zona editorial de 6 notícias",
        slots: liveSixNewsSlots,
        matchdayNumber: liveContext.matchday.number,
        beyondMatchdayItems: [],
      });
      if (!content) return null;

      return (
        <PublicMatchdayEditorialSectionFrame kind="zone" key={zone}>
          <div className="public-matchday-hierarchical-region public-matchday-live-hierarchical-region">
            {content}
          </div>
        </PublicMatchdayEditorialSectionFrame>
      );
    }

    if (zone === "five_news_balanced") {
      if (liveFiveNewsBalancedSlots.length !== 5) return null;

      const content = PublicHierarchicalLiveLayouts({
        ariaLabel: "Zona editorial de 5 notícias equilibradas",
        slots: liveFiveNewsBalancedSlots,
        matchdayNumber: liveContext.matchday.number,
        beyondMatchdayItems: [],
      });
      if (!content) return null;

      return (
        <PublicMatchdayEditorialSectionFrame kind="zone" key={zone}>
          <div className="public-matchday-hierarchical-region public-matchday-live-hierarchical-region">
            {content}
          </div>
        </PublicMatchdayEditorialSectionFrame>
      );
    }

    if (liveBeyondMatchdayNews.length !== 5) return null;

    const content = PublicHierarchicalLiveLayouts({
      ariaLabel: "Zona editorial de 5 notícias secundárias",
      slots: [],
      matchdayNumber: liveContext.matchday.number,
      beyondMatchdayItems: liveBeyondMatchdayNews,
    });
    if (!content) return null;

    return (
      <PublicMatchdayEditorialSectionFrame kind="zone" key={zone}>
        <div className="public-matchday-hierarchical-region public-matchday-live-hierarchical-region">
          {content}
        </div>
      </PublicMatchdayEditorialSectionFrame>
    );
  }

  const openingHasNews = visibleHighlights.length > 0
    || editorialVisibility.showHeadline
    || editorialVisibility.showSideBlock
    || (editorialVisibility.showLatestZone && latestNewsItems.length > 0);
  // Other league tabs retain their own season, fixtures and standings. Do
  // not replace an independent edition, an archived round or a future issue.
  const showLeagueStories = !isPortugal && coverLeagues.has(competitionSlug)
    && query.edicao === "liga" && contemporary && currentClubSeason(context.season, new Date(initialNowMs)) && clubTeams.length > 0
    && !isManagedByEditorialDesk && !context.hasPublishedReferenceComposition
    && isGenuineLegacy && !openingHasNews && !editorialVisibility.showImportantNews && !showLogoDiagnostic;
  const showDomesticArchive = ligaOnly && physicalSnapshot && contemporary && !showLogoDiagnostic
    && currentClubSeason(context.season, new Date(initialNowMs));
  const [sideAdvertisement, horizontalAdvertisement, chronicleLinks, matchSummaries, source, domesticArchive] = await Promise.all([
    useHierarchicalReferenceComposition ? PublicSideAdvertisement({}) : Promise.resolve(null),
    publicEditorialUnavailable ? Promise.resolve(null) : PublicHorizontalAdvertisement(),
    linksRead,
    readMatchSummariesForDays([context.matchday.id, ...advertised.flatMap(m =>
      m.status === "finished" && m.announcement?.dayId ? [m.announcement.dayId] : [])]),
    showLeagueStories ? readSupplement(() => readLeagueSource()) : null,
    showDomesticArchive ? readSupplement(() => readLeagueArchive(context.matchday.id)) : null,
  ]);
  const placed = isManagedByEditorialDesk && !usePublishedReferenceComposition && physicalSnapshot
    ? physicalSnapshot.opening.slots : [];
  const calls = announcementCalls(advertised, openingGames, chronicleLinks, placed,
    source?.opening.slots ?? previews?.layout.opening.slots ?? [],
    general || !cups.length ? undefined : new Set(clubTeams.flatMap(team=>team.id ? [team.id] : [])), competitionSlug);
  const promoted = new Set(calls.flatMap(call => call.title && call.href ? [call.href] : []));
  const coverage = openingCoverageLinks(placed, openingGames);
  for (const match of openingGames) {
    if (match.coverage_override === false) delete coverage[match.id];
  }
  for (const call of calls) {
    if (call.href && !call.lineups) coverage[call.id] = call.href;
    else if (!call.onPhoto) coverage[call.id] = "#abertura-jogo-" + call.id;
  }
  const leagueZones = source ? leagueGroups(
    storiesForLeague(source, clubTeams, coverLeagues.get(competitionSlug)!)
      .filter(item => !promoted.has(item.linkUrl)), "Atualidade",
  ) : [];
  const archiveRows = domesticArchive ?? source?.archive;
  const archive = archiveRows ? remainingLeagueStories(
    archiveRows, clubTeams, coverLeagues.get(competitionSlug)!,
    showDomesticArchive && physicalSnapshot ? [
      ...promoted,
      ...(editorialVisibility.showHeadline ? [headlineLinkUrl] : []),
      ...(editorialVisibility.showHighlights ? visibleHighlights.map(item => item.linkUrl) : []),
      ...(editorialVisibility.showSideBlock ? [sideBlockLinkUrl] : []),
      ...(editorialVisibility.showImportantNews ? visibleImportantNewsItems.map(item => item.linkUrl) : []),
      ...(editorialVisibility.showLatestZone || showPhysicalLatestCompanion || showPhysicalLegacyLatestBlock
        ? latestNewsItems.slice(0, 5).map(item => item.linkUrl) : []),
      ...(showPhysicalVideo ? [physicalVideoHighlight?.linkUrl] : []),
      ...physicalSnapshot.zones.flatMap(zone => zone.slots.map(slot => slot.item?.linkUrl)),
    ] : [...promoted, ...leagueZones.flatMap(zone => zone.slots.map(slot => slot.item?.linkUrl))],
  ) : [];
  const reportTitleColor = previews
    ? chronicleHeadlineColor(headlineLinkUrl, context.matchesForMatchday, chronicleLinks)
    : null;
  const hasOpeningCalls = cups.length > 0 || selected.some(m => showLeagueCall(m, initialNowMs));
  const hasPublicEdition = isManagedByEditorialDesk || hasAvailablePublishedReferenceComposition || openingHasNews || hasOpeningCalls || leagueZones.length > 0 || archive.length > 0;
  const editionClass = hasAvailablePublishedReferenceComposition ? editionStyles.historical : editionStyles.edition;
  const historicalLegacyBlockOrder = context.referenceComposition?.hierarchical_block_order == null
    ? null
    : normalizeHistoricalCompositionBlockOrder(context.referenceComposition.hierarchical_block_order);


  const page = (
    <main
      className={hasPublicEdition ? `public-matchday-shell ${editionClass}` : "public-matchday-shell"}
      data-live-edition={isManagedByEditorialDesk || undefined}
      data-liga-edition={ligaOnly || leagueZones.length > 0 || archive.length > 0 || undefined}
      data-public-editorial-authority={publicEditorialAuthority}
    >
      <style>{publicMatchdayStyles}</style>
      {showLogoDiagnostic ? <LogoDiagnosticPanel context={context} /> : null}
      <PublicMatchdayHeader context={context} competitions={publicCompetitionMenuBase} sectionLinks={sectionIndex?.links}
        edition={{ general, round, highlights:editorialVisibility.showLatestZone && editorialVisibility.showSideBlock
          && editorialVisibility.showMainColumn && latestNewsItems.length > 0 }} />
      <div className={`public-league-match-strip-scroll ${styles.matchStrip}`}>
        <PublicMatchStrip
          carouselLayout="fluid-peek"
          coverRound={general ? round : undefined}
          chronicleLinks={chronicleLinks}
          leagueTab={currentTab && !general ? competitionSlug : undefined}
          coverageLinks={coverage}
          currentMatchday={isManagedByEditorialDesk}
          variant="clean"
        />
        {calls.length > 0 && <PublicOtherOpening calls={calls} />}
      </div>
      {publicEditorialUnavailable ? (
        <section
          className="public-matchday-panel"
          aria-label="Composição editorial indisponível"
          data-public-editorial-state={editorialRead.kind}
        >
          <p>
            A composição editorial desta jornada está temporariamente indisponível.
          </p>
        </section>
      ) : useHierarchicalReferenceComposition ? (
        <div className="public-matchday-hierarchical-region">
          {hasValidHierarchicalReferenceComposition ? (
            <>
              <PublicHierarchicalComposition
              blockOrder={
                useHistoricalDynamicZones
                  ? ["opening"]
                  : historicalLegacyBlockOrder
              }
              editorial={hierarchicalEditorial}
              editorialHref={hierarchicalEditorialHref}
              afterOpeningNews={horizontalAdvertisement}
              editorialAfter={sideAdvertisement}
              headlineTitleColor={
                context.referenceComposition?.hierarchical_headline_title_color
                  ? normalizeHistoricalCompositionHeadlineTitleColor(
                      context.referenceComposition.hierarchical_headline_title_color,
                    )
                  : null
              }
              slots={context.hierarchicalCompositionSlots}
              roundupItems={
                useHistoricalDynamicZones
                  ? []
                  : effectiveRoundupItems
              }
              roundupHeading={roundupVideoHeading}
              matchdayNumber={context.matchday.number}
              videoHighlight={
                useHistoricalDynamicZones
                  ? null
                  : hierarchicalVideoHighlight
              }
              beyondMatchdayItems={
                useHistoricalDynamicZones
                  ? []
                  : hierarchicalBeyondMatchdayNews
              }
              zone1Title={context.referenceComposition?.hierarchical_zone_1_title}
              zone2Title={context.referenceComposition?.hierarchical_zone_2_title}
              wrapLegacySection={
                useHistoricalDynamicZones
                  ? undefined
                  : (children, key) => (
                    <PublicMatchdayEditorialSectionFrame kind="zone" key={`historical-legacy-${key}`}>
                      {children}
                    </PublicMatchdayEditorialSectionFrame>
                  )
              }
              wrapVideoSection={
                useHistoricalDynamicZones
                  ? undefined
                  : (children, key) => (
                    <PublicMatchdayEditorialSectionFrame
                      kind="video"
                      key={`historical-legacy-${key}`}
                    >
                      {children}
                    </PublicMatchdayEditorialSectionFrame>
                    )
              }
            />

            {useHistoricalDynamicZones
              ? historicalDynamicVisualBlocks.map((block) => {
                  if (block.kind === "column_run") return <PublicEditorialColumnRunLayout
                    key={block.key} zones={block.zones} publicTitle={block.publicTitle} matchdayNumber={context.matchday.number} />;
                  if (block.kind === "video") {
                    if (effectiveRoundupItems.length === 0) return null;

                    return (
                      <PublicMatchdayEditorialSectionFrame
                        kind="video"
                        key="historical-dynamic-video"
                      >
                        <PublicHierarchicalPosteriorMoments
                          beyondMatchdayItems={[]}
                          matchdayNumber={context.matchday.number}
                          ownsSectionBoundary={false}
                          roundupHeading={roundupVideoHeading}
                          roundupItems={effectiveRoundupItems}
                          videoHighlight={hierarchicalVideoHighlight}
                        />
                      </PublicMatchdayEditorialSectionFrame>
                    );
                  }

                  return (
                    <PublicFlexibleZoneLayout
                      key={block.zone.key}
                      matchdayNumber={context.matchday.number}
                      zone={block.zone}
                    />
                  );
                })
              : null}
            </>
          ) : (
            <section className="public-matchday-panel" aria-label="Composição hierárquica indisponível">
              <p>A composição hierárquica desta jornada está temporariamente indisponível.</p>
            </section>
          )}
        </div>
      ) : (
        <PublicEditorialLayout
          ariaLabel="Capa da jornada"
          liveEdition={isManagedByEditorialDesk && !usePublishedReferenceComposition}
          curatedOpening={!!picks}
          scope="matchday"
          showHeadline={editorialVisibility.showHeadline}
          showSideBlock={editorialVisibility.showSideBlock}
          showLatestNews={editorialVisibility.showLatestZone}
          sideBlock={{
            isPublished: hasPublishedSideBlock,
            label: hasAvailablePublishedReferenceComposition ? sideBlockLabel : null,
            text: sideBlockText,
            labelColor: sideBlockLabelColor,
            title: sidePublication?.title ?? sideBlockTitle,
            composition: sidePublication?.copy,
            titleColor: sideBlockTitleColor,
            author: sideBlockAuthor,
            imageUrl: sideBlockImageUrl,
            score: sideScore,
            linkUrl: sideBlockLinkUrl
          }}
          headline={{
            fusion: headlineFormat(
              context.editorialDeskControl.headlineChoices, physicalHeadline?.sourceId,
              isManagedByEditorialDesk && !usePublishedReferenceComposition,
            ) === "fusion",
            title: headlineTitle,
            subtitle: headlineSummary,
            author: headlineAuthor,
            imageUrl: headlineImageUrl,
            score: openingScore(physicalHeadline),
            liveLabel: physicalHeadline?.label,
            linkUrl: headlineLinkUrl,
            inlineMedia: headlineMedia
              ? {
                  kind: headlineMedia.kind,
                  embedUrl: headlineMedia.embed_url,
                  videoUrl: headlineMedia.video_url,
                  posterUrl: headlineMedia.poster_url,
                  caption: headlineMedia.caption,
                  contentSlug: headlineMedia.content_slug,
                  contentType: headlineMedia.content_type,
                  title: headlineMedia.title
                }
              : null,
            titleColor:
              physicalSnapshot
                ? reportTitleColor ?? physicalSnapshot.settings.headlineTitleColor
                : thematicSnapshot
                  ? thematicSnapshot.pageControls.headlineTitleColor
                  : !referenceHeadline
                    ? publishedHeadline?.title_color ?? null
                    : null,
            fallbackTitle: "",
            fallbackSubtitle: ""
          }}
          belowHeadline={{
            highlightHeading: belowHeadlineHeading,
            highlightHeadingColor: belowHeadlineHeadingColor ?? null,
            highlights: visibleHighlights,
            roundupItems: [],
            showRoundupVideo: false,
            roundupHeading: roundupVideoHeading,
            roundupHeadingColor: physicalSnapshot
              ? null
              : editorial?.roundup_video_heading_color ?? belowHeadlineHeadingColor ?? null,
            initialRoundupItemId: null,
            matchdayNumber: context.matchday.number,
            complementary: {
              isPublished: false
            }
          }}
          latestNews={latestNewsItems}
          latestNewsTitle={latestZoneTitle}
          latestNewsTitleColor={latestZoneTitleColor}
        />
      )}

      {!usePublishedReferenceComposition && physicalSnapshot
        ? renderPublicAdvertisingBoundary(physicalVisualBlocks, (block) => {
            if (block.kind === "column_run") return <PublicEditorialColumnRunLayout
              key={block.key} zones={block.zones} publicTitle={block.publicTitle}
              anchor={sectionIndex?.anchors.get(block.key)} matchdayNumber={context.matchday.number} />;
            if (block.kind === "video") {
              if (!showPhysicalVideo) return null;

              return renderLivePublicZone("video");
            }

            if (block.kind === "latest") {
              if (!showPhysicalLegacyLatestBlock) return null;

              return (
                <div
                  className="public-matchday-editorial-region"
                  data-public-physical-block="latest"
                  key={block.blockId}
                >
                  <PublicLatestOnlyLayout
                    items={latestNewsItems}
                    title={latestZoneTitle}
                    titleColor={latestZoneTitleColor}
                  />
                </div>
              );
            }

            if (
              showPhysicalLatestCompanion
              && physicalLatestDestination?.kind === "zone"
              && physicalLatestDestination.zoneId === block.zoneId
              && physicalLatestCompanionZone
            ) {
              return (
                <PublicLatestCompanionLayout
                  anchor={sectionIndex?.anchors.get(block.zoneId)}
                  zone={{
                    key: physicalLatestCompanionZone.zoneId,
                    visualFamily: physicalLatestCompanionZone.layoutId,
                    publicTitle: physicalLatestCompanionZone.publicTitle,
                    slots: physicalLatestCompanionZone.slots,
                  }}
                  key={block.blockId}
                  matchdayNumber={context.matchday.number}
                  latestNews={latestNewsItems}
                  latestNewsTitle={latestZoneTitle}
                  latestNewsTitleColor={latestZoneTitleColor}
                />
              );
            }

            const zone = physicalZoneById.get(block.zoneId);
            if (!zone) {
              throw new Error("public-matchday-physical-zone-block-unresolved");
            }

            return (
              <PublicFlexibleZoneLayout
                key={block.blockId}
                anchor={sectionIndex?.anchors.get(block.zoneId)}
                matchdayNumber={context.matchday.number}
                zone={{
                  key: zone.zoneId,
                  visualFamily: zone.layoutId,
                  publicTitle: zone.publicTitle,
                  publicTitleColor: zone.publicTitleColor,
                  slots: zone.slots,
                }}
              />
            );
          }, horizontalAdvertisement, openingHasNews)
        : !usePublishedReferenceComposition && thematicSnapshot
          ? renderPublicAdvertisingBoundary(thematicVisualBlocks, (block) => {
            if (block.kind === "column_run") return <PublicEditorialColumnRunLayout
              key={block.key} zones={block.zones} publicTitle={block.publicTitle} matchdayNumber={context.matchday.number} />;
            if (block.kind === "video") {
              if (
                complementaryMode !== "roundup_video"
                || !editorialVisibility.showRoundup
                || !hasPublishedComplementaryStory
              ) {
                return null;
              }

              return renderLivePublicZone("video");
            }

            if (block.kind === "latest") {
              if (!showBodyLatestBlock) {
                return null;
              }

              return (
                <div
                  className="public-matchday-editorial-region"
                  data-public-thematic-block="latest"
                  key="thematic-latest"
                >
                  {showFourNewsLatestLayout ? (
                    <PublicFourNewsLatestLayout
                      items={liveFourNewsItems}
                      latestNews={latestNewsItems}
                      latestNewsTitle={latestZoneTitle}
                      latestNewsTitleColor={latestZoneTitleColor}
                    />
                  ) : (
                    <PublicLatestOnlyLayout
                      items={latestNewsItems}
                      title={latestZoneTitle}
                      titleColor={latestZoneTitleColor}
                    />
                  )}
                </div>
              );
            }

            return (
              <PublicThematicZoneLayout
                key={`thematic-zone-${block.zone.key}`}
                matchdayNumber={context.matchday.number}
                zone={block.zone}
              />
            );
            }, horizontalAdvertisement, openingHasNews)
          : isGenuineLegacy
          && !useHierarchicalReferenceComposition
          ? renderPublicAdvertisingBoundary(liveEditorialBodyBlocks, (block) => {
              if (block.kind === "video") {
                return renderLivePublicZone("video");
              }

              if (block.kind === "latest") {
                return renderLivePublicZone("four_news");
              }

              return renderLivePublicZone(block.zone.key);
            }, horizontalAdvertisement, openingHasNews)
          : null}

      {!publicEditorialUnavailable
      && visibleImportantNewsItems.length > 0 ? (
        <PublicMatchdayEditorialSectionFrame kind="faixa">
          <PublicHorizontalNewsStrip
            items={visibleImportantNewsItems}
            ariaLabel="Faixa horizontal de noticias"
            ownsSectionBoundary={false}
            scope="matchday"
            title={faixaPublicTitle}
          />
        </PublicMatchdayEditorialSectionFrame>
      ) : null}

      {leagueZones.map(zone => (
        <PublicFlexibleZoneLayout key={zone.zoneId} matchdayNumber={context.matchday.number}
          zone={{ key: zone.zoneId, visualFamily: zone.layoutId, publicTitle: zone.publicTitle, slots: zone.slots }} />
      ))}
      {archive.length > 0 && <PublicLeagueArchive items={archive} />}
      <section id="classificacao" aria-labelledby="classification-title classification-round">
        <PublicMatchdayClassification matchday={context.matchday.number} rows={publicClassificationRows} />
      </section>
    </main>
  );
  // Only the original publication can refresh the shared outage snapshot.
  if (!ligaOnly && !publicEditorialUnavailable && !showLogoDiagnostic) {
    const stories = [
      ...(editorialVisibility.showHeadline ? [{ title: headlineTitle, subtitle: headlineSummary, linkUrl: headlineLinkUrl }] : []),
      ...(editorialVisibility.showHighlights ? visibleHighlights : []),
      ...(editorialVisibility.showSideBlock ? [{ title: sidePublication?.title ?? sideBlockTitle, linkUrl: sideBlockLinkUrl }] : []),
      ...(editorialVisibility.showLatestZone ? latestNewsItems : []),
      ...(editorialVisibility.showImportantNews ? importantNewsItems : []),
      ...(physicalSnapshot?.zones.flatMap(zone => zone.slots.flatMap(s => s.item ? [s.item] : [])) ?? []),
    ];
    const edition = makeEdition(path, initialNowMs,
      `${context.competition.name} · ${context.season.label} · Jornada ${context.matchday.number}`,
      stories, context.matchesForMatchday);
    if (edition.stories.length) await saveEdition(edition, isManagedByEditorialDesk && !!context.season.is_current);
    else if (currentPublicReader()?.unavailable) throw new PublicReadFailure();
  }
  return (
    <PublicMatchStripProvider initialNowMs={initialNowMs}
      followReports={previews ? Object.keys(chronicleLinks).filter(id =>
        previews.layout.opening.slots.some(s => s.item?.linkUrl === chronicleLinks[id])) : undefined}
      matches={[...roundMatches.map((match) => ({
        ...match,
        summary: matchSummaries.get(match.id) ?? null,
        chronicleHref: isManagedByEditorialDesk ? (chronicleLinks[match.id] ?? null) : undefined,
      })), ...calendar, ...other.map(match => ({
        ...match, summary:matchSummaries.get(match.id) ?? null,
      }))]}>
      {page}
    </PublicMatchStripProvider>
  );
}
