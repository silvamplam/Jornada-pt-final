import assert from "node:assert/strict";
import test from "node:test";

import {
  isGenericAgendaTvChannel,
  ligaPortugalMatchUrl,
  ligaPortugalSeasonCode,
  parseLigaPortugalMatchHtml,
  parseOndeBolaAgendaHtml,
  portugalLocalFromUtcInstant,
} from "./matchday-agenda-tv-sources";

function ligaPortugalHtml(input: Readonly<{
  home: string;
  away: string;
  instant: string;
  visibleTime?: string;
  visibleDate?: string;
}>) {
  const nuxtData = JSON.stringify([
    null,
    {
      matchDate: 2,
      fixtureDate: 2,
      homeTeam: 3,
      awayTeam: 5,
    },
    input.instant,
    { name: 4 },
    input.home,
    { name: 6 },
    input.away,
  ]);

  return `
    <html>
      <head><title>Liga Portugal - ${input.home} - ${input.away}</title></head>
      <body>
        <main class="match_header">
          <div class="container-date">${input.visibleDate ?? "dom. 13 set"}</div>
          <div class="match-item-row-score">${input.visibleTime ?? "16h00"}</div>
          <div class="game-channel"><img alt="SportTV" /></div>
        </main>
        <script id="__NUXT_DATA__" type="application/json">${nuxtData}</script>
      </body>
    </html>
  `;
}

test("Liga Portugal usa URL estável por época, jornada e índice", () => {
  assert.equal(
    ligaPortugalSeasonCode("2026/27"),
    "20262027",
  );
  assert.equal(
    ligaPortugalMatchUrl({
      seasonLabel: "2026/27",
      matchdayNumber: 5,
      matchIndex: 6,
    }),
    "https://www.ligaportugal.pt/match/20262027/ligaportugalbetclic/5/6",
  );
});

test("Liga Portugal usa o instante UTC explícito e converte para Portugal", () => {
  const row = parseLigaPortugalMatchHtml(
    ligaPortugalHtml({
      home: "FC Porto",
      away: "Moreirense FC",
      instant: "2026-09-04T19:15:00Z",
      visibleTime: "19h15",
      visibleDate: "sex. 04 set",
    }),
    {
      sourceUrl: "https://www.ligaportugal.pt/match/20262027/ligaportugalbetclic/5/6",
      seasonStartsOn: "2026-07-01",
    },
  );

  assert.deepEqual(row, {
    home: "FC Porto",
    away: "Moreirense FC",
    date: "2026-09-04",
    time: "20:15",
    channel: "SportTV",
    sourceUrl: "https://www.ligaportugal.pt/match/20262027/ligaportugalbetclic/5/6",
  });
});

test("Liga Portugal falha em segurança sem instante explícito inequívoco", () => {
  const row = parseLigaPortugalMatchHtml(
    `
      <html>
        <head><title>Liga Portugal - FC Porto - Moreirense FC</title></head>
        <body>
          <div class="container-date">sex. 04 set</div>
          <div class="match-item-row-score">20h15</div>
        </body>
      </html>
    `,
    {
      sourceUrl: "https://www.ligaportugal.pt/teste",
      seasonStartsOn: "2026-07-01",
    },
  );

  assert.equal(row, null);
});

test("UTC para Europe/Lisbon respeita verão, inverno e mudança de data", () => {
  assert.deepEqual(
    portugalLocalFromUtcInstant("2026-09-13T17:00:00Z"),
    { date: "2026-09-13", time: "18:00" },
  );
  assert.deepEqual(
    portugalLocalFromUtcInstant("2027-01-10T17:00:00Z"),
    { date: "2027-01-10", time: "17:00" },
  );
  assert.deepEqual(
    portugalLocalFromUtcInstant("2026-09-13T23:30:00Z"),
    { date: "2026-09-14", time: "00:30" },
  );
});

test("Jornada 06 converte Arouca e Benfica das 17:00 UTC para 18:00 Portugal", () => {
  const sourceUrl = "https://www.ligaportugal.pt/teste";
  const input = {
    sourceUrl,
    seasonStartsOn: "2026-07-01",
  };
  const arouca = parseLigaPortugalMatchHtml(
    ligaPortugalHtml({
      home: "FC Arouca",
      away: "Santa Clara",
      instant: "2026-09-13T17:00:00Z",
    }),
    input,
  );
  const benfica = parseLigaPortugalMatchHtml(
    ligaPortugalHtml({
      home: "SL Benfica",
      away: "Gil Vicente FC",
      instant: "2026-09-13T17:00:00Z",
    }),
    input,
  );

  assert.equal(arouca?.date, "2026-09-13");
  assert.equal(arouca?.time, "18:00");
  assert.equal(benfica?.date, "2026-09-13");
  assert.equal(benfica?.time, "18:00");
});

