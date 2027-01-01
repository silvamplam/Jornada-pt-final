import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { buildLiveLayoutWorkspaceStateV22 } from "@/lib/editorial-matchday-live-layout-workspace-v22";
import { readPublicMatchdayEditorialSnapshot } from "@/lib/public-matchday-editorial";
import { projectLigaPreviews } from "./public-liga-preview-relevance";
import { ARTICLE_CLASSIFICATION_KEYS, headlineTitleColorForClassification } from "./editorial-classifications";
import { withArticleContextTransport } from "./__fixtures__/public-article-matchday-context/transport";
import {
  buildPublicMatchdayPhysicalSnapshot,
  type PublicMatchdayPhysicalArticleRow,
  type PublicMatchdayPhysicalTableFetcher,
} from "@/lib/public-matchday-physical";

const MATCHDAY_ID = "00000000-0000-4000-8000-000000000001";
const PROFILE_KEY = "liga_portugal_v1";
const NOW = "2026-09-05T10:00:00.000Z";

type ZoneSpec = Readonly<{
  id: string;
  title: string;
  layout: string;
}>;

type PlacementSpec = Readonly<{
  type: "opening" | "faixa" | "selection" | "video_highlight" | "zone";
  position: number;
  zoneId?: string;
}>;

function id(group: number, index: number): string {
  return `${String(group).padStart(8, "0")}-0000-4000-8000-${String(index).padStart(12, "0")}`;
}

function zone(index: number, layout = "six_news", title = `Zona ${index}`): ZoneSpec {
  return { id: id(10, index), title, layout };
}

function fixture({
  zones = [zone(1)],
  placements = [],
  videoActive = false,
  faixaSlotCount = 4,
  faixaPublicTitle = "",
  marker = true,
  projectedZoneIds = zones.map((item) => item.id),
  latestPlacement = "top",
  latestCompanionZoneId = null,
  roundupHeading = "A JORNADA EM VÍDEO",
  highlightSectionTitle = "DESTAQUE DA JORNADA",
}: Readonly<{
  zones?: readonly ZoneSpec[];
  placements?: readonly PlacementSpec[];
  videoActive?: boolean;
  faixaSlotCount?: number;
  faixaPublicTitle?: string;
  marker?: boolean;
  projectedZoneIds?: readonly string[];
  latestPlacement?: "top" | "four_news" | "hidden";
  latestCompanionZoneId?: string | null;
  roundupHeading?: string;
  highlightSectionTitle?: string;
}> = {}) {
  const articles: PublicMatchdayPhysicalArticleRow[] = placements.map((placement, index) => ({
    id: id(40, index + 1),
    slug: `artigo-${index + 1}`,
    status: "published",
    label: `Etiqueta ${index + 1}`,
    title: `Título ${index + 1}`,
    subtitle: `Subtítulo ${index + 1}`,
    image_url: `/images/${index + 1}.jpg`,
    author: `Autor ${index + 1}`,
    published_at: NOW,
  }));

  const bankItems = placements.map((placement, index) => ({
    id: id(30, index + 1),
    matchday_id: MATCHDAY_ID,
    source_type: "editorial_article",
    source_id: articles[index]!.id,
    status: "active",
    label: articles[index]!.label,
    title: articles[index]!.title,
    subtitle: articles[index]!.subtitle,
    image_url: articles[index]!.image_url,
    link_url: `/noticias/${articles[index]!.slug}`,
    automatic_eligible: true,
    editorially_worked_at: null,
    classification_key: null,
    classification_source: null,
    classified_at: null,
    continuity_source_matchday_id: null,
    continuity_source_composition_id: null,
    is_explicit_bank: false,
  }));

  const raw = {
    state_token: "physical-state-token",
    zones: zones.map((item) => ({
      id: item.id,
      matchday_id: MATCHDAY_ID,
      public_title: item.title,
      visual_family: item.layout,
    })),
    blocks: [
      ...zones.map((item, index) => ({
        id: id(20, index + 1),
        matchday_id: MATCHDAY_ID,
        block_type: "zone",
        zone_id: item.id,
        sort_order: index + 1,
      })),
      {
        id: id(20, zones.length + 1),
        matchday_id: MATCHDAY_ID,
        block_type: "latest",
        zone_id: null,
        sort_order: zones.length + 1,
      },
      ...(videoActive ? [{
        id: id(20, zones.length + 2),
        matchday_id: MATCHDAY_ID,
        block_type: "video",
        zone_id: null,
        sort_order: zones.length + 2,
      }] : []),
    ],
    placements: placements.map((placement, index) => ({
      id: id(50, index + 1),
      matchday_id: MATCHDAY_ID,
      bank_item_id: bankItems[index]!.id,
      placement_type: placement.type,
      zone_id: placement.type === "zone" ? placement.zoneId : null,
      slot_position: placement.position,
      created_at: NOW,
      updated_at: NOW,
    })),
    bank_items: bankItems,
    state_memory: [],
    explicit_bank_item_ids: [],
    displaced_bank_item_ids: [],
    worked_bank_item_ids: [],
    legacy_zone_projection: projectedZoneIds.map((zoneId, index) => ({
      matchday_id: MATCHDAY_ID,
      legacy_zone_key: `legacy_${index + 1}`,
      zone_id: zoneId,
    })),
    workspace_settings: marker ? {
      matchday_id: MATCHDAY_ID,
      faixa_slot_count: faixaSlotCount,
      faixa_public_title: faixaPublicTitle,
      headline_title_color: "#123456",
      latest_zone_mode: "latest_news",
      latest_zone_placement: latestPlacement,
      latest_zone_title: "Últimas",
      latest_zone_title_color: "#654321",
      video_module_active: videoActive,
      roundup_video_heading: roundupHeading,
      video_highlight_section_title: highlightSectionTitle,
      created_at: NOW,
      updated_at: NOW,
    } : null,
    physical_cutover: marker ? {
      matchday_id: MATCHDAY_ID,
      profile_key: PROFILE_KEY,
      cutover_at: NOW,
    } : null,
    latest_companion: latestCompanionZoneId === null
      ? null
      : {
          matchday_id: MATCHDAY_ID,
          zone_id: latestCompanionZoneId,
          created_at: NOW,
          updated_at: NOW,
        },
  };

  return { raw, articles };
}

