import type { HeadlineTone } from "@/lib/live-headline-fusion";
import { fusionMask, headlinePalette, headlineWash } from "./headlinePalette";

// Only the live opening opts in. Shared cards, Home and historical compositions
// retain their existing presentation and editorial fields.
const opening = '.public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-lead-grid[data-live-opening="true"]';
const latestOpening = `${opening}[data-top-columns="3"][data-has-latest="true"][data-has-context="true"]`;
const liveLatest = `[data-live-edition] ${latestOpening}`;
const sharedHeading = ".public-opening-highlights-title";
const liveWithLabel = `${liveLatest}:has(> ${sharedHeading})`;
const margemNews = `${liveWithLabel} > .public-matchday-news`;
const margemSide = `${liveWithLabel} > .public-side-editorial-block`;
const margemTrio = `${liveWithLabel} .public-below-headline-highlights[data-highlight-count="3"]`;
const photoLead = ".public-cover-headline:has(> .public-editorial-main-image > img)";
const paperPhoto = `${liveLatest} ${photoLead}`;
const paperCopy = `${paperPhoto} > .public-cover-headline-copy`;
const fusionLead = '[data-headline-format="fusion"]';
const fusionHighlights = `${liveWithLabel}:has(> .public-matchday-main-column > .public-matchday-editorial${fusionLead})`;
// Both formats share their geometry. Their palettes must never match the same
// article, even if a later section on the page emits the opening styles again.
const paperOnly = `${liveLatest} .public-matchday-editorial:not(${fusionLead}) > ${photoLead}`;
const paperOnlyCopy = `${paperOnly} > .public-cover-headline-copy`;
const fusion = `[data-live-edition] ${opening} > .public-matchday-main-column > .public-matchday-editorial${fusionLead} > ${photoLead}`;
const fusionCopy = `${fusion} > .public-cover-headline-copy`;
const balancedOpening = `${opening}[data-top-columns="2"][data-has-latest="false"][data-has-context="true"]`;
const photoOpening = `${balancedOpening}:has(.public-editorial-main-image > img):has(> .public-side-editorial-block .public-side-editorial-image)`;
const photoOpeningWithHighlights = `${photoOpening}:has(.public-below-headline-highlights)`;
const photoTrioColumn = '.public-matchday-main-column:has(> .public-matchday-editorial .public-editorial-main-image > img):has(> .public-below-headline-highlights[data-highlight-count="3"])';