test("OndeBola lê apenas a jornada pedida e conserva o canal exato", () => {
  const rows = parseOndeBolaAgendaHtml(
    `
      <table>
        <tr>
          <th>Data</th><th>Hora</th><th>Equipas Jogo</th><th>Canal</th>
        </tr>
        <tr>
          <td>Sex 4 Set</td>
          <td>20:15 hoje</td>
          <td>FC Porto - Moreirense FC<br>Liga Portugal, J5</td>
          <td><a>Sport.Tv1</a></td>
        </tr>
        <tr>
          <td>Qua 9 Set</td>
          <td>20:15</td>
          <td>Moreirense FC - Benfica<br>Liga Portugal, Jorn.3</td>
          <td><a>TVI</a></td>
        </tr>
      </table>
    `,
    {
      sourceUrl: "https://ondebola.com/",
      seasonStartsOn: "2026-07-01",
      matchdayNumber: 5,
    },
  );

  assert.deepEqual(rows, [{
    home: "FC Porto",
    away: "Moreirense FC",
    date: "2026-09-04",
    time: "20:15",
    channel: "Sport.Tv1",
    sourceUrl: "https://ondebola.com/",
  }]);
  assert.equal(rows[0]?.time, "20:15");
});

test("operador genérico não substitui um canal numerado mais preciso", () => {
  assert.equal(isGenericAgendaTvChannel("SportTV"), true);
  assert.equal(isGenericAgendaTvChannel("Sport TV 1"), false);
  assert.equal(isGenericAgendaTvChannel("BTV"), false);
});


function sportingMaritimoFixtureHtml(instants: readonly string[], visibleDate = "sex. 04 dez") {
  const data = instants.map((instant) => ({
    matchDate: instant,
    fixtureDate: instant,
    homeTeam: { name: "Sporting CP" },
    awayTeam: { name: "Marítimo M." },
  }));
  return '<html><head><title>Liga Portugal - Sporting CP - Marítimo M.</title></head>'
    + '<body><main class="match_header"><div class="container-date">' + visibleDate + '</div>'
    + '<div class="match-item-row-score">20h15</div><div class="game-channel"><img alt="SportTV"></div></main>'
    + '<script id="__NUXT_DATA__" type="application/json">' + JSON.stringify(data) + '</script></body></html>';
}

const sportingMaritimoInput = {
  sourceUrl: "https://www.ligaportugal.pt/match/20262027/ligaportugalbetclic/13/9",
  seasonStartsOn: "2026-07-01",
};

test("J13: distingue Sporting–Marítimo da Liga de um encontro anterior da Taça", () => {
  const row = parseLigaPortugalMatchHtml(sportingMaritimoFixtureHtml([
    "2026-10-27T20:15:00Z", "2026-12-04T20:15:00Z",
  ]), sportingMaritimoInput);
  assert.deepEqual(row, {
    home: "Sporting CP", away: "Marítimo M.",
    date: "2026-12-04", time: "20:15", channel: "SportTV",
    sourceUrl: sportingMaritimoInput.sourceUrl,
  });
});

test("não inventa um horário se houver dois instantes diferentes no dia da ficha", () => {
  assert.equal(parseLigaPortugalMatchHtml(sportingMaritimoFixtureHtml([
    "2026-10-27T20:15:00Z", "2026-12-04T20:15:00Z", "2026-12-04T21:15:00Z",
  ]), sportingMaritimoInput), null);
});

test("não seleciona outro encontro se nenhum instante coincidir com a data da ficha", () => {
  assert.equal(parseLigaPortugalMatchHtml(sportingMaritimoFixtureHtml([
    "2026-10-27T20:15:00Z", "2027-01-03T20:15:00Z",
  ]), sportingMaritimoInput), null);
});

test("desambiguação conserva a conversão UTC no horário de verão", () => {
  const row = parseLigaPortugalMatchHtml(sportingMaritimoFixtureHtml([
    "2026-08-15T17:00:00Z", "2026-09-04T19:15:00Z",
  ], "sex. 04 set"), sportingMaritimoInput);
  assert.equal(row?.time, "20:15");
});