function buildFixture(input: Parameters<typeof fixture>[0] = {}) {
  const current = fixture(input);
  const workspace = buildLiveLayoutWorkspaceStateV22(MATCHDAY_ID, current.raw);
  return buildPublicMatchdayPhysicalSnapshot(workspace, current.articles);
}

function fetcherFor(
  current: ReturnType<typeof fixture>,
  paths: string[] = [],
): PublicMatchdayPhysicalTableFetcher {
  return async <T>(path: string) => {
    paths.push(path);
    if (path.startsWith("rpc/read_matchday_live_layout_workspace_v22?")) {
      return [structuredClone(current.raw)] as T[];
    }
    if (path.startsWith("matchday_editorial_profile_assignments?")) {
      return [{ profile_key: PROFILE_KEY }] as T[];
    }
    if (path.startsWith("editorial_articles?")) {
      return structuredClone(current.articles) as T[];
    }
    throw new Error(`unexpected-read:${path}`);
  };
}

test("a crónica herdada fica no lugar da Mesa e só o jogo desta jornada pode assumir a manchete", () => {
  const { raw, articles } = fixture({
    placements: [1, 2, 3, 4, 5].map(position => ({ type: "opening", position })),
  });
  const bank_items = raw.bank_items.map((row, i) => i === 1 ? {
    ...row, continuity_source_matchday_id: id(90, 1), continuity_source_composition_id: id(91, 1),
  } : row);
  const workspace = buildLiveLayoutWorkspaceStateV22(MATCHDAY_ID, { ...raw, bank_items });
  const rows = articles.map((row, i) => i === 1
    ? { ...row, label: "Sporting 3-1 Estoril", liga_opening_time: NOW }
    : row);
  const saved = buildPublicMatchdayPhysicalSnapshot(workspace, rows);
  assert.deepEqual(saved.opening.slots.map(slot => slot.item?.sourceId), articles.map(row => row.id));
  assert.equal(saved.settings.headlineTitleColor, "#10151B");
  assert.doesNotMatch(JSON.stringify(saved), /continuity/);

  for (const label of ["DIRETO | Benfica-Sporting", "Benfica 2-1 Sporting"]) {
    const current = buildPublicMatchdayPhysicalSnapshot(workspace, rows.map((row, i) => i === 2
      ? { ...row, label, liga_opening_time: NOW }
      : row));
    assert.deepEqual(current.opening.slots.map(slot => slot.item?.sourceId),
      [2, 0, 1, 3, 4].map(i => articles[i].id));
  }
});