export const publicLiveOpeningStyles = `
  @font-face {
    font-family: "Jornada Ultimas";
    src: url("/brand/fonts/DejaVuSans-Bold-ultimas.woff") format("woff");
    font-weight: 800;
    font-display: swap;
    size-adjust: 96%;
  }

  ${opening} .public-below-headline-highlights .public-cover-story-strip {
    gap: 28px;
  }

  ${opening} .public-below-headline-highlights .public-cover-story {
    grid-template-rows: auto auto;
    gap: 12px;
    align-content: start;
  }

  ${opening} .public-below-headline-highlights .public-cover-story strong {
    font-size: 17px;
    line-height: 1.25;
  }

  ${opening} a.public-side-editorial-inner {
    color: inherit;
    text-decoration: none;
  }

  ${opening} a.public-side-editorial-inner:is(:hover, :focus-visible) strong {
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 3px;
  }

  ${opening} a.public-side-editorial-inner:focus-visible {
    outline: 2px solid #164f72;
    outline-offset: 3px;
  }

  @media (min-width: 841px) {
    /* Reuse the space released by the three summaries inside the original
       opening footprint; long headlines can still grow naturally. */
    ${balancedOpening} {
      --opening-photo-height: 312px;
      grid-template-columns: minmax(0, 1fr) 260px;
      column-gap: 32px;
    }

    ${balancedOpening} .public-matchday-main-column {
      gap: 32px;
    }

    ${balancedOpening} .public-cover-headline {
      grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.08fr);
      gap: 28px;
      min-height: 415px;
      padding-bottom: 24px;
    }

    ${balancedOpening} .public-cover-headline-copy,
    ${balancedOpening} .public-cover-headline-copy-link {
      gap: 14px;
    }

    ${balancedOpening} .public-cover-headline p {
      display: block;
      -webkit-line-clamp: unset;
      line-height: 1.5;
    }

    ${balancedOpening} .public-editorial-main-image {
      height: var(--opening-photo-height);
      max-height: none;
    }

    ${balancedOpening} > .public-side-editorial-block {
      padding-left: 0;
      grid-template-rows: minmax(0, 1fr);
      align-content: stretch;
    }

    ${balancedOpening} > .public-side-editorial-block .public-side-editorial-inner:has(> .public-side-editorial-image) {
      height: auto;
      min-height: 0;
      align-self: stretch;
      grid-template-rows: minmax(0, 1fr) auto;
      align-content: stretch;
      gap: 14px;
    }

    ${balancedOpening} > .public-side-editorial-block .public-side-editorial-inner:has(> .public-side-editorial-image) > .public-side-editorial-image {
      height: 100%;
      min-height: 0;
      aspect-ratio: auto;
    }

    /* Put the roundup's bottom padding outside both columns. The last line
       of the side story now shares the bottom edge of the tallest title. */
    ${photoOpeningWithHighlights} {
      margin-bottom: 14px;
    }

    ${photoOpeningWithHighlights} .public-below-headline-highlights {
      padding-bottom: 0;
    }

    /* The original image dimensions must not enlarge the grid row. */
    ${photoOpeningWithHighlights} > .public-side-editorial-block .public-side-editorial-image {
      contain: size;
    }
  }

  @media (min-width: 1181px) {
    ${balancedOpening} {
      --opening-column-gap: 48px;
      grid-template-columns: minmax(0, 1fr) 310px;
      column-gap: var(--opening-column-gap);
    }

    ${balancedOpening} .public-cover-headline {
      grid-template-columns: minmax(0, 0.76fr) minmax(0, 1.24fr);
      gap: 32px;
      min-height: 348px;
      padding-bottom: 16px;
    }

    ${balancedOpening} .public-matchday-main-column {
      gap: 24px;
    }

    /* At 1200px the copy keeps 307px and the centre photograph gets 538px. */
    ${photoOpening} {
      grid-template-columns: minmax(0, 1fr) 275px;
    }

    ${photoOpening} .public-cover-headline {
      grid-template-columns: minmax(0, 35%) minmax(0, 1fr);
    }

    ${photoOpening} > .public-side-editorial-block .public-side-editorial-inner {
      grid-template-rows: var(--opening-photo-height) auto;
      align-content: start;
    }

    ${photoOpeningWithHighlights} > .public-side-editorial-block .public-side-editorial-inner {
      grid-template-rows: minmax(var(--opening-photo-height), 1fr) auto;
    }
  }

  @media (min-width: 1201px) {
    ${photoOpeningWithHighlights} {
      margin-bottom: 16px;
    }
  }


  /* Same 40px heading at 125% for both formats. Long editorial titles
     can still wrap and move both columns together. */
  ${liveLatest} > ${sharedHeading} {
    display: flex;
    position: relative;
    align-items: center;
    box-sizing: border-box;
    min-height: 32px;
    margin: 0;
    padding: 1.6px 0 0;
    border: 0;
    border-bottom: 1px solid #10263840;
    background: none;
    color: #102a40;
    font: 700 calc(21px / 1.25)/1.15 "Jornada Papel Titulo", Georgia, serif;
    letter-spacing: -.043em;
    text-transform: none;
    overflow-wrap: anywhere;
  }

  ${liveLatest} > ${sharedHeading}::after {
    content: "";
    position: absolute;
    inset: auto auto -1px 0;
    width: 36px;
    border-bottom: 2px solid #113950;
  }

  /* Only the displayed Fusão lead opts in. Paint behind the shared title
     and both columns, leaving the photograph and text fully opaque. */
  ${fusionHighlights} {
    --highlights-end: var(--edition-bleed, 16px);
    --highlights-start: var(--highlights-end);
    position: relative;
    isolation: isolate;
  }

  ${fusionHighlights} > ${sharedHeading} {
    margin-inline: calc(-1 * var(--highlights-start)) calc(-1 * var(--highlights-end));
    padding: 0 16px;
    border: 0;
    background: rgb(5 35 64 / 85%);
    color: #fff;
    font: 700 18px/1.12 "Jornada Papel Texto", Arial, sans-serif;
    letter-spacing: -.02em;
  }

  ${fusionHighlights} > ${sharedHeading}::after {
    content: none;
  }

  ${fusionHighlights}::before {
    content: "";
    position: absolute;
    grid-area: heading-start / heading-start / context-end / context-end;
    inset: 0 calc(-1 * var(--highlights-end)) 0 calc(-1 * var(--highlights-start));
    z-index: -1;
    pointer-events: none;
    opacity: .12;
    background: linear-gradient(to bottom,
      rgb(20 30 42), rgb(20 30 42 / .94) 27%, rgb(20 30 42 / .65) 55%,
      rgb(20 30 42 / .20) 79%, rgb(20 30 42 / 0) 96%);
  }

  /* The opening with both Últimas and a side story is independent of the
     existing two-column opening and of the four-story companion zones. */
  @media (min-width: 761px) {
    ${latestOpening} > .public-matchday-news {
      contain: size;
      display: grid;
      grid-template-rows: auto minmax(0, 1fr);
      min-height: 0;
      height: auto;
      max-height: none;
      align-self: stretch;
      align-content: stretch;
      gap: 13px;
      padding: 0;
      border: 0;
    }

    ${latestOpening} > .public-matchday-news:not(:has(> h3)) {
      grid-template-rows: minmax(0, 1fr);
    }

    ${latestOpening} > .public-matchday-news > .public-opening-latest-title {
      display: flex;
      align-items: center;
      justify-self: start;
      box-sizing: border-box;
      width: min(100%, calc(95px / 1.25));
      height: calc(33px / 1.25);
      /* Trim 2px above and below at 125%, preserving the text and list positions. */
      margin: -2.4px 0 11.8px -4.8px;
      padding: 0 7.2px;
      font-family: "Jornada Ultimas", Arial, Helvetica, sans-serif;
      font-size: 13.5px;
      background: linear-gradient(rgb(2 23 48 / 85%) 0 0) center / 100% calc(29px / 1.25) no-repeat;
      color: #fff;
    }

    ${latestOpening} > .public-matchday-news .public-news-list {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      row-gap: 14px;
      min-height: 0;
      min-width: 0;
      max-height: none;
      overflow: auto;
    }

    ${latestOpening} .public-news-list .public-news-item {
      display: block;
      margin: 0;
      padding: 0;
      border: 0;
      flex: none;
    }

    /* Let five complete rows set a minimum only when the titles wrap.
       Use the existing editorial height for the normal case. */
    ${latestOpening} > .public-matchday-news:has(> .public-opening-latest-title) {
      contain: none;
      min-height: min-content;
      grid-template-rows: auto minmax(min-content, 1fr);
    }

    ${latestOpening} > .public-matchday-news > .public-opening-latest-title + .public-news-list {
      margin-top: calc(-19px / 1.25);
      row-gap: 8px;
      min-height: min-content;
      overflow: visible;
    }

    ${latestOpening} > .public-matchday-news > .public-opening-latest-title + .public-news-list .public-news-copy {
      gap: 2px;
    }

    ${latestOpening} .public-news-copy {
      gap: 4px;
      overflow-wrap: anywhere;
      text-wrap: pretty;
    }

    ${latestOpening} .public-news-meta {
      line-height: 1.3;
    }

    ${latestOpening} .public-news-title {
      font-size: 16px;
      line-height: 1.23;
    }

    ${latestOpening} .public-matchday-editorial {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      align-content: stretch;
      align-items: stretch;
    }

    ${latestOpening} .public-cover-headline:has(.public-cover-headline-copy):has(.public-editorial-main-image) {
      grid-template-columns: minmax(0, 40%) minmax(0, 1fr);
      grid-template-rows: 1fr;
      grid-template-areas: "copy media";
      align-items: stretch;
      gap: 23px;
      min-height: 0;
      padding: 0;
    }

    ${latestOpening} .public-cover-headline-copy {
      --opening-title-leading: 1.13;
      gap: 14px;
      align-self: stretch;
      align-content: start;
    }

    ${latestOpening} .public-cover-headline :is(h1, h2) {
      font-size: clamp(24px, 2.38vw, 29px);
      line-height: var(--opening-title-leading);
      letter-spacing: -0.023em;
      text-wrap: pretty;
    }

    ${latestOpening} .public-cover-headline p,
    ${latestOpening} .public-side-editorial-copy p {
      display: block;
      -webkit-line-clamp: unset;
      overflow: visible;
      text-wrap: pretty;
    }

    ${latestOpening} .public-cover-headline p {
      margin: 0;
      font-size: clamp(14px, 1.28vw, 15.5px);
      line-height: 1.54;
    }

    ${latestOpening} .public-editorial-main-image:has(> img) {
      align-self: stretch;
      min-height: 0;
      height: auto;
      contain: size;
      max-height: none;
      aspect-ratio: auto;
    }

    ${latestOpening} .public-below-headline-highlights {
      padding-bottom: 0;
    }

    ${latestOpening} .public-below-headline-highlights[data-highlight-count="3"] .public-cover-story-strip {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: clamp(18px, 1.95vw, 26px);
      align-items: start;
    }

    ${latestOpening} .public-below-headline-highlights .public-cover-story {
      grid-template-columns: minmax(0, 1fr);
      gap: 13px;
    }

    ${latestOpening} .public-below-headline-highlights .public-highlight-image {
      aspect-ratio: 16 / 9;
    }

    ${latestOpening} .public-below-headline-highlights .public-cover-story strong {
      font-size: clamp(14.5px, 1.3vw, 16px);
      line-height: 1.34;
      letter-spacing: -0.012em;
      text-wrap: balance;
    }

    ${latestOpening} > .public-side-editorial-block {
      height: auto;
      min-height: 0;
      padding: 0;
      border: 0;
      align-self: stretch;
      align-items: stretch;
    }

    ${latestOpening} > .public-side-editorial-block .public-side-editorial-inner {
      grid-template-columns: minmax(0, 1fr);
      min-height: 0;
      height: auto;
      gap: 14px;
    }

    ${latestOpening} .public-side-editorial-copy {
      gap: 9px;
    }

    ${latestOpening} .public-side-editorial-copy strong {
      text-wrap: balance;
      font-size: clamp(15px, 1.34vw, 17px);
      letter-spacing: -0.01em;
      line-height: 1.22;
    }

    ${latestOpening} .public-side-editorial-copy p {
      font-size: 13px;
      line-height: 1.48;
    }

    ${liveWithLabel} {
      --filete-gap: 16px;
      row-gap: 0;
    }

    ${liveWithLabel} > ${sharedHeading} {
      grid-area: heading !important;
    }

    ${liveWithLabel} > .public-matchday-main-column {
      grid-area: main !important;
    }

    ${margemNews} {
      grid-area: latest !important;
      margin-block-start: var(--filete-gap);
      contain: none;
      min-height: min-content;
      grid-template-rows: minmax(min-content, 1fr);
    }

    ${margemNews} > .public-news-list {
      min-height: min-content;
      overflow: visible;
      border-image: none;
      gap: 14px;
    }

    ${margemSide} {
      grid-area: context !important;
      margin-block-start: var(--filete-gap);
    }
  }

  @media (min-width: 1051px) {
    ${latestOpening} {
      grid-template-columns: minmax(0, 1fr) clamp(196px, 18.3vw, 224px) clamp(178px, 16.9vw, 207px);
      --opening-column-gap: clamp(22px, 2.1vw, 28px);
      column-gap: var(--opening-column-gap);
      align-items: stretch;
      margin-bottom: 16px;
    }

    ${latestOpening} .public-matchday-main-column:has(.public-matchday-editorial) {
      align-content: stretch;
      grid-template-rows: minmax(270px, 1fr) auto;
      align-self: stretch;
      row-gap: 30px;
    }

    ${latestOpening} > .public-matchday-news:has(> .public-opening-latest-title) {
      position: relative;
      top: calc(10px / 1.25);
    }

    ${liveWithLabel} {
      grid-template-areas: "main heading heading" "main latest context";
      grid-template-rows: auto 1fr;
    }

    ${fusionHighlights} {
      --highlights-start: calc(var(--opening-column-gap) / 2);
    }

  }

  @media (min-width: 761px) {
    /* Both formats share the same crop and keep the live score above it. */
    ${paperPhoto} {
      grid-template-columns: minmax(0, 43.7%) minmax(0, 1fr);
      column-gap: 0;
      border-bottom: 0;
    }

    /* Let the edition paper run uninterrupted under the headline. */
    ${paperPhoto}::before {
      content: none;
    }

    /* Papel, live three-column photo lead only. The edition shell already
       supplies the 20px left margin at the 125% reference scale. */
    ${paperOnly} {
      --paper-strength: 1;
      border-radius: 4px;
      background: linear-gradient(166deg, rgb(246 244 238 / var(--paper-strength)), rgb(235 231 222 / var(--paper-strength)) 88%);
      background-clip: padding-box;
    }
    ${paperOnlyCopy} > :is(h1, h2) { color: #101d2a; }
    ${paperOnlyCopy} > .public-headline-author { color: #34485b; }
    ${paperOnlyCopy} > p { color: #24394b; }

    ${paperPhoto} > .public-editorial-main-image {
      background: transparent;
      border-radius: 0 4px 4px 0;
    }

    /* The score is a sibling of the photo. Fade only the photo, so the
       board can appear and disappear without changing the composition. */
    ${paperPhoto} > .public-editorial-main-image > img {
      --paper-fade: min(55%, 166px);
      --paper-mask: ${fusionMask};
      -webkit-mask-image: var(--paper-mask);
      mask-image: var(--paper-mask);
    }

    /* At 125% the first line starts 30px below the photo's top edge.
       Keep the 4:3 photo height until the copy needs more room, leaving
       at least 25px below the last line. */
    ${paperCopy} {
      --opening-title-size: clamp(24px, 2.38vw, 28px);
      --opening-title-top: calc(30px / 1.25);
      --paper-start: max(0px, var(--opening-title-top) - var(--opening-ink-offset, 5px));
      box-sizing: border-box;
      translate: none;
      z-index: 2;
      inline-size: min(49.25cqw, calc(439px / 1.25));
      padding-inline-start: min(3.6cqw, calc(32px / 1.25));
      min-block-size: calc((60cqw - 23px) * .75);
      padding-block: var(--paper-start) calc(25px / 1.25);
      grid-template-columns: minmax(0, 1fr);
      align-content: start;
      text-rendering: geometricPrecision;
      row-gap: 11px;
      overflow-wrap: anywhere;
      font-family: "Jornada Papel Texto", Arial, sans-serif;
    }

    ${paperCopy} > :is(h1, h2) {
      margin: 0;
      font-family: "Jornada Papel Titulo", Georgia, serif;
      font-size: var(--opening-title-size);
      font-weight: 700;
      letter-spacing: -.034em;
      line-height: 1.127;
      text-wrap: pretty;
      max-width: 11em;
    }

    ${paperCopy} > .public-headline-author {
      font-size: 11.6px;
      line-height: 14.4px;
      font-weight: 700;
      letter-spacing: -.013em;
    }

    ${paperCopy} > p {
      max-width: 19.2em;
      font-size: clamp(14px, 1.24vw, 14.8px);
      line-height: 1.5;
      letter-spacing: -.015em;
    }

  }

  @media (min-width: 1051px) {
    ${latestOpening} > .public-side-editorial-block {
      grid-template-rows: minmax(0, 1fr);
      align-content: stretch;
    }

    ${latestOpening} > .public-side-editorial-block .public-side-editorial-inner:has(> .public-side-editorial-image) {
      align-self: stretch;
      grid-template-rows: minmax(152px, 1fr) auto;
      align-content: stretch;
    }

    ${latestOpening} > .public-side-editorial-block .public-side-editorial-image {
      height: auto;
      min-height: 0;
      aspect-ratio: auto;
      contain: size;
      align-self: stretch;
    }

    ${latestOpening} .public-news-title {
      font-size: clamp(14px, 1.26vw, 15.7px);
      letter-spacing: -0.006em;
    }

    /* Margem typography and paper stay local to the live three-column opening. */
    ${liveWithLabel} {
      --margem-title: "Jornada Papel Titulo", Georgia, serif;
      --margem-text: "Jornada Papel Texto", Arial, sans-serif;
      --margem-rule: linear-gradient(90deg, rgb(50 66 81 / 23%), rgb(50 66 81 / 8.5%));
      --margem-paper: .25;
      --margem-wash: calc(.42 * var(--margem-paper));
    }

    ${margemNews} {
      font-family: var(--margem-text);
    }

    ${margemNews} > .public-news-list {
      gap: 0;
    }

    /* Distribute spare space equally on either side of each hairline.
       Content sets the minimum height even when the titles wrap. */
    ${margemNews} .public-news-list > .public-news-item {
      display: flex;
      flex-direction: column;
      justify-content: center;
      flex: 1 0 auto;
      position: relative;
      padding-block: 14px;
    }

    ${margemNews} .public-news-list > .public-news-item:first-child {
      flex-grow: .5;
      padding-top: 0;
      justify-content: start;
    }

    ${margemNews} .public-news-list > .public-news-item:last-child:not(:only-child) {
      flex-grow: .5;
      padding-bottom: 0;
      justify-content: end;
    }

    ${margemNews} .public-news-item + .public-news-item::before {
      content: "";
      position: absolute;
      inset: 0 0 auto;
      height: 1px;
      background: var(--margem-rule);
    }

    ${margemNews} > .public-news-list .public-news-copy {
      gap: 4.8px;
    }

    ${margemNews} .public-news-meta {
      --news-clock-width: 31px;
      --news-label-gap: 8px;
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      column-gap: var(--news-label-gap);
      min-inline-size: 0;
      overflow: hidden;
      font: 400 10.9px/1.32 var(--margem-text);
      letter-spacing: -.015em;
      color: #284058;
      text-transform: none;
    }

    ${margemNews} .public-news-meta time {
      display: inline;
      flex: none;
      min-inline-size: var(--news-clock-width);
      font-size: 11.6px;
      font-weight: 700;
      letter-spacing: -.018em;
      color: #9c1a31;
      font-variant-numeric: tabular-nums;
      margin: 0;
    }

    ${margemNews} .public-news-meta time::after {
      content: none;
    }

    /* Let the subject wrap beside the clock and section as a single item.
       On a fresh line the dot falls outside the left edge of the label. */
    ${margemNews} .public-news-context {
      display: contents;
      color: #496073;
    }

    ${margemNews} .public-news-context > span {
      flex: 0 1 max-content;
      min-inline-size: 0;
      max-inline-size: 100%;
      overflow-wrap: anywhere;
    }

    ${margemNews} .public-news-context > span:first-child {
      font-weight: 700;
      color: #284058;
    }

    ${margemNews} time + .public-news-context > span:first-child {
      max-inline-size: calc(100% - var(--news-clock-width) - var(--news-label-gap));
    }

    ${margemNews} .public-news-context > span + span::before {
      inset-inline-start: calc(var(--news-label-gap) / -2);
      transform: translateX(-50%);
      color: #86919a;
    }

    ${margemNews} .public-news-normal-case {
      text-transform: lowercase;
    }

    ${margemNews} .public-news-title {
      font: 400 clamp(14px, 1.26vw, 15.2px)/1.32 "Jornada Margem", Georgia, serif;
      color: #101f2a;
      letter-spacing: -.02em;
      text-wrap: pretty;
    }

    /* Keep a definite upper bound on the portrait, independent of the
       length of the five headlines. Scale the frame down on narrow desktops. */
    ${margemSide} {
      --side-frame-height: clamp(264px, 25.47vw, calc(390px / 1.25));
      align-self: start;
      font-family: var(--margem-text);
    }

    /* Keep at least 8 reference pixels between a lifted photo and the rule.
       Preserve the editor's frame height for composed stories. */
    ${margemSide}:has(.public-side-editorial-image > img:only-child) {
      --side-auto-lift: 1;
      --side-min-gap: 6.4px;
      margin-block-start: max(var(--side-min-gap), calc(var(--filete-gap) + var(--side-top-adjust, 0px) - var(--side-lift, 0px)));
      --side-frame-height: clamp(196px, 18.55vw, 213px);
    }

    /* Measure against the three stories, never against a row stretched by
       the very copy being measured. */
    ${liveWithLabel}:has(> .public-side-editorial-block .public-side-editorial-image > img:only-child) > .public-matchday-main-column:has(.public-editorial-main-image > img) {
      align-self: start;
    }

    ${margemSide}[data-side-composed]:has(.public-side-editorial-image > img:only-child) .public-side-editorial-inner:has(> .public-side-editorial-image) {
      grid-template-rows: calc(var(--side-frame-height) * var(--side-scale)) auto;
    }

    ${margemSide} .public-side-editorial-inner:has(> .public-side-editorial-image) {
      grid-template-rows: var(--side-frame-height) auto;
      gap: calc(16px / 1.25);
      align-content: start;
      border-radius: 4px;
      background: none;
    }

    ${margemSide} .public-side-editorial-image {
      border-radius: 4px;
    }

    /* Override the shared inline crop only for a plain portrait. Match
       scores and other media keep their own framing. */
    ${margemSide} .public-side-editorial-image > img:only-child {
      height: 100%;
      object-position: 37% center !important;
      transform-origin: 50% 15%;
      transform: translateY(calc(-10px / 1.25)) scale(1.205);
    }

    ${margemSide} .public-side-editorial-copy {
      padding-inline: 1.6px;
      gap: 8.8px;
      overflow-wrap: anywhere;
    }

    ${margemSide} .public-side-editorial-copy strong {
      font: 700 clamp(15px, 1.42vw, 17.2px)/1.215 var(--margem-title);
      letter-spacing: -.042em;
      color: #101e2b;
      text-wrap: balance;
    }

    ${margemSide} .public-side-editorial-copy small {
      display: flex;
      align-items: center;
      gap: 7.2px;
      color: #384c60;
      font: 700 10.6px/1.35 var(--margem-text);
      letter-spacing: -.01em;
      margin-top: 3.2px;
    }

    ${margemSide} .public-side-editorial-copy small::after {
      content: "";
      height: 1px;
      flex: 1;
      background: linear-gradient(90deg, rgb(53 68 79 / 23%), transparent);
    }

    ${margemSide} .public-side-editorial-copy p {
      font: 400 13px/1.51 var(--margem-text);
      letter-spacing: -.016em;
      color: #33485b;
    }

    ${margemTrio} .public-cover-story-strip {
      gap: 21px;
    }

    ${margemTrio} .public-cover-story {
      gap: 10px;
      border-radius: 4px;
      background: linear-gradient(rgb(237 232 221 / var(--margem-wash)),
        rgb(241 237 229 / var(--margem-wash)) 58%, rgb(246 243 237 / calc(.8 * var(--margem-wash))) 81%, transparent);
    }

    ${margemTrio} .public-highlight-image {
      border-radius: 4px;
    }

    ${margemTrio} .public-cover-story strong {
      font: 700 clamp(14.5px, 1.3vw, 16px)/1.27 var(--margem-title);
      letter-spacing: -.032em;
      color: #101d2a;
      text-wrap: balance;
      overflow-wrap: anywhere;
    }

    @media (hover: hover) and (prefers-reduced-motion: no-preference) {
      ${margemTrio} .public-highlight-image > img:only-child {
        transition: transform .55s cubic-bezier(.15, .55, .3, 1);
      }

      ${margemTrio} a:hover .public-highlight-image > img:only-child {
        transform: scale(1.03);
      }
    }

    ${margemTrio} a:hover strong,
    ${margemSide} a:hover strong,
    ${margemNews} :is(a, button).public-news-title:hover {
      color: #164f72;
    }
  }

  @media (min-width: 761px) and (max-width: 1050px) {
    /* The base layout resets grid-area on each child with !important. */
    ${latestOpening} {
      grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
      grid-template-areas: "main main" "latest context";
      gap: 26px 30px;
    }

    ${liveWithLabel} {
      grid-template-areas: "main main" "heading heading" "latest context";
      row-gap: 0;
    }

    ${fusionHighlights}::before {
      inset-block-start: 20px;
    }

    ${liveWithLabel} > ${sharedHeading} {
      margin-block-start: 20px;
    }

    ${latestOpening} > .public-matchday-main-column {
      grid-area: main !important;
      gap: 22px;
    }

    ${latestOpening} > .public-matchday-news {
      grid-area: latest !important;
    }

    ${latestOpening} > .public-side-editorial-block {
      grid-area: context !important;
    }

    ${latestOpening} .public-side-editorial-inner:has(> .public-side-editorial-image) {
      grid-template-rows: auto auto;
      gap: 12px;
    }

    ${latestOpening} > .public-side-editorial-block .public-side-editorial-image {
      aspect-ratio: 1.72;
    }

    ${latestOpening} .public-cover-headline:has(.public-cover-headline-copy):has(.public-editorial-main-image) {
      min-height: 242px;
      grid-template-columns: minmax(0, 43.7%) minmax(0, 1fr);
      gap: 0;
    }

    ${latestOpening} .public-cover-headline :is(h1, h2) {
      font-size: 26px;
    }

    ${latestOpening} .public-cover-headline p {
      font-size: 15px;
      line-height: 1.45;
    }

    ${latestOpening} .public-below-headline-highlights .public-cover-story strong {
      font-size: 16px;
      line-height: 1.32;
    }

    ${latestOpening} .public-side-editorial-copy strong {
      font-size: 18px;
    }

    ${latestOpening} .public-side-editorial-copy p {
      font-size: 14px;
      line-height: 1.43;
    }
  }

  @media (min-width: 761px) {
    /* Keep the same rhythm on both sides of the lead. */
    .public-league-match-strip-scroll + ${opening} > ${photoTrioColumn} {
      row-gap: var(--edition-opening-inset, 24px);
    }

    .public-league-match-strip-scroll + ${opening} > ${photoTrioColumn} .public-cover-headline {
      padding-bottom: 0;
    }

    /* The two-column layout otherwise reserves up to 103px below the photo. */
    .public-league-match-strip-scroll + ${balancedOpening} > ${photoTrioColumn} .public-cover-headline {
      min-height: 0;
    }
  }

  @media (max-width: 760px) {
    ${fusionHighlights} {
      --highlights-end: 12px;
    }

    ${fusionHighlights}::before {
      grid-area: 2 / 1 / auto / -1;
    }

    ${liveWithLabel}:has(> ${sharedHeading} + [data-public-latest-news]:not([data-live-goals]):not([data-opening-picks]))::before {
      content: none;
    }

    ${liveWithLabel} > ${sharedHeading} {
      margin-block-end: -16px;
    }

    ${liveWithLabel} > ${sharedHeading}:has(+ [data-public-latest-news]:not([data-live-goals]):not([data-opening-picks])) {
      display: none;
    }

    ${margemNews} {
      border-top: 0;
      padding-top: 0;
    }

    /* The lead photograph and its optional scoreboard stay together. */
    ${opening} {
      row-gap: 24px;
    }

    ${opening} .public-matchday-main-column {
      gap: 19px;
    }

    ${paperPhoto} {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas: "media" "copy";
      gap: 0;
      min-height: 0;
      border: 0;
      padding: 0;
    }

    ${paperOnly} {
      border-radius: 4px;
      background: linear-gradient(166deg, #f6f4ee, #ebe7de 88%);
    }

    ${paperPhoto} > .public-editorial-main-image {
      width: 100%;
      height: auto;
      max-height: none;
      aspect-ratio: 16 / 9;
      border-radius: 4px 4px 0 0;
    }

    ${paperCopy} {
      gap: 8px;
      padding: 16px 16px 20px;
      font-family: "Jornada Papel Texto", Arial, sans-serif;
      overflow-wrap: anywhere;
    }

    ${paperCopy} > :is(h1, h2) {
      font: 700 clamp(21px, 7vw, 28px)/1.12 "Jornada Papel Titulo", Georgia, serif;
      letter-spacing: -.034em;
      text-wrap: pretty;
    }

    ${paperCopy} > p {
      font-size: 14.4px;
      line-height: 1.5;
      display: block;
      overflow: visible;
    }

    ${opening} .public-below-headline-highlights .public-cover-story-strip {
      gap: 14px;
    }

    ${opening} .public-below-headline-highlights .public-cover-story {
      gap: 10px;
      padding-bottom: 14px;
    }

    ${opening} .public-below-headline-highlights .public-cover-story:last-child {
      padding-bottom: 0;
    }

    ${opening} .public-below-headline-highlights .public-cover-story strong {
      font: 700 clamp(15px, 3.8vw, 19px)/1.23 "Jornada Papel Titulo", Georgia, serif;
      letter-spacing: -.035em;
    }

    /* A score needs the full image width. Only simple stories use thumbnails. */
    ${margemTrio} .public-cover-story:has(> .public-highlight-image > img:only-child):has(> strong:last-child) {
      grid-template-columns: 36% minmax(0, 1fr);
      grid-template-rows: auto;
      gap: 13px;
    }

    ${margemTrio} .public-highlight-image:has(> img:only-child) {
      aspect-ratio: 1.52;
      height: auto;
      border-radius: 4px;
    }

    ${opening} > .public-side-editorial-block .public-side-editorial-image {
      aspect-ratio: 4 / 5;
    }

    ${opening} > .public-side-editorial-block .public-side-editorial-inner {
      gap: 14px;
    }
  }

`;

