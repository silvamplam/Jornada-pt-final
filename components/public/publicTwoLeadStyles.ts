// Live five_news_balanced can also sit beside Últimas. Size it to its own column.
export const twoLeadStyles = `
  .public-hierarchical-live-layouts[data-two-leads] { width: 100%; }
  [data-two-leads] .composition-interpretive-other-games {
    container: two-leads / inline-size;
  }
  .composition-two-leads-grid {
    --two-leads-rule: #dce1e4;
    display: grid;
    grid-template-columns: repeat(12, minmax(0, 1fr));
    column-gap: 28px;
    overflow-wrap: anywhere;
  }
  .composition-two-leads-left, .composition-two-leads-compact-column {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
  .composition-two-leads-left {
    grid-column: span 7;
    grid-template-rows: auto minmax(35.2px, 1fr) auto;
  }
  .composition-two-leads-compact-column {
    grid-column: span 5;
    grid-template-rows: auto minmax(35.2px, 1fr) auto minmax(35.2px, 1fr) auto;
  }
  /* Let the entries set the height. The rules divide the remaining space equally. */
  .composition-two-leads-left::before,
  .composition-two-leads-compact-column::before,
  .composition-two-leads-compact-column::after {
    content: "";
    grid-area: 2 / 1;
    height: 1px;
    background: var(--two-leads-rule);
    align-self: center;
  }
  .composition-two-leads-compact-column::after { grid-row: 4; }
  .composition-two-leads-left:has(> article:empty)::before,
  .composition-two-leads-compact-column:has(> :is(:first-child, :nth-child(2)):empty)::before,
  .composition-two-leads-compact-column:has(> :is(:nth-child(2), :last-child):empty)::after { visibility: hidden; }

  .composition-two-leads-grid :is(article, .composition-interpretive-copy) { min-width: 0; }
  .composition-two-leads-grid .composition-interpretive-media-link { display: block; min-width: 0; }
  .composition-two-leads-grid .composition-interpretive-label {
    display: block;
    color: #526174;
    font: 750 11.4px/1.24 "Segoe UI", Arial, sans-serif;
    letter-spacing: .035em;
    text-transform: uppercase;
  }
  .composition-two-leads-grid .composition-interpretive-label span {
    display: inline-block;
    max-width: calc(100% - 1em);
    text-transform: none;
    font-weight: 650;
    letter-spacing: 0;
    border-left: 1px solid #9faab1;
    padding-left: .6em;
    margin-left: .35em;
    line-height: 1;
  }
  .composition-two-leads-grid .composition-interpretive-title {
    margin: 0;
    padding: 0;
    font: 700 clamp(17px, 1.615cqi, 19.36px)/1.14 Georgia, "Noto Serif", "Times New Roman", serif;
    color: #11171c;
    letter-spacing: -.02em;
    text-wrap: pretty;
  }
  .composition-two-leads-grid .composition-interpretive-title :is(a, span) { letter-spacing: inherit; }
  .composition-two-leads-grid .composition-interpretive-title span { display: inline-block; max-width: 100%; }
  .composition-two-leads-grid .composition-interpretive-label + .composition-interpretive-title { margin-top: .32em; }
  .composition-two-leads-left .composition-interpretive-subtitle {
    display: block;
    overflow: visible;
    margin: 11px 0 0;
    color: #526174;
    font: 400 14.88px/1.44 Arial, Helvetica, sans-serif;
    text-wrap: pretty;
  }
  .composition-two-leads-left .composition-interpretive-subtitle:empty { display: none; }
  .composition-two-leads-featured .composition-interpretive-media { aspect-ratio: 860 / 286; }
  .composition-two-leads-featured .composition-interpretive-copy { padding-top: 13.6px; }
  .composition-two-leads-featured .composition-interpretive-title {
    font-size: clamp(26px, 2.57cqi, 30.8px);
    line-height: 1.09;
    letter-spacing: -.031em;
    text-wrap: balance;
  }
  .composition-two-leads-featured .composition-interpretive-label + .composition-interpretive-title { margin-top: .27em; }
  .composition-two-leads-second-featured, .composition-two-leads-compact {
    display: grid;
    grid-template-columns: 43% minmax(0, 1fr);
    column-gap: 17.6px;
    align-items: center;
  }
  .composition-two-leads-second-featured {
    grid-template-columns: 34% minmax(0, 1fr);
    column-gap: 19.2px;
  }
  .composition-two-leads-second-featured .composition-interpretive-media { aspect-ratio: 1.61; }
  .composition-two-leads-compact .composition-interpretive-media { aspect-ratio: 1.43; }
  .composition-two-leads-second-featured .composition-interpretive-title {
    font-size: clamp(18px, 1.75cqi, 20.96px);
    text-wrap: balance;
  }
  .composition-two-leads-second-featured .composition-interpretive-subtitle {
    margin-top: .68em;
    font-size: 13.2px;
    line-height: 1.4;
  }

  @container two-leads (max-width: 1040px) {
    .composition-two-leads-grid { column-gap: 22px; }
    .composition-two-leads-featured .composition-interpretive-media { aspect-ratio: 2.45; }
    .composition-two-leads-second-featured, .composition-two-leads-compact { column-gap: 14px; }
    .composition-two-leads-second-featured .composition-interpretive-media { aspect-ratio: 1.4; }
    .composition-two-leads-compact .composition-interpretive-media { aspect-ratio: 1.15; }
    .composition-two-leads-compact .composition-interpretive-label span {
      display: block;
      margin: 3px 0 0;
      padding: 0;
      border: none;
    }
  }
  @container two-leads (max-width: 820px) {
    .composition-two-leads-grid { row-gap: 34px; }
    .composition-two-leads-left, .composition-two-leads-compact-column {
      grid-column: 1 / -1;
      grid-template-rows: auto;
      column-gap: 21px;
    }
    .composition-two-leads-left { grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); }
    .composition-two-leads-compact-column {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      position: relative;
    }
    .composition-two-leads-left::before, .composition-two-leads-compact-column::after { content: none; }
    .composition-two-leads-compact-column::before { position: absolute; grid-area: auto; inset: -17px 0 auto; }
    .composition-two-leads-second-featured, .composition-two-leads-compact { display: block; }
    .composition-two-leads-featured .composition-interpretive-media { aspect-ratio: 2.15; }
    .composition-two-leads-grid :is(.composition-two-leads-second-featured, .composition-two-leads-compact) .composition-interpretive-media { aspect-ratio: 16 / 9; }
    .composition-two-leads-grid .composition-interpretive-copy { padding-top: 12px; }
    .composition-two-leads-compact .composition-interpretive-label { min-height: 2.68em; }
    .composition-two-leads-second-featured .composition-interpretive-subtitle { font-size: 14px; }
  }
  @container two-leads (max-width: 548px) {
    .composition-two-leads-grid, .composition-two-leads-left, .composition-two-leads-compact-column { display: block; }
    .composition-two-leads-compact-column::before { content: none; }
    .composition-two-leads-grid article:empty { display: none; }
    .composition-two-leads-featured .composition-interpretive-title { font-size: clamp(24px, 7.4cqi, 30px); text-wrap: pretty; }
    .composition-two-leads-featured .composition-interpretive-copy { padding-top: 15px; }
    .composition-two-leads-featured .composition-interpretive-subtitle { font-size: 16px; }
    .composition-two-leads-second-featured .composition-interpretive-subtitle { display: none; }
    .composition-two-leads-second-featured, .composition-two-leads-compact {
      display: grid;
      grid-template-columns: 34% minmax(0, 1fr);
      margin-top: 18px;
      padding-top: 18px;
      border-top: 1px solid var(--two-leads-rule);
    }
    .composition-two-leads-grid :is(.composition-two-leads-second-featured, .composition-two-leads-compact) .composition-interpretive-media { aspect-ratio: 1.15; }
    .composition-two-leads-grid :is(.composition-two-leads-second-featured, .composition-two-leads-compact) .composition-interpretive-copy { padding-top: 0; }
    .composition-two-leads-grid :is(.composition-two-leads-second-featured, .composition-two-leads-compact) .composition-interpretive-title { font-size: 18px; text-wrap: pretty; }
    .composition-two-leads-grid .composition-interpretive-label { min-height: 0; font-size: 11px; }
    .composition-two-leads-second-featured .composition-interpretive-label span {
      display: block;
      margin: 3px 0 0;
      padding: 0;
      border: none;
    }
  }
`;