test("a cor acompanha a manchete temporária e regressa com a abertura da Mesa", () => {
  const { raw, articles } = fixture({
    placements: [1, 3, 4, 5].map(position => ({ type: "opening", position })),
  });
  raw.workspace_settings!.headline_title_color = "#B4232C";
  const bank_items = raw.bank_items.map((row, i) => ({
    ...row,
    classification_key: ["benfica", "fc_porto", "sporting", null][i],
    classification_source: i < 3 ? "editorial" : null,
    classified_at: i < 3 ? NOW : null,
  }));
  const workspace = buildLiveLayoutWorkspaceStateV22(MATCHDAY_ID, { ...raw, bank_items });
  const show = (...active: number[]) => buildPublicMatchdayPhysicalSnapshot(workspace,
    articles.map((row, i) => ({ ...row, liga_opening_time: active.includes(i) ? NOW : null })));
  const porto = show(1);
  assert.equal(porto.opening.slots[0].item?.sourceId, articles[1].id);
  assert.equal(porto.settings.headlineTitleColor, "#1E4F91");
  assert.equal(porto.opening.slots[4].item?.sourceId, articles[3].id);
  assert.equal(show(2).settings.headlineTitleColor, "#146B3A");
  assert.equal(show(0, 1).settings.headlineTitleColor, "#B4232C");
  assert.equal(show().settings.headlineTitleColor, "#B4232C");
  assert.equal(workspace.workspaceSettings?.headlineTitleColor, "#B4232C");
  assert.doesNotMatch(JSON.stringify(porto), /classification|fc_porto/);

  const expired = buildPublicMatchdayPhysicalSnapshot(workspace, [
    { ...articles[0], label: "ANTEVISÃO | Rio Ave-Benfica" }, ...articles.slice(1),
  ]);
  const team = (name: string) => ({ id: name, name, short_name: name, slug: name, country: null, logo_url: null, primary_color: null });
  const match = { id: "rio", status: "finished", homeTeam: team("Rio Ave"), awayTeam: team("Benfica") };
  const { layout } = projectLigaPreviews(expired, [match]);
  assert.equal(layout.opening.slots[0].item?.sourceId, articles[1].id);
  assert.equal(layout.settings.headlineTitleColor, "#1E4F91");
});

test("cada troca entre classificações usa só a cor do novo artigo, nos dois sentidos", () => {
  const keys = [...ARTICLE_CLASSIFICATION_KEYS, null];
  const { raw, articles } = fixture({ placements: [{ type: "opening", position: 1 }, { type: "opening", position: 2 }] });
  for (const from of keys) for (const to of keys) {
    const bank_items = [from, to].map((key, index) => ({
      ...raw.bank_items[index], classification_key: key,
      classification_source: key ? "editorial" : null, classified_at: key ? NOW : null,
    }));
    const saved = headlineTitleColorForClassification(from);
    const workspace = buildLiveLayoutWorkspaceStateV22(MATCHDAY_ID, {
      ...raw, bank_items, workspace_settings: { ...raw.workspace_settings!, headline_title_color: saved },
    });
    const next = buildPublicMatchdayPhysicalSnapshot(workspace, [articles[0], { ...articles[1], liga_opening_time: NOW }]);
    assert.equal(next.settings.headlineTitleColor, headlineTitleColorForClassification(to), from + " -> " + to);
    assert.equal(buildPublicMatchdayPhysicalSnapshot(workspace, articles).settings.headlineTitleColor, saved);

    // A redação pode substituir a peça sem mudar o ID do lugar nem a cor guardada.
    const swapped = buildPublicMatchdayPhysicalSnapshot({
      ...workspace,
      placements: workspace.placements.map((placement, i) => ({
        ...placement, bankItemId: bank_items[1 - i].id,
      })),
    }, articles);
    assert.equal(swapped.opening.slots[0].item?.sourceId, articles[1].id);
    assert.equal(swapped.settings.headlineTitleColor, headlineTitleColorForClassification(to), from + " -> " + to);
    assert.equal(workspace.workspaceSettings?.headlineTitleColor, saved);
  }
});

