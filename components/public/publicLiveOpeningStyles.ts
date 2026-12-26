// Only the live opening opts in. Shared cards, Home and historical compositions
// retain their existing presentation and editorial fields.
const opening = '.public-editorial-layout-panel[data-editorial-scope="matchday"] .public-matchday-lead-grid[data-live-opening="true"]';
const latestOpening = `${opening}[data-top-columns="3"][data-has-latest="true"][data-has-context="true"]`;
const liveLatest = `[data-live-edition] ${latestOpening}`;
const liveWithLabel = `${liveLatest}:has(> .public-matchday-news > .public-opening-latest-title)`;
const latestPhoto = `${liveLatest} .public-cover-headline:has(> .public-editorial-main-image > img)`;
const scorePhotoCopy = `${latestPhoto}:has(> .public-editorial-main-image > [data-match-score]) > .public-cover-headline-copy`;
const paperPhoto = `${liveLatest} .public-cover-headline:has(> .public-editorial-main-image > img:only-child)`;
const paperCopy = `${paperPhoto} > .public-cover-headline-copy`;
const openingStrip = `[data-live-edition] .public-league-match-strip-scroll:has(+ ${latestOpening} > .public-matchday-news > .public-opening-latest-title)`;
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
  }

  @media (min-width: 1051px) {
    ${latestOpening} {
      grid-template-columns: minmax(0, 1fr) clamp(196px, 18.3vw, 224px) clamp(178px, 16.9vw, 207px);
      column-gap: clamp(22px, 2.1vw, 28px);
      align-items: stretch;
      margin-bottom: 16px;
    }

    ${latestOpening} .public-matchday-main-column:has(.public-matchday-editorial) {
      align-content: stretch;
      grid-template-rows: minmax(270px, 1fr) auto;
      align-self: stretch;
      row-gap: 30px;
    }

    /* The reference is at 125%. Add 4px from the crests down, keeping
       the schedule fixed and the whole strip, including its links, intact. */
    ${openingStrip} {
      --opening-drop: calc(4px / 1.25);
      padding-block-start: var(--opening-drop);
    }

    ${openingStrip} .public-matchday-scoreboard-panel[data-visual-variant="clean"]::before {
      inset-block-start: calc(-1 * var(--opening-drop));
      height: calc(var(--edition-strip-fill) + var(--opening-drop));
      background: var(--edition-strip-paper);
    }

    ${openingStrip} [data-public-match-schedule] {
      translate: 0 calc(-1 * var(--opening-drop));
    }

    ${latestOpening} > .public-matchday-news:has(> .public-opening-latest-title) {
      position: relative;
      top: calc(10px / 1.25);
    }

    /* At 125% the unshifted grid starts 51px below the TV logos. Keep the
       strip fixed and use its existing clear space for the three starts. */
    ${liveWithLabel} {
      --opening-grid-top: calc(51px / 1.25);
      --opening-side-drop: calc(78px / 1.25 - var(--opening-grid-top));
      /* The first time moves down 15px. Reserve that space for all five
         stories out of the existing 16 CSS px below the grid. */
      --opening-list-drop: calc(15px / 1.25);
      margin-block-end: calc(16px - var(--opening-list-drop));
    }

    /* Move the lead and its three supporting stories as a unit. */
    ${liveWithLabel} > .public-matchday-main-column {
      --opening-lead-offset: calc(33px / 1.25 - var(--opening-grid-top));
      margin-block: var(--opening-lead-offset) calc(var(--opening-list-drop) - var(--opening-lead-offset));
    }

    ${liveWithLabel} > .public-matchday-news {
      top: auto;
      margin-block-start: calc(53px / 1.25 - var(--opening-grid-top));
      /* The time has 5px of whitespace above the digits in its line box. */
      row-gap: calc((22px - 5px) / 1.25);
    }

    ${liveLatest} > .public-matchday-news > .public-opening-latest-title {
      height: calc(29px / 1.25);
      margin-block: 0;
      background: #173249;
    }

    ${liveLatest} > .public-matchday-news > .public-opening-latest-title + .public-news-list {
      margin-top: 0;
    }

    /* Keep the side title and the photo's original framing. The existing
       image wrapper clips only the bottom of the photograph. */
    ${liveWithLabel} > .public-side-editorial-block {
      margin-block: var(--opening-side-drop) var(--opening-list-drop);
    }

    ${liveWithLabel} > .public-side-editorial-block .public-side-editorial-image > img {
      height: calc(100% + var(--opening-side-drop));
    }

    /* Let the edition paper run uninterrupted under the headline. */
    ${latestPhoto}::before {
      content: none;
    }

    /* Keep the existing placement when a match has a scoreboard. The ruler
       uses the 1500px reference capture of the 1200 CSS px edition. */
    ${scorePhotoCopy} {
      --opening-title-size: clamp(24px, 2.38vw, 28px);
      --opening-line: calc(var(--opening-title-size) * var(--opening-title-leading));
      --opening-copy-top: calc(12px / 1.25);
      min-block-size: calc((60cqw - 23px) * 0.75);
      align-content: start;
      padding-block: var(--opening-line);
    }

    /* Keep the byline and summary in place when adjusting only the title. */
    ${scorePhotoCopy} > * {
      position: relative;
      inset-block-start: calc(-1 * var(--opening-line));
      transform: translateY(calc(var(--opening-title-top, var(--opening-copy-top)) - var(--opening-ink-offset, 5px)));
    }

    /* Borrow 8px from the gap for the title alone. */
    ${scorePhotoCopy} > :is(h1, h2) {
      --opening-title-top: calc(16px / 1.25);
      margin: 0;
      width: calc(100% + 8px);
      max-width: none;
      font-size: var(--opening-title-size);
      text-wrap: balance;
      overflow-wrap: anywhere;
    }

    /* Papel, live three-column photo lead only. The edition shell already
       supplies the 20px left margin at the 125% reference scale. */
    ${paperPhoto} {
      --paper-strength: 0.86;
      --paper-opacity: calc(.71 + .29 * var(--paper-strength));
      border-radius: 6px;
      background:
        linear-gradient(rgb(248 245 237 / var(--paper-opacity)), rgb(237 232 221 / calc(.985 * var(--paper-opacity)))),
        linear-gradient(#101010, #635448);
      background-clip: padding-box;
    }

    ${paperPhoto} > .public-editorial-main-image {
      background: transparent;
    }

    /* Fade only the photograph. The mask scales down with the media track.
       A scoreboard or player keeps its own treatment. */
    ${paperPhoto} > .public-editorial-main-image > img {
      --paper-fade: min(50.2%, calc(254px / 1.25));
      --paper-mask: linear-gradient(to right,
        transparent,
        rgb(0 0 0 / 1.6%) calc(.125 * var(--paper-fade)),
        rgb(0 0 0 / 10.4%) calc(.25 * var(--paper-fade)),
        rgb(0 0 0 / 27.5%) calc(.375 * var(--paper-fade)),
        rgb(0 0 0 / 50%) calc(.5 * var(--paper-fade)),
        rgb(0 0 0 / 72.5%) calc(.625 * var(--paper-fade)),
        rgb(0 0 0 / 89.6%) calc(.75 * var(--paper-fade)),
        rgb(0 0 0 / 98.4%) calc(.875 * var(--paper-fade)),
        black var(--paper-fade));
      -webkit-mask-image: var(--paper-mask);
      mask-image: var(--paper-mask);
    }

    /* Extend the copy into the quiet start of the fade without narrowing
       the media track. Let longer headlines grow the row naturally. */
    ${paperCopy} {
      --opening-title-size: clamp(24px, 2.38vw, 28px);
      box-sizing: border-box;
      z-index: 2;
      inline-size: min(49.25cqw, calc(439px / 1.25));
      padding-inline-start: min(3.6cqw, calc(32px / 1.25));
      min-block-size: calc((60cqw - 23px) * .75);
      padding-block: calc(var(--opening-title-size) * 1.13 + 8.4px);
      grid-template-columns: minmax(0, 1fr);
      align-content: center;
      text-rendering: geometricPrecision;
      row-gap: 9.6px;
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
      color: #101d2a;
      text-wrap: pretty;
      max-width: 11em;
    }

    ${paperCopy} > .public-headline-author {
      font-size: 11.6px;
      line-height: 14.4px;
      font-weight: 700;
      letter-spacing: -.013em;
      color: #34485b;
    }

    ${paperCopy} > p {
      max-width: 19.2em;
      font-size: clamp(14px, 1.24vw, 14.8px);
      line-height: 1.5;
      letter-spacing: -.015em;
      color: #24394b;
    }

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
  }

  @media (min-width: 761px) and (max-width: 1050px) {
    /* The base layout resets grid-area on each child with !important. */
    ${latestOpening} {
      grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
      grid-template-areas: "main main" "latest context";
      gap: 26px 30px;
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
      grid-template-columns: minmax(0, 39%) minmax(0, 1fr);
      gap: 22px;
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
    /* Match the space above the photo. The extra pixel and the transparent
       headline border give the three images 2px more breathing room. */
    .public-league-match-strip-scroll + ${opening} > ${photoTrioColumn} {
      row-gap: calc(var(--edition-opening-inset, 31px) + 1px);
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
    /* Keep the existing reading order and landscape highlight images. The
       side story gets the portrait framing used by the desktop composition. */
    ${opening} {
      row-gap: 32px;
    }

    ${opening} .public-matchday-main-column {
      gap: 32px;
    }

    ${opening} .public-cover-headline {
      gap: 28px;
      padding-bottom: 28px;
    }

    ${opening} .public-cover-headline-copy,
    ${opening} .public-cover-headline-copy-link {
      gap: 16px;
    }

    ${opening} .public-cover-headline p {
      line-height: 1.6;
    }

    ${opening} .public-below-headline-highlights .public-cover-story-strip {
      gap: 32px;
    }

    ${opening} .public-below-headline-highlights .public-cover-story {
      gap: 14px;
      padding-bottom: 32px;
    }

    ${opening} .public-below-headline-highlights .public-cover-story:last-child {
      padding-bottom: 0;
    }

    ${opening} .public-below-headline-highlights .public-cover-story strong {
      font-size: 21px;
    }

    ${opening} > .public-side-editorial-block .public-side-editorial-image {
      aspect-ratio: 4 / 5;
    }

    ${opening} > .public-side-editorial-block .public-side-editorial-inner {
      gap: 14px;
    }
  }
`;