export const publicHeadlineFusionStyles = `
  /* Opt-in on this photograph only. The score is a separate, unmasked layer.
     Keep the original desktop measurements and measured first baseline. */
  ${(["black", "benfica", "sporting", "porto"] as HeadlineTone[]).map(value => `
    ${fusionLead}:has(.public-cover-headline-copy > [data-headline-tone="${value}"]) {
      --fusion-wash: ${headlineWash(value)};
      --fusion-author: ${headlinePalette[value].byline};
    }`).join("")}

  ${fusion} {
    background: var(--fusion-wash, ${headlineWash("black")});
    background-clip: padding-box;
    border-radius: 4px;
    padding: 0;
  }
  ${fusion}::before { content: none; }
  ${fusion} > .public-editorial-main-image { background: transparent; }
  ${fusionCopy} {
    font-family: "Jornada Papel Texto", Arial, sans-serif;
    overflow-wrap: anywhere;
    gap: 11px;
  }
  /* LiveHeadline may set an inline colour when the result changes. */
  ${fusionCopy} > :is(h1, h2) {
    margin: 0;
    color: #fffdfa !important;
    font-family: "Jornada Papel Titulo", Georgia, serif;
    letter-spacing: -.034em;
    line-height: 1.127;
    text-wrap: pretty;
  }
  ${fusionCopy} > .public-headline-author { color: var(--fusion-author, #ced1d6); }
  ${fusionCopy} > p { margin: 0; color: #fff8f6; }

  @media (min-width: 761px) {
    ${fusion} > .public-editorial-main-image {
      height: auto;
      max-height: none;
      aspect-ratio: auto;
      align-self: stretch;
      contain: size;
    }
    ${fusion} > .public-editorial-main-image > img {
      --paper-fade: min(55%, 166px);
      --paper-mask: ${fusionMask};
      -webkit-mask-image: var(--paper-mask);
      mask-image: var(--paper-mask);
    }
    ${fusionCopy} {
      padding-inline-start: min(3.6cqw, calc(32px / 1.25));
      padding-block: var(--paper-start, 22px) 20px;
    }
  }

  @media (max-width: 760px) {
    ${fusion} {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas: "media" "copy";
      gap: 0;
      min-height: 0;
    }
    ${fusionCopy} { padding: 16px 16px 20px; }
    ${fusionCopy} > :is(h1, h2) { font-size: clamp(23px, 6.4vw, 29px); }
    ${fusionCopy} > p {
      display: block;
      overflow: visible;
      line-height: 1.5;
    }
    ${fusion} > .public-editorial-main-image {
      border-radius: 4px 4px 0 0;
      height: auto;
      aspect-ratio: 16 / 9;
      max-height: none;
    }
    ${fusion} > .public-editorial-main-image > img {
      --vertical-mask: linear-gradient(to top, transparent, rgb(0 0 0 / 50%) 10%, black 23%);
      -webkit-mask-image: var(--vertical-mask);
      mask-image: var(--vertical-mask);
    }
  }
`;