test("sem classificação a manchete é neutra tanto na Mesa como numa promoção", () => {
  const { raw, articles } = fixture({ placements: [{ type: "opening", position: 1 }, { type: "opening", position: 2 }] });
  const workspace = buildLiveLayoutWorkspaceStateV22(MATCHDAY_ID, raw);
  assert.equal(buildPublicMatchdayPhysicalSnapshot(workspace, articles).settings.headlineTitleColor, "#10151B");
  const next = buildPublicMatchdayPhysicalSnapshot(workspace, [articles[0], { ...articles[1], liga_opening_time: NOW }]);
  assert.equal(next.settings.headlineTitleColor, "#10151B");
});

test("a cor acompanha a reclassificação da mesma notícia com uma leitura por versão", async () => {
  const { raw, articles } = fixture({ placements: [{ type: "opening", position: 1 }] });
  raw.workspace_settings!.headline_title_color = "#B4232C";
  const assignments = [{ profile_key: PROFILE_KEY }];
  const keys = ["outside_liga_other", "sporting", "fc_porto"];
  let version = 0;
  await withArticleContextTransport({}, async calls => {
    for (const color of ["#10151B", "#146B3A", "#1E4F91"]) {
      const snapshot = await readPublicMatchdayEditorialSnapshot(MATCHDAY_ID);
      assert.ok(snapshot.kind === "physical");
      assert.equal(snapshot.opening.slots[0].item?.sourceId, articles[0].id);
      assert.equal(snapshot.settings.headlineTitleColor, color);
      version++;
    }
    assert.equal(calls.length, keys.length);
    assert.ok(calls.every(call => call.table === "rpc/read_public_layout_v1"));
  }, async () => {
    const revision = String(version + 4).repeat(32);
    const bank_items = [{
      ...raw.bank_items[0], classification_key: keys[version], classification_source: "manual", classified_at: NOW,
    }];
    return Response.json([{ revision, payload: { ...raw, bank_items, articles, assignments } }]);
  });
});

test("marker físico escolhe exclusivamente o reader físico", async () => {
  const current = fixture();
  const paths: string[] = [];
  const result = await readPublicMatchdayEditorialSnapshot(MATCHDAY_ID, {
    fetchTable: fetcherFor(current, paths),
  });

  assert.equal(result.kind, "physical");
  assert.equal(paths.some((path) => path.includes("profile_zone_items")), false);
  assert.equal(paths.some((path) => path.includes("reconcile_control")), false);
});

test("a projeção pública conserva a apresentação e rejeita uma peça retirada e um perfil divergente", async () => {
  const options = { placements: [{ type: "opening" as const, position: 1 }] };
  const { raw, articles } = fixture(options);
  const expected = buildFixture(options);
  let version = 1;
  const assignments = [{ profile_key: PROFILE_KEY }];
  const read = () => readPublicMatchdayEditorialSnapshot(MATCHDAY_ID);
  await withArticleContextTransport({}, async calls => {
    const snapshot = await read();
    assert.deepEqual(snapshot, { ...expected, stateToken: "1".repeat(32) });
    assert.deepEqual(await read(), snapshot);
    version++;
    assignments[0].profile_key = "wrong-profile";
    assert.equal((await read()).kind, "invalid_physical_snapshot");
    version++;
    assignments[0].profile_key = PROFILE_KEY;
    articles.length = 0;
    assert.equal((await read()).kind, "invalid_physical_snapshot");
    assert.equal(calls.length, 4);
    assert.ok(calls.every(call => call.table === "rpc/read_public_layout_v1"));
    assert.equal(calls[1].query.get("p_known"), "1".repeat(32));
  }, async ({ query }) => {
    const revision = String(version).repeat(32);
    const payload = query.get("p_known") === revision ? null : { ...raw, assignments, articles };
    return Response.json([{ revision, payload }]);
  });
});

