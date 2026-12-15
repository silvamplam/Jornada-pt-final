// The same live 1+4 zone can fill the page or share a row with Últimas.
export const cleanGridStyles = `
  .public-beyond-matchday[data-clean-grid] {
    container: clean-grid / inline-size;
  }
  [data-clean-grid] .public-beyond-matchday-grid {
    overflow-wrap: anywhere;
  }
  [data-clean-grid] .public-beyond-matchday-grid:where([data-lead-occupied="true"]:not([data-secondary-count="0"])) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  [data-clean-grid] .public-beyond-matchday-secondary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-auto-rows: auto;
    align-content: space-between;
    gap: 28.8px 28px;
  }
  [data-clean-grid] .public-beyond-matchday-secondary-card {
    display: block;
  }
  [data-clean-grid] .public-beyond-matchday-secondary-card .public-beyond-matchday-media {
    aspect-ratio: 16 / 9;
  }
  [data-clean-grid] .public-beyond-matchday-copy {
    display: block;
    padding-top: 13.6px;
  }
  [data-clean-grid] .public-beyond-matchday-secondary-card .public-beyond-matchday-copy {
    padding-top: 11.6px;
  }
  [data-clean-grid] .public-beyond-matchday-label {
    display: block;
    font: 750 11.4px/1.24 "Segoe UI", Arial, sans-serif;
    letter-spacing: .035em;
  }
  [data-clean-grid] .public-beyond-matchday-label span {
    display: inline-block;
    max-width: calc(100% - 1em);
    text-transform: none;
    font-weight: 650;
    line-height: 1;
    letter-spacing: 0;
    border-left: 1px solid #9faab1;
    padding-left: .6em;
    margin-left: .35em;
  }
  [data-clean-grid] .public-beyond-matchday-copy h3 {
    margin: 0;
    color: #11171c;
    font: 700 clamp(17px, 1.58cqi, 18.96px)/1.14 Georgia, "Noto Serif", "Times New Roman", serif;
    letter-spacing: -.02em;
    text-wrap: pretty;
  }
  [data-clean-grid] .public-beyond-matchday-label + h3 { margin-top: .32em; }
  [data-clean-grid] .public-beyond-matchday-lead h3 {
    font-size: clamp(26px, 2.57cqi, 30.8px);
    line-height: 1.09;
    letter-spacing: -.031em;
    text-wrap: balance;
  }
  [data-clean-grid] .public-beyond-matchday-lead .public-beyond-matchday-label + h3 {
    margin-top: .27em;
  }
  [data-clean-grid] h3 .public-beyond-matchday-title {
    color: inherit;
    font: inherit;
    letter-spacing: inherit;
  }
  [data-clean-grid] .public-beyond-matchday-title span { display: inline-block; max-width: 100%; }
  [data-clean-grid] .public-beyond-matchday-subtitle {
    display: block;
    overflow: visible;
    margin-top: 11px;
    font: 400 14.88px/1.44 Arial, Helvetica, sans-serif;
    text-wrap: pretty;
    -webkit-line-clamp: unset;
    line-clamp: unset;
  }

  @container clean-grid (max-width: 1040px) {
    [data-clean-grid] .public-beyond-matchday-grid { gap: 22px; }
    [data-clean-grid] .public-beyond-matchday-secondary-grid { gap: 27px 22px; }
  }
  @container clean-grid (820px < width <= 1040px) or (max-width: 548px) {
    [data-clean-grid] .public-beyond-matchday-secondary-card .public-beyond-matchday-label {
      min-height: 2.65em;
    }
    [data-clean-grid] .public-beyond-matchday-secondary-card .public-beyond-matchday-label span {
      display: block;
      max-width: 100%;
      border: 0;
      margin: 3px 0 0;
      padding: 0;
    }
  }
  @container clean-grid (max-width: 820px) {
    [data-clean-grid] .public-beyond-matchday-grid {
      grid-template-columns: minmax(0, 1fr);
      gap: 31px;
    }
    [data-clean-grid] .public-beyond-matchday-lead .public-beyond-matchday-media { aspect-ratio: 2.05; }
    [data-clean-grid] .public-beyond-matchday-lead h3 { font-size: 30px; }
    [data-clean-grid] .public-beyond-matchday-secondary-card h3 { font-size: 20px; }
    [data-clean-grid] .public-beyond-matchday-subtitle { font-size: 16px; }
  }
  @container clean-grid (max-width: 548px) {
    [data-clean-grid] .public-beyond-matchday-grid { gap: 23px; }
    [data-clean-grid] .public-beyond-matchday-lead .public-beyond-matchday-media { aspect-ratio: 1.68; }
    [data-clean-grid] .public-beyond-matchday-lead .public-beyond-matchday-copy { padding-top: 15.5px; }
    [data-clean-grid] .public-beyond-matchday-lead h3 { font-size: clamp(25px, 7.5cqi, 30px); }
    [data-clean-grid] .public-beyond-matchday-secondary-grid {
      gap: 24px 15px;
      border-top: 1px solid #dce1e4;
      padding-top: 21px;
    }
    [data-clean-grid] .public-beyond-matchday-grid[data-lead-occupied="false"] .public-beyond-matchday-secondary-grid {
      padding-top: 0;
      border: 0;
    }
    [data-clean-grid] .public-beyond-matchday-secondary-card .public-beyond-matchday-label { font-size: 10.5px; }
    [data-clean-grid] .public-beyond-matchday-secondary-card .public-beyond-matchday-media { aspect-ratio: 1.48; }
    [data-clean-grid] .public-beyond-matchday-secondary-card h3 { font-size: clamp(17px, 4.75cqi, 20px); }
  }
  @container clean-grid (max-width: 345px) {
    [data-clean-grid] .public-beyond-matchday-secondary-grid { column-gap: 13px; }
    [data-clean-grid] .public-beyond-matchday-secondary-card .public-beyond-matchday-label { font-size: 10px; }
    [data-clean-grid] .public-beyond-matchday-secondary-card h3 { font-size: 16.5px; }
  }
`;