test("J13: ficha oficial de inverno com horário publicado mas sem instante interno", () => {
  const row = parseLigaPortugalMatchHtml(sportingMaritimoFixtureHtml([]), sportingMaritimoInput);
  assert.equal(row?.date, "2026-12-04");
  assert.equal(row?.time, "20:15");
  assert.equal(row?.channel, "SportTV");
});

test("não interpreta como hora portuguesa um relógio de verão sem UTC explícito", () => {
  assert.equal(parseLigaPortugalMatchHtml(
    sportingMaritimoFixtureHtml([], "sex. 04 set"), sportingMaritimoInput,
  ), null);
});

test("não aceita um marcador de hora provisória nem uma ficha de outra competição", () => {
  assert.equal(parseLigaPortugalMatchHtml(
    sportingMaritimoFixtureHtml([]).replace("20h15", "-- --"), sportingMaritimoInput,
  ), null);
  assert.equal(parseLigaPortugalMatchHtml(
    sportingMaritimoFixtureHtml([]), {
      ...sportingMaritimoInput, sourceUrl: "https://www.ligaportugal.pt/match/20262027/allianzcup/13/9",
    },
  ), null);
});

function ligaMatchDetailHtml(options: {
  defined?: boolean;
  transmission?: string;
  round?: number;
  fixture?: string;
  path?: string;
  home?: string;
} = {}) {
  // Real Nuxt page structure: the root references the fixture; other entries are history.
  const data: unknown[] = [
    ["Reactive", 1], { data: 2, path: 3 }, { asyncDataMatch: 4 },
    options.path ?? "/match/20262027/ligaportugalbetclic/13/9", { matchDetail: 5 },
    {
      id: 6, date: 7, competition: 8, round: 9, homeTeam: 10, awayTeam: 11,
      fixtureDateIsDefined: 12, transmission: 13,
    },
    options.fixture ?? "9", "2026-12-04T20:15:00Z", { id: 14 }, { id: 15 },
    { name: 16 }, { name: 17 }, options.defined ?? true, { title: 18 },
    "ligaportugalbetclic", options.round ?? 13,
    options.home ?? "Sporting CP", "Marítimo M.", options.transmission ?? "TVI / V+",
    { homeTeam: 10, awayTeam: 11, fixtureDate: "2026-12-04T22:00:00Z" },
  ];
  return `<title>Liga Portugal - Sporting CP - Marítimo M.</title>
    <div class="container-date">sex. 04 dez</div>
    <div class="match-item-row-score">20h15</div>
    <footer><img alt="SportTV" /></footer>
    <script id="__NUXT_DATA__">${JSON.stringify(data)}</script>`;
}

test("usa o jogo da rota e conserva a transmissão composta publicada nesse jogo", () => {
  const result = parseLigaPortugalMatchHtml(ligaMatchDetailHtml(), sportingMaritimoInput);
  assert.equal(result?.time, "20:15");
  assert.equal(result?.channel, "TVI / V+");
});

test("uma data expressamente provisória não autoriza a data-base nem o relógio da página", () => {
  const source = ligaMatchDetailHtml({ defined: false });
  assert.equal(parseLigaPortugalMatchHtml(source, sportingMaritimoInput), null);
});

test("rejeita metadados de outra jornada, encontro, equipa ou caminho", () => {
  for (const options of [
    { round: 12 }, { fixture: "3" }, { home: "SC Braga" },
    { path: "/match/20252026/ligaportugalbetclic/13/9" },
  ]) {
    assert.equal(parseLigaPortugalMatchHtml(ligaMatchDetailHtml(options), sportingMaritimoInput), null);
  }
});

test("um único confronto histórico fora da data da ficha não fornece o horário", () => {
  const source = sportingMaritimoFixtureHtml(["2026-10-27T20:15:00Z"]);
  assert.equal(parseLigaPortugalMatchHtml(source, sportingMaritimoInput), null);
});

test("um logótipo fora da ficha não fornece o canal do jogo", () => {
  const source = sportingMaritimoFixtureHtml(["2026-12-04T20:15:00Z"])
    .replace('<div class="game-channel"><img alt="SportTV"></div>', '');
  const otherGame = source.replace('</body>', '<aside class="game-channel"><img alt="SportTV"></aside></body>');
  assert.equal(parseLigaPortugalMatchHtml(otherGame, sportingMaritimoInput)?.channel, "");
});