test("a leitura pública mantém as escolhas dos clubes e das chamadas sem pedidos suplementares", async () => {
  const { raw, articles } = fixture({
    placements: [1,2,3,4].map(position => ({ type: "opening", position })),
  });
  const clubIds = [id(80, 1), id(80, 2)];
  const assignments = [{profile_key: PROFILE_KEY}];
  const rows = articles.map((article, i) => i === 3 ? article : {
    ...article, club_ids: [clubIds, [], null][i],
  });
  const club_calls = [
    {id:id(40,5),slug:"chamada",label:"Mercado",club_ids:clubIds},
    {id:id(40,6),slug:"nenhum",label:"Benfica",club_ids:[]},
    {id:id(40,7),slug:"antiga",label:"Sporting",club_ids:null},
    {id:id(40,8),slug:"sem-escolha",label:null},
  ];
  await withArticleContextTransport({}, async calls => {
    const read = () => readPublicMatchdayEditorialSnapshot(MATCHDAY_ID);
    const layout = await read();
    assert.ok(layout.kind === "physical");
    assert.deepEqual(layout.opening.slots.slice(0,4).map(s => s.item?.clubIds), [clubIds, [], null, null]);
    assert.deepEqual(layout.clubCalls, new Map([
      ["/noticias/chamada",{label:"Mercado",clubIds}],
      ["/noticias/nenhum",{label:"Benfica",clubIds:[]}],
    ]));
    assert.deepEqual(await read(), layout);
    assert.equal(calls.length, 2);
    assert.ok(calls.every(call => call.table === "rpc/read_public_layout_v1"));
    assert.equal(calls[1].query.get("p_known"), "f".repeat(32));
  }, async ({query}) => {
    const revision = "f".repeat(32);
    const payload = query.get("p_known") === revision ? null : { ...raw, articles:rows, assignments, club_calls };
    return Response.json([{ revision, payload }]);
  });
});

test("a leitura de contingência conserva as escolhas na própria consulta de artigos", async () => {
  const current = fixture({ placements: [{type:"opening",position:1}] });
  current.articles[0] = { ...current.articles[0], club_ids: [] };
  const paths: string[] = [];
  const snapshot = await readPublicMatchdayEditorialSnapshot(MATCHDAY_ID, { fetchTable:fetcherFor(current,paths) });
  assert.ok(snapshot.kind === "physical");
  assert.deepEqual(snapshot.opening.slots[0].item?.clubIds, []);
  const articleReads = paths.filter(path => path.startsWith("editorial_articles?"));
  assert.equal(articleReads.length, 1);
  assert.match(articleReads[0], /\bclub_ids\b/);
});

test("reader físico recupera os títulos configurados de Vídeos e Destaque", () => {
  const snapshot = buildFixture({
    roundupHeading: "OS JOGOS EM VÍDEO",
    highlightSectionTitle: "ESCOLHA DA REDAÇÃO",
  });

  assert.equal(snapshot.video.roundupHeading, "OS JOGOS EM VÍDEO");
  assert.equal(
    snapshot.video.highlightSectionTitle,
    "ESCOLHA DA REDAÇÃO",
  );
});

test("reader físico recupera o título público opcional da Faixa", () => {
  assert.equal(
    buildFixture({ faixaPublicTitle: "Destaques" }).faixa.publicTitle,
    "Destaques",
  );
  assert.equal(buildFixture({ faixaPublicTitle: "" }).faixa.publicTitle, "");
});

test("snapshot físico inválido não tenta o reader legacy", async () => {
  const current = fixture({ zones: [zone(1, "layout_desconhecido")] });
  const paths: string[] = [];
  const result = await readPublicMatchdayEditorialSnapshot(MATCHDAY_ID, {
    fetchTable: fetcherFor(current, paths),
  });

  assert.equal(result.kind, "invalid_physical_snapshot");
  assert.equal(paths.length, 1);
});

