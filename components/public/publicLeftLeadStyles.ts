// The same section can have the full page width or share it with Últimas.
export const leftLeadStyles = `
  .composition-interpretive-analysis[data-left-lead] {
    width: 100%;
    container: left-lead / inline-size;
  }
  .composition-left-lead-grid {
    --lead-line: #dce1e4;
    display: grid;
    grid-template-columns: repeat(12, minmax(0, 1fr));
    gap: 28px;
    overflow-wrap: anywhere;
  }
  .composition-left-lead-grid :is(article, .composition-interpretive-copy) { min-width: 0; }
  .composition-left-lead-grid .composition-interpretive-media-link { display: block; min-width: 0; }
  .composition-left-lead-grid .composition-interpretive-label {
    display: block;
    color: #526174;
    font: 750 11.4px/1.24 "Segoe UI", Arial, sans-serif;
    text-transform: uppercase;
    letter-spacing: .035em;
    margin-bottom: 6px;
  }
  .composition-left-lead-grid .composition-interpretive-label span {
    display: inline-block;
    border-left: 1px solid #9faab1;
    padding-left: .6em;
    margin-left: .6em;
    font-weight: 650;
    line-height: 1;
    letter-spacing: 0;
    text-transform: none;
  }
  .composition-left-lead-grid .composition-interpretive-title {
    padding: 0;
    font: 700 clamp(16px, 1.51cqi, 18px)/1.14 Georgia, "Noto Serif", "Times New Roman", serif;
    letter-spacing: -.02em;
    text-wrap: balance;
  }
  .composition-left-lead-grid .composition-interpretive-title :is(a, span) { letter-spacing: inherit; }
  .composition-left-lead-main .composition-interpretive-title span { display: inline-block; max-width: 100%; }
  .composition-left-lead-main { grid-column: span 5; }
  .composition-left-lead-main .composition-interpretive-media { aspect-ratio: 1.92; }
  .composition-left-lead-main .composition-interpretive-copy { padding-top: 14.4px; }
  .composition-left-lead-main .composition-interpretive-label { margin-bottom: 8px; }
  .composition-left-lead-main .composition-interpretive-title {
    font-size: clamp(26px, 2.57cqi, 30.8px);
    letter-spacing: -.031em;
    line-height: 1.09;
    text-wrap: pretty;
  }
  .composition-left-lead-main .composition-interpretive-subtitle {
    display: block;
    margin-top: 12px;
    color: #526174;
    font: 400 15px/1.47 Arial, Helvetica, sans-serif;
    text-wrap: pretty;
    overflow: visible;
  }
  .composition-left-lead-center, .composition-left-lead-side {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
  .composition-left-lead-center {
    grid-column: span 4;
    grid-template-rows: auto minmax(28px, 1fr) auto minmax(28px, 1fr) auto;
  }
  .composition-left-lead-side {
    grid-column: span 3;
    grid-template-rows: auto minmax(27px, 1fr) auto;
  }
  /* The dividers sit midway in the available space, even with unequal headlines. */
  .composition-left-lead-center::before, .composition-left-lead-center::after,
  .composition-left-lead-side::before {
    content: "";
    grid-area: 2 / 1;
    align-self: center;
    height: 1px;
    background: var(--lead-line);
  }
  .composition-left-lead-center::after { grid-row: 4; }
  .composition-left-lead-center:has(> :is(:first-child, :nth-child(2)):empty)::before,
  .composition-left-lead-center:has(> :is(:nth-child(2), :last-child):empty)::after,
  .composition-left-lead-side:has(> article:empty)::before { visibility: hidden; }
  .composition-left-lead-medium {
    display: grid;
    grid-template-columns: 39% minmax(0, 1fr);
    gap: 15px;
    align-items: center;
  }
  .composition-left-lead-medium .composition-interpretive-media { aspect-ratio: 4 / 3; }
  .composition-left-lead-side-item .composition-interpretive-media { aspect-ratio: 2.43; }
  .composition-left-lead-side-item .composition-interpretive-copy { padding-top: 11px; }

  @container left-lead (max-width: 948px) {
    .composition-left-lead-grid { gap: 36px 22px; }
    .composition-left-lead-main, .composition-left-lead-center { grid-column: span 6; }
    .composition-left-lead-main .composition-interpretive-media { aspect-ratio: 1.82; }
    .composition-left-lead-medium { grid-template-columns: 35% minmax(0, 1fr); gap: 12px; }
    .composition-left-lead-side {
      grid-column: 1 / -1;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      grid-template-rows: auto;
      gap: 22px;
      position: relative;
    }
    .composition-left-lead-side::before {
      grid-area: auto;
      position: absolute;
      inset: -18px 0 auto;
    }
  }
  @container left-lead (max-width: 548px) {
    .composition-left-lead-grid { display: block; }
    .composition-left-lead-main .composition-interpretive-media { aspect-ratio: 1.98; }
    .composition-left-lead-main .composition-interpretive-title { font-size: clamp(23px, 7.4cqi, 28px); }
    .composition-left-lead-main .composition-interpretive-subtitle { font-size: 16px; }
    .composition-left-lead-center, .composition-left-lead-side { display: block; }
    .composition-left-lead-center::before, .composition-left-lead-center::after,
    .composition-left-lead-side::before { content: none; }
    .composition-left-lead-medium, .composition-left-lead-side-item {
      display: grid;
      grid-template-columns: 32% minmax(0, 1fr);
      align-items: center;
      gap: 14px;
      margin-top: 18px;
      padding-top: 18px;
      border-top: 1px solid var(--lead-line);
    }
    .composition-left-lead-grid article:empty { display: none; }
    .composition-left-lead-grid .composition-interpretive-label { font-size: 11px; }
    .composition-left-lead-grid :is(.composition-left-lead-medium, .composition-left-lead-side-item) .composition-interpretive-title { font-size: 18px; }
    .composition-left-lead-side-item .composition-interpretive-media { aspect-ratio: 1.25; }
    .composition-left-lead-side-item .composition-interpretive-copy { padding-top: 0; }
    .composition-left-lead-side-item .composition-interpretive-label span {
      display: block;
      margin: 3px 0 0;
      padding: 0;
      border: none;
    }
  }
`;