test("zona não projetada sem marcador é evidência física e fecha sem legacy", async () => {
  const zones = Array.from({ length: 6 }, (_, index) => zone(index + 1));
  const current = fixture({
    zones,
    marker: false,
    projectedZoneIds: zones.slice(0, 5).map((item) => item.id),
  });
  const paths: string[] = [];
  const result = await readPublicMatchdayEditorialSnapshot(MATCHDAY_ID, {
    fetchTable: fetcherFor(current, paths),
  });

  assert.deepEqual(result, {
    kind: "invalid_physical_snapshot",
    reason: "physical-evidence-without-authority",
  });
  assert.equal(paths.length, 1);
});

test("Jornada genuinamente legacy preserva o percurso legacy", async () => {
  const current = fixture({ zones: [], marker: false, projectedZoneIds: [] });
  const paths: string[] = [];
  const result = await readPublicMatchdayEditorialSnapshot(MATCHDAY_ID, {
    fetchTable: async <T>(path: string) => {
      paths.push(path);
      if (path.startsWith("rpc/read_matchday_live_layout_workspace_v22?")) {
        return [structuredClone(current.raw)] as T[];
      }
      if (path.startsWith("matchday_editorial_profile_assignments?")) {
        return [] as T[];
      }
      throw new Error(`unexpected-read:${path}`);
    },
  });

  assert.deepEqual(result, { kind: "legacy" });
  assert.equal(paths.length, 2);
});

test("sexta zona arbitrária usa UUID, título e sort_order físicos", () => {
  const zones = Array.from({ length: 6 }, (_, index) =>
    zone(index + 1, index === 5 ? "five_news_secondary" : "six_news", index === 5 ? "Observatório" : `Zona ${index + 1}`),
  );
  const snapshot = buildFixture({ zones });

  assert.equal(snapshot.zones.length, 6);
  assert.deepEqual(snapshot.zones[5], {
    zoneId: zones[5]!.id,
    publicTitle: "Observatório",
    publicTitleColor: null,
    layoutId: "five_news_secondary",
    slots: snapshot.zones[5]!.slots,
  });
  assert.deepEqual(
    snapshot.blocks.slice(0, 6).map((block) => block.kind === "zone" ? block.zoneId : block.kind),
    zones.map((item) => item.id),
  );
});

test("reader público preserva a família 1+2+3 e as seis imagens canónicas", () => {
  const selected = zone(1, "six_news_1_2_3", "Atualidade");
  const snapshot = buildFixture({
    zones: [selected],
    placements: Array.from({ length: 6 }, (_, index) => ({
      type: "zone", zoneId: selected.id, position: index + 1,
    })),
  });
  assert.equal(snapshot.zones[0].layoutId, "six_news_1_2_3");
  assert.deepEqual(snapshot.zones[0].slots.map((slot) => slot.item?.imageUrl),
    Array.from({ length: 6 }, (_, index) => `/images/${index + 1}.jpg`));
});

test("sort_order dos blocks é a única autoridade da ordem pública", () => {
  const zones = [zone(1), zone(2), zone(3)];
  const current = fixture({ zones });
  current.raw.blocks[0]!.sort_order = 3;
  current.raw.blocks[1]!.sort_order = 1;
  current.raw.blocks[2]!.sort_order = 2;
  const workspace = buildLiveLayoutWorkspaceStateV22(MATCHDAY_ID, current.raw);
  const snapshot = buildPublicMatchdayPhysicalSnapshot(workspace, current.articles);

  assert.deepEqual(
    snapshot.blocks.flatMap((block) => block.kind === "zone" ? [block.zoneId] : []),
    [zones[1]!.id, zones[2]!.id, zones[0]!.id],
  );
});

test("zonas vazias, parciais e gaps são válidos e não compactam slots", () => {
  const zones = [zone(1), zone(2)];
  const snapshot = buildFixture({
    zones,
    placements: [
      { type: "zone", zoneId: zones[1]!.id, position: 1 },
      { type: "zone", zoneId: zones[1]!.id, position: 3 },
    ],
  });

  assert.equal(snapshot.zones[0]!.slots.every((slot) => slot.item === null), true);
  assert.equal(snapshot.zones[1]!.slots[0]!.item?.title, "Título 1");
  assert.equal(snapshot.zones[1]!.slots[1]!.item, null);
  assert.equal(snapshot.zones[1]!.slots[2]!.item?.title, "Título 2");
});

test("placement fora do schema e layout desconhecido falham explicitamente", async () => {
  const outside = fixture({
    zones: [zone(1, "five_news_balanced")],
    placements: [{ type: "zone", zoneId: zone(1).id, position: 6 }],
  });
  const outsideResult = await readPublicMatchdayEditorialSnapshot(MATCHDAY_ID, {
    fetchTable: fetcherFor(outside),
  });
  assert.equal(outsideResult.kind, "invalid_physical_snapshot");
  if (outsideResult.kind === "invalid_physical_snapshot") {
    assert.match(outsideResult.reason, /slot-out-of-capacity/);
  }

  const unknown = fixture({ zones: [zone(1, "layout_desconhecido")] });
  const unknownResult = await readPublicMatchdayEditorialSnapshot(MATCHDAY_ID, {
    fetchTable: fetcherFor(unknown),
  });
  assert.equal(unknownResult.kind, "invalid_physical_snapshot");
  if (unknownResult.kind === "invalid_physical_snapshot") {
    assert.match(unknownResult.reason, /visual-family-invalid/);
  }
});

test("cinco zonas atuais preservam layouts, títulos, posições e ocupação completa", () => {
  const zones = [
    zone(1, "five_news_balanced", "Benfica"),
    zone(2, "six_news", "Sporting"),
    zone(3, "five_news_balanced", "FC Porto"),
    zone(4, "six_news", "Outros clubes"),
    zone(5, "five_news_secondary", "Fora da Liga / outros"),
  ];
  const capacities = [5, 6, 5, 6, 5];
  const placements = zones.flatMap((item, zoneIndex) =>
    Array.from({ length: capacities[zoneIndex]! }, (_, slotIndex) => ({
      type: "zone" as const,
      zoneId: item.id,
      position: slotIndex + 1,
    })),
  );
  const snapshot = buildFixture({ zones, placements });

  assert.deepEqual(
    snapshot.zones.map((item) => [
      item.publicTitle,
      item.layoutId,
      item.slots.length,
      item.slots.filter((slot) => slot.item).length,
    ]),
    [
      ["Benfica", "five_news_balanced", 5, 5],
      ["Sporting", "six_news", 6, 6],
      ["FC Porto", "five_news_balanced", 5, 5],
      ["Outros clubes", "six_news", 6, 6],
      ["Fora da Liga / outros", "five_news_secondary", 5, 5],
    ],
  );
});

test("Abertura, Faixa, Últimas e Vídeo conservam placements e settings físicos", () => {
  const snapshot = buildFixture({
    videoActive: true,
    faixaSlotCount: 3,
    latestPlacement: "four_news",
    placements: [
      { type: "opening", position: 1 },
      { type: "opening", position: 3 },
      { type: "opening", position: 5 },
      { type: "faixa", position: 2 },
      { type: "selection", position: 1 },
      { type: "selection", position: 3 },
      { type: "video_highlight", position: 1 },
    ],
  });

  assert.deepEqual(snapshot.opening.slots.map((slot) => [slot.role, Boolean(slot.item)]), [
    ["headline", true],
    ["highlight", false],
    ["highlight", true],
    ["highlight", false],
    ["context", true],
  ]);
  assert.deepEqual(snapshot.faixa.slots.map((slot) => Boolean(slot.item)), [false, true, false]);
  assert.deepEqual(snapshot.latest.destination, {
    kind: "legacy_incomplete",
    storagePlacement: "four_news",
    companionZoneId: null,
  });
  assert.equal("placement" in snapshot.latest, false);
  assert.equal("companionZoneId" in snapshot.latest, false);
  assert.equal(snapshot.video.active, true);
  assert.equal(snapshot.video.highlight?.title, "Título 7");
  assert.deepEqual(snapshot.blocks.map((block) => block.kind), ["zone", "latest", "video"]);
});

test("reader público resolve Manchete, Ocultas e Zona pela mesma autoridade", () => {
  const zones = [
    zone(1, "five_news_balanced", "Zona A"),
    zone(2, "six_news", "Zona B"),
  ];

  assert.deepEqual(
    buildFixture({ zones, latestPlacement: "top" }).latest.destination,
    { kind: "headline" },
  );
  assert.deepEqual(
    buildFixture({ zones, latestPlacement: "hidden" }).latest.destination,
    { kind: "hidden" },
  );
  assert.deepEqual(
    buildFixture({
      zones,
      latestPlacement: "four_news",
      latestCompanionZoneId: zones[0].id,
    }).latest.destination,
    { kind: "zone", zoneId: zones[0].id },
  );
  assert.deepEqual(
    buildFixture({
      zones,
      latestPlacement: "four_news",
      latestCompanionZoneId: zones[1].id,
    }).latest.destination,
    { kind: "zone", zoneId: zones[1].id },
  );
});

test("singletons físicos incoerentes falham explicitamente", async () => {
  const missingLatest = fixture();
  missingLatest.raw.blocks = missingLatest.raw.blocks.filter(
    (block) => block.block_type !== "latest",
  );
  const missingLatestResult = await readPublicMatchdayEditorialSnapshot(MATCHDAY_ID, {
    fetchTable: fetcherFor(missingLatest),
  });
  assert.equal(missingLatestResult.kind, "invalid_physical_snapshot");
  if (missingLatestResult.kind === "invalid_physical_snapshot") {
    assert.equal(missingLatestResult.reason, "latest-block-invalid");
  }

  const incompleteVideo = fixture({ videoActive: true });
  const incompleteVideoResult = await readPublicMatchdayEditorialSnapshot(MATCHDAY_ID, {
    fetchTable: fetcherFor(incompleteVideo),
  });
  assert.deepEqual(incompleteVideoResult, {
    kind: "invalid_physical_snapshot",
    reason: "video-module-incomplete",
  });
});

test("DTO e reader físicos não contêm classificação nem fontes temáticas", () => {
  const source = readFileSync("lib/public-matchday-physical.ts", "utf8");
  const snapshot = buildFixture();

  assert.doesNotMatch(source, /EditorialProfileZoneKey/);
  assert.doesNotMatch(source, /matchday_editorial_profile_zone_items/);
  assert.doesNotMatch(source, /reconcile_control/);
  assert.doesNotMatch(source, /writeSupabase|\bPOST\b|\bPATCH\b|\bDELETE\b/);
  assert.doesNotMatch(JSON.stringify(snapshot), /classification|automaticEligible|bankItems|memory/);
});

test("impossible column host is localized, preserves all articles and slots, and never invalidates the physical snapshot", () => {
  const column = zone(1, "five_news_column", "Benfica");
  const other = zone(2, "five_news_column", "Sporting");
  const options = { zones: [column, other], placements: [
    { type: "zone" as const, zoneId: column.id, position: 2 },
    { type: "zone" as const, zoneId: column.id, position: 5 },
    { type: "zone" as const, zoneId: other.id, position: 1 },
  ] };
  const valid = buildFixture(options);
  const invalid = buildFixture({ ...options, latestPlacement: "four_news", latestCompanionZoneId: column.id });
  assert.equal(invalid.kind, "physical");
  assert.deepEqual(invalid.zones, valid.zones);
  assert.deepEqual(invalid.blocks, valid.blocks);
  assert.deepEqual(invalid.latest.destination, { kind: "ineligible_host", storagePlacement: "four_news",
    companionZoneId: column.id, visualFamily: "five_news_column", diagnostic: "latest-companion-host-ineligible" });
  const corrected = buildFixture({ ...options, latestPlacement: "hidden", latestCompanionZoneId: null });
  assert.deepEqual(corrected.latest.destination, { kind: "hidden" });
  assert.deepEqual(corrected.zones, invalid.zones);
});
