import assert from "node:assert/strict";
import test from "node:test";

import {
  bulkMovePhysicalDeskItemsToFaixa,
  bulkMovePhysicalDeskItemsToBank,
  bulkMovePhysicalDeskItemsToZone,
  changePhysicalDeskLatestPlacement,
  changePhysicalDeskZone,
  changePhysicalDeskPresentation,
  createPhysicalDeskZone,
  createPhysicalDeskState,
  deletePhysicalDeskZone,
  movePhysicalDeskItemToDisplaced,
  movePhysicalDeskItemToSlot,
  movePhysicalDeskRailBlock,
  movePhysicalDeskBlock,
} from "./editorial-matchday-live-layout-desk-state";
import {
  buildPhysicalDeskApplyPayload,
  parsePhysicalDeskApplyPayload,
  physicalDeskApplyRpcArguments,
} from "./editorial-matchday-live-layout-physical-apply";
import {
  parseLiveLayoutBlockId,
  parseLiveLayoutZoneId,
} from "./editorial-matchday-live-layout-physical";
import type { LiveLayoutWorkspaceState } from "./editorial-matchday-live-layout-workspace";

const MATCHDAY_ID = "10000000-0000-4000-8000-000000000001";
const TOKEN = "0123456789abcdef0123456789abcdef";
const NOW = "2026-09-04T15:00:00.000Z";

function id(prefix: number, index: number): string {
  return `${String(prefix).padStart(8, "0")}-0000-4000-8000-${String(index).padStart(12, "0")}`;
}

function workspace(zoneCount: number, itemCount = 12): LiveLayoutWorkspaceState {
  const zones = Array.from({ length: zoneCount }, (_, index) => ({
    id: parseLiveLayoutZoneId(id(20, index + 1)),
    publicTitle: `Zona física ${index + 1}`,
    visualFamily: "six_news" as const,
    capacity: 6,
    sortOrder: index + 1,
    items: [],
  }));
  const blocks = [
    ...zones.map((zone, index) => ({
      id: parseLiveLayoutBlockId(id(30, index + 1)),
      kind: "zone" as const,
      zoneId: zone.id,
      sortOrder: index + 1,
    })),
    {
      id: parseLiveLayoutBlockId(id(30, zoneCount + 1)),
      kind: "latest" as const,
      sortOrder: zoneCount + 1,
    },
    {
      id: parseLiveLayoutBlockId(id(30, zoneCount + 2)),
      kind: "video" as const,
      sortOrder: zoneCount + 2,
    },
  ];
  const bankItems = Array.from({ length: itemCount }, (_, index) => ({
    id: id(40, index + 1),
    sourceType: "editorial_article",
    sourceId: id(50, index + 1),
    status: "active",
    label: null,
    title: `Artigo ${index + 1}`,
    subtitle: null,
    imageUrl: null,
    linkUrl: null,
    automaticEligible: true,
    editoriallyWorkedAt: index === 8 ? NOW : null,
    classification: {
      key: index % 2 === 0 ? "benfica" as const : "sporting" as const,
      source: "test",
      classifiedAt: NOW,
    },
    continuitySourceMatchdayId: null,
    continuitySourceCompositionId: null,
    isExplicitBank: index === 9,
  }));
  const placements = zoneCount === 0 ? [] : [
    { id: id(60, 1), bankItemId: id(40, 1), placementType: "faixa" as const, zoneId: null, slotPosition: 1, createdAt: NOW, updatedAt: NOW },
    { id: id(60, 2), bankItemId: id(40, 2), placementType: "zone" as const, zoneId: zones[0].id, slotPosition: 2, createdAt: NOW, updatedAt: NOW },
    { id: id(60, 3), bankItemId: id(40, 3), placementType: "opening" as const, zoneId: null, slotPosition: 1, createdAt: NOW, updatedAt: NOW },
    { id: id(60, 5), bankItemId: id(40, 5), placementType: "video_highlight" as const, zoneId: null, slotPosition: 1, createdAt: NOW, updatedAt: NOW },
  ];
  return {
    matchdayId: MATCHDAY_ID,
    stateToken: TOKEN,
    zones,
    blocks,
    placements,
    bankItems,
    memory: [{ bankItemId: id(40, 11), memoryKind: "displaced", recordedAt: NOW }],
    explicitBankItemIds: [id(40, 10)],
    displacedBankItemIds: [id(40, 11)],
    workedBankItemIds: [id(40, 9)],
    workspaceSettings: {
      matchdayId: MATCHDAY_ID,
      faixaSlotCount: 4,
      faixaPublicTitle: "Destaques",
      headlineTitleColor: "#AABBCC",
      latestZoneMode: "editorial_line",
      latestZonePlacement: "top",
      latestZoneTitle: "Últimas",
      latestZoneTitleColor: "#DDEEFF",
      videoModuleActive: true,
      roundupVideoHeading: "A JORNADA EM VÍDEO",
      videoHighlightSectionTitle: "DESTAQUE DA JORNADA",
      createdAt: NOW,
      updatedAt: NOW,
    },
    physicalCutover: {
      matchdayId: MATCHDAY_ID,
      profileKey: "liga_portugal_v1",
      cutoverAt: NOW,
    },
  };
}

test("ao reabrir e guardar a grelha prevalece a classificação da manchete sobre a cor antiga", () => {
  const source = workspace(3);
  const state = createPhysicalDeskState(source);
  assert.equal(source.workspaceSettings?.headlineTitleColor, "#AABBCC");
  assert.equal(state.current.presentation.headlineTitleColor, "#B4232C");
  assert.equal(state.current, state.baseline);
  const payload = buildPhysicalDeskApplyPayload("liga_portugal_v1", state);
  assert.equal(payload.presentation.headline_title_color, "#B4232C");
});

test("serializer usa token físico e conserva IDs reais de zonas e blocks", () => {
  for (const zoneCount of [5, 6, 7, 9]) {
    const state = createPhysicalDeskState(workspace(zoneCount));
    const payload = buildPhysicalDeskApplyPayload("liga_portugal_v1", state);
    assert.equal(payload.expectedPhysicalStateToken, TOKEN);
    assert.deepEqual(payload.zones.map((zone) => zone.id), state.current.zones.map((zone) => zone.id));
    assert.deepEqual(payload.blocks.map((block) => block.id), state.current.blocks.map((block) => block.id));
    assert.equal(payload.zones.length, zoneCount);
    assert.doesNotMatch(JSON.stringify(payload), /zoneKey|classification/i);
    assert.doesNotMatch(
      JSON.stringify(payload),
      /latestZoneMode|latestZoneTitleColor|latest_zone_mode|latest_zone_title_color/,
    );
  }
});

test("serializer mantém o video reordenado e todo o seu conteúdo físico", () => {
  const initial = createPhysicalDeskState(workspace(3));
  const videoBlock = initial.current.blocks.find((block) => block.kind === "video");
  const latestBlock = initial.current.blocks.find((block) => block.kind === "latest");
  const zoneBlocks = initial.current.blocks.filter((block) => block.kind === "zone");
  assert.ok(videoBlock && latestBlock);
  const targetZoneBlock = zoneBlocks.at(-1);
  assert.ok(targetZoneBlock);

  const moved = movePhysicalDeskRailBlock(initial, videoBlock.id, "up");
  const payload = buildPhysicalDeskApplyPayload("liga_portugal_v1", moved);
  const serializedVideo = payload.blocks.find((block) => block.id === videoBlock.id);
  const serializedTarget = payload.blocks.find((block) => block.id === targetZoneBlock.id);
  const serializedLatest = payload.blocks.find((block) => block.id === latestBlock.id);

  assert.equal(serializedVideo?.blockType, "video");
  assert.equal(serializedVideo?.zoneId, null);
  assert.equal(serializedVideo?.sortOrder, targetZoneBlock.sortOrder);
  assert.equal(serializedTarget?.sortOrder, videoBlock.sortOrder);
  assert.equal(serializedLatest?.sortOrder, latestBlock.sortOrder);
  assert.deepEqual(payload.placements, initial.current.placements.map((placement) => ({
    bankItemId: placement.bankItemId,
    placementType: placement.placementType,
    zoneId: placement.zoneId,
    slotPosition: placement.slotPosition,
  })));
  assert.equal(
    payload.placements.find(
      (placement) => placement.placementType === "video_highlight",
    )?.bankItemId,
    id(40, 5),
  );
  assert.equal(payload.presentation.video_module_active, true);
});

test("serializer rejeita selection retirado da arquitetura física", () => {
  const initial = createPhysicalDeskState(workspace(5));
  const invalid = {
    ...initial,
    current: {
      ...initial.current,
      placements: [
        ...initial.current.placements,
        {
          bankItemId: id(40, 4),
          placementType: "selection" as const,
          zoneId: null,
          slotPosition: 1,
        },
      ],
    },
  };

  assert.throws(
    () => buildPhysicalDeskApplyPayload("liga_portugal_v1", invalid),
    /selection-retired/,
  );
});
test("serializer transporta Latest companion até à RPC v22", () => {
  const initial = createPhysicalDeskState(workspace(5));

  const withZone = createPhysicalDeskZone(initial, {
    publicTitle: "",
    visualFamily: "four_news",
  });

  const hostZone = withZone.current.zones.find((zone) => (
    !initial.current.zones.some((candidate) => candidate.id === zone.id)
  ));

  assert.ok(hostZone);

  const associated = changePhysicalDeskLatestPlacement(
    withZone,
    { kind: "zone", zoneId: hostZone.id },
  );

  const payload = buildPhysicalDeskApplyPayload(
    "liga_portugal_v1",
    associated,
  );

  assert.equal(payload.latestCompanionZoneId, hostZone.id);
  assert.equal(payload.presentation.latest_zone_placement, "four_news");

  const parsed = parsePhysicalDeskApplyPayload(payload);
  assert.equal(parsed.latestCompanionZoneId, hostZone.id);

  const rpc = physicalDeskApplyRpcArguments(MATCHDAY_ID, parsed);
  assert.equal(rpc.p_latest_companion_zone_id, hostZone.id);
});

test("parser aceita companion em qualquer layout físico existente", () => {
  const payload = buildPhysicalDeskApplyPayload(
    "liga_portugal_v1",
    createPhysicalDeskState(workspace(5)),
  );

  const parsed = parsePhysicalDeskApplyPayload({
    ...payload,
    latestCompanionZoneId: payload.zones[0].id,
    presentation: {
      ...payload.presentation,
      latest_zone_placement: "four_news",
    },
  });

  assert.equal(
    parsed.latestCompanionZoneId,
    payload.zones[0].id,
  );

  assert.equal(
    payload.zones[0].visualFamily,
    "six_news",
  );
});

test("parser rejeita companion para zona inexistente", () => {
  const payload = buildPhysicalDeskApplyPayload(
    "liga_portugal_v1",
    createPhysicalDeskState(workspace(5)),
  );

  assert.throws(
    () => parsePhysicalDeskApplyPayload({
      ...payload,
      latestCompanionZoneId:
        "99999999-0000-4000-8000-000000000999",
    }),
    /latest-companion-host-invalid/,
  );
});

test("parser rejeita qualquer novo destino físico incompleto", () => {
  const payload = buildPhysicalDeskApplyPayload(
    "liga_portugal_v1",
    createPhysicalDeskState(workspace(5)),
  );

  assert.throws(
    () => parsePhysicalDeskApplyPayload({
      ...payload,
      presentation: {
        ...payload.presentation,
        latest_zone_placement: "four_news",
      },
    }),
    /latest-destination-incomplete/,
  );

  assert.throws(
    () => parsePhysicalDeskApplyPayload({
      ...payload,
      latestCompanionZoneId: payload.zones[0].id,
    }),
    /latest-destination-incomplete/,
  );
});

test("Manchete e Ocultas serializam sempre companion null", () => {
  const initial = createPhysicalDeskState(workspace(5));
  const zoned = changePhysicalDeskLatestPlacement(initial, {
    kind: "zone",
    zoneId: initial.current.zones[0].id,
  });

  for (const kind of ["headline", "hidden"] as const) {
    const state = changePhysicalDeskLatestPlacement(zoned, { kind });
    const payload = buildPhysicalDeskApplyPayload("liga_portugal_v1", state);
    assert.equal(payload.latestCompanionZoneId, null);
    assert.equal(
      payload.presentation.latest_zone_placement,
      kind === "headline" ? "top" : "hidden",
    );
  }
});

test("serializer representa create como topologia final completa", () => {
  const initial = createPhysicalDeskState(workspace(5));
  const created = createPhysicalDeskZone(initial, {
    publicTitle: "Zona criada no draft",
    publicTitleColor: null,
    visualFamily: "five_news_secondary",
  });
  const createdZone = created.current.zones.find((zone) => (
    !initial.current.zones.some((candidate) => candidate.id === zone.id)
  ));
  assert.ok(createdZone);
  const createdBlock = created.current.blocks.find((block) => (
    block.kind === "zone" && block.zoneId === createdZone.id
  ));
  assert.ok(createdBlock);

  const payload = buildPhysicalDeskApplyPayload("liga_portugal_v1", created);
  assert.deepEqual(payload.zones.find((zone) => zone.id === createdZone.id), {
    id: createdZone.id,
    publicTitle: "Zona criada no draft",
    publicTitleColor: null,
    visualFamily: "five_news_secondary",
  });
  assert.deepEqual(payload.blocks.find((block) => block.id === createdBlock.id), {
    id: createdBlock.id,
    blockType: "zone",
    zoneId: createdZone.id,
    sortOrder: createdBlock.sortOrder,
  });
  assert.equal(
    payload.placements.some((placement) => placement.zoneId === createdZone.id),
    false,
  );
  assert.deepEqual(
    payload.blocks.map((block) => block.id),
    created.current.blocks.map((block) => block.id),
  );
});

test("Viva cria 1+2+3, transporta seis posições no Apply e rejeita a sétima", () => {
  const initial = createPhysicalDeskState(workspace(5));
  let state = createPhysicalDeskZone(initial, {
    publicTitle: "Atualidade", visualFamily: "six_news_1_2_3",
  });
  const zone = state.current.zones.find((candidate) => !initial.current.zones.some((old) => old.id === candidate.id));
  assert.ok(zone);
  assert.equal(zone.capacity, 6);
  for (let position = 1; position <= 6; position += 1) {
    state = movePhysicalDeskItemToSlot(state, id(40, position + 5), {
      placementType: "zone", zoneId: zone.id, slotPosition: position,
    });
  }
  const payload = parsePhysicalDeskApplyPayload(buildPhysicalDeskApplyPayload("liga_portugal_v1", state));
  const rpc = physicalDeskApplyRpcArguments(MATCHDAY_ID, payload);
  assert.equal(rpc.p_zones.find((row) => row.id === zone.id)?.visual_family, "six_news_1_2_3");
  assert.deepEqual(payload.placements.filter((row) => row.zoneId === zone.id).map((row) => row.slotPosition), [1, 2, 3, 4, 5, 6]);
  assert.throws(() => parsePhysicalDeskApplyPayload({
    ...payload,
    placements: payload.placements.map((row) => row.zoneId === zone.id && row.slotPosition === 6 ? { ...row, slotPosition: 7 } : row),
  }));
});

test("serializer transporta zona sem título público", () => {
  const initial = createPhysicalDeskState(workspace(5));
  const created = createPhysicalDeskZone(initial, {
    publicTitle: "   ",
    visualFamily: "four_news",
  });

  const createdZone = created.current.zones.find((zone) => (
    !initial.current.zones.some((candidate) => candidate.id === zone.id)
  ));

  assert.ok(createdZone);

  const payload = buildPhysicalDeskApplyPayload(
    "liga_portugal_v1",
    created,
  );

  const serialized = payload.zones.find(
    (zone) => zone.id === createdZone.id,
  );

  assert.equal(serialized?.publicTitle, "");
  assert.equal(serialized?.visualFamily, "four_news");

  const parsed = parsePhysicalDeskApplyPayload(payload);

  assert.equal(
    parsed.zones.find((zone) => zone.id === createdZone.id)?.publicTitle,
    "",
  );
});

test("serializer representa delete, DESALOJADA e worked no estado final", () => {
  const initial = createPhysicalDeskState(workspace(5));
  const deletedZoneId = initial.current.zones[0].id;
  const deletedBlockId = initial.current.blocks.find((block) => (
    block.kind === "zone" && block.zoneId === deletedZoneId
  ))?.id;
  assert.ok(deletedBlockId);

  const deleted = deletePhysicalDeskZone(initial, deletedZoneId);
  const payload = buildPhysicalDeskApplyPayload("liga_portugal_v1", deleted);

  assert.equal(payload.zones.some((zone) => zone.id === deletedZoneId), false);
  assert.equal(payload.blocks.some((block) => block.id === deletedBlockId), false);
  assert.equal(
    payload.placements.some((placement) => (
      placement.zoneId === deletedZoneId
      || placement.bankItemId === id(40, 2)
    )),
    false,
  );
  assert.deepEqual(payload.displacedBankItemIds, [id(40, 2), id(40, 11)]);
  assert.deepEqual(payload.displacedArrivalBankItemIds, [id(40, 2)]);
  assert.deepEqual(payload.workedBankItemIds, [id(40, 2), id(40, 9)]);
  assert.deepEqual(
    payload.blocks.map((block) => block.id),
    deleted.current.blocks.map((block) => block.id),
  );
});

test("serializer transporta todos os placements sem compactar Faixa esparsa", () => {
  let state = createPhysicalDeskState(workspace(7));
  state = movePhysicalDeskItemToSlot(state, id(40, 6), {
    placementType: "faixa",
    zoneId: null,
    slotPosition: 3,
  });
  const payload = buildPhysicalDeskApplyPayload("liga_portugal_v1", state);
  assert.equal(payload.placements.length, state.current.placements.length);
  assert.deepEqual(
    new Set(payload.placements.map((placement) => placement.placementType)),
    new Set(["zone", "faixa", "opening", "video_highlight"]),
  );
  assert.equal(payload.faixaSlotCount, 4);
  assert.deepEqual(
    payload.placements.filter((placement) => placement.placementType === "faixa").map((placement) => placement.slotPosition),
    [1, 3],
  );
  assert.deepEqual(payload.explicitBankItemIds, [id(40, 10)]);
  assert.deepEqual(payload.displacedBankItemIds, [id(40, 11)]);
  assert.deepEqual(payload.workedBankItemIds, [id(40, 6), id(40, 9)]);
  assert.deepEqual(payload.presentation, {
    faixa_public_title: "Destaques",
    headline_title_color: "#B4232C",
    latest_zone_placement: "top",
    latest_zone_title: "Últimas",
    video_module_active: true,
    roundup_video_heading: "A JORNADA EM VÍDEO",
    video_highlight_section_title: "DESTAQUE DA JORNADA",
  });
});

test("Apply transporta os dois títulos sem alterar conteúdo físico", () => {
  const baseline = createPhysicalDeskState(workspace(5));
  const withVideoTitle = changePhysicalDeskPresentation(baseline, {
    roundupVideoHeading: "OS JOGOS EM VÍDEO",
  });
  const edited = changePhysicalDeskPresentation(withVideoTitle, {
    videoHighlightSectionTitle: "ESCOLHA DA REDAÇÃO",
  });
  const payload = buildPhysicalDeskApplyPayload("liga_portugal_v1", edited);

  assert.equal(
    payload.presentation.roundup_video_heading,
    "OS JOGOS EM VÍDEO",
  );
  assert.equal(
    payload.presentation.video_highlight_section_title,
    "ESCOLHA DA REDAÇÃO",
  );
  assert.deepEqual(payload.blocks, buildPhysicalDeskApplyPayload(
    "liga_portugal_v1",
    baseline,
  ).blocks);
  assert.deepEqual(payload.placements, buildPhysicalDeskApplyPayload(
    "liga_portugal_v1",
    baseline,
  ).placements);
});

test("Apply transporta a cor automática da classificação da Manchete", () => {
  const baseline = createPhysicalDeskState(workspace(5));
  const sportingHeadline = movePhysicalDeskItemToSlot(
    baseline,
    id(40, 2),
    {
      placementType: "opening",
      zoneId: null,
      slotPosition: 1,
    },
  );
  const payload = buildPhysicalDeskApplyPayload(
    "liga_portugal_v1",
    sportingHeadline,
  );

  assert.equal(payload.presentation.headline_title_color, "#146B3A");
});

test("Apply transporta o título público opcional da Faixa", () => {
  const baseline = createPhysicalDeskState(workspace(5));
  const edited = changePhysicalDeskPresentation(baseline, {
    faixaPublicTitle: "O melhor da jornada",
  });
  const payload = buildPhysicalDeskApplyPayload("liga_portugal_v1", edited);

  assert.equal(
    payload.presentation.faixa_public_title,
    "O melhor da jornada",
  );
  assert.deepEqual(payload.blocks, buildPhysicalDeskApplyPayload(
    "liga_portugal_v1",
    baseline,
  ).blocks);
  assert.deepEqual(payload.placements, buildPhysicalDeskApplyPayload(
    "liga_portugal_v1",
    baseline,
  ).placements);

  const empty = parsePhysicalDeskApplyPayload({
    ...payload,
    presentation: {
      ...payload.presentation,
      faixa_public_title: "",
    },
  });
  assert.equal(empty.presentation.faixa_public_title, "");
});

test("arrivals são deltas baseline-relative e preservam a ordem editorial", () => {
  let state = createPhysicalDeskState(workspace(5));
  state = bulkMovePhysicalDeskItemsToFaixa(
    state,
    [id(40, 1), id(40, 6)],
    1,
  );
  state = movePhysicalDeskItemToDisplaced(state, id(40, 7));
  state = movePhysicalDeskItemToDisplaced(state, id(40, 8));
  const payload = buildPhysicalDeskApplyPayload("liga_portugal_v1", state);
  assert.deepEqual(payload.faixaArrivalBankItemIds, [id(40, 6)]);
  assert.deepEqual(
    payload.displacedArrivalBankItemIds,
    [id(40, 8), id(40, 7)],
  );
});

test("artigo que sai e regressa exatamente ao baseline não é arrival", () => {
  let state = createPhysicalDeskState(workspace(5));
  const baselineZone = state.current.zones[0].id;
  state = movePhysicalDeskItemToSlot(state, id(40, 2), {
    placementType: "faixa",
    zoneId: null,
    slotPosition: 3,
  });
  state = movePhysicalDeskItemToSlot(state, id(40, 2), {
    placementType: "zone",
    zoneId: baselineZone,
    slotPosition: 2,
  });
  const payload = buildPhysicalDeskApplyPayload("liga_portugal_v1", state);
  assert.deepEqual(payload.faixaArrivalBankItemIds, []);
});

test("serializer rejeita arrival novo sem relógio local em vez de inventar ordem", () => {
  const state = createPhysicalDeskState(workspace(5));
  const invalid = {
    ...state,
    current: {
      ...state.current,
      placements: [...state.current.placements, {
        bankItemId: id(40, 6),
        placementType: "faixa" as const,
        zoneId: null,
        slotPosition: 3,
      }],
      faixaArrivalBankItemIds: [],
    },
  };
  assert.throws(
    () => buildPhysicalDeskApplyPayload("liga_portugal_v1", invalid),
    /faixa-arrivals-incomplete/,
  );
});

test("Vídeo local inativo com highlight falha sem apagar o placement", () => {
  const state = changePhysicalDeskPresentation(
    createPhysicalDeskState(workspace(5)),
    { videoModuleActive: false },
  );
  assert.throws(
    () => buildPhysicalDeskApplyPayload("liga_portugal_v1", state),
    /video-highlight-inactive/,
  );
  assert.equal(
    state.current.placements.some((placement) => placement.placementType === "video_highlight"),
    true,
  );
});

test("parser físico recusa campos legacy e RPC faz apenas tradução de casing", () => {
  const payload = buildPhysicalDeskApplyPayload(
    "liga_portugal_v1",
    createPhysicalDeskState(workspace(6)),
  );
  assert.throws(
    () => parsePhysicalDeskApplyPayload({ ...payload, expectedRevision: 4 }),
    /payload-shape-invalid/,
  );
  assert.throws(
    () => parsePhysicalDeskApplyPayload({
      ...payload,
      expectedPhysicalStateToken: ` ${TOKEN} `,
    }),
    /state-token-invalid/,
  );
  const rpc = physicalDeskApplyRpcArguments(MATCHDAY_ID, payload);
  assert.equal(rpc.p_expected_physical_state_token, TOKEN);
  assert.equal(rpc.p_latest_companion_zone_id, null);
  assert.deepEqual(rpc.p_zones[0], {
    id: id(20, 1),
    public_title: "Zona física 1",
    public_title_color: null,
    visual_family: "six_news",
  });
  assert.deepEqual(rpc.p_blocks[0], {
    id: id(30, 1),
    block_type: "zone",
    zone_id: id(20, 1),
    sort_order: 1,
  });
  assert.equal("p_expected_revision" in rpc, false);
  assert.equal("p_expected_state_token" in rpc, false);
  assert.equal("p_vacant_zone_slots" in rpc, false);
});

test("five columns: independent titles/colours, partial positions, reset and Apply payload", () => {
  let state = createPhysicalDeskState(workspace(0));
  for (let i = 0; i < 5; i++) state = createPhysicalDeskZone(state, {
    publicTitle: "Coluna " + i, visualFamily: "five_news_column",
  });
  const ids = state.current.zones.map((zone) => zone.id);
  state = changePhysicalDeskZone(state, ids[0], { publicTitleColor: "#d71920" });
  state = changePhysicalDeskZone(state, ids[1], { publicTitleColor: "#008a44" });
  state = changePhysicalDeskZone(state, ids[0], { publicTitleColor: "#aabbcc", publicTitle: "Título manual" });
  state = movePhysicalDeskItemToSlot(state, id(40, 1), { placementType: "zone", zoneId: ids[0], slotPosition: 3 });
  let payload = buildPhysicalDeskApplyPayload("liga_portugal_v1", state);
  assert.deepEqual(payload.zones.map((zone) => zone.publicTitleColor), ["#AABBCC", "#008A44", null, null, null]);
  assert.deepEqual(payload.zones.map((zone) => zone.publicTitle), ["Título manual", "Coluna 1", "Coluna 2", "Coluna 3", "Coluna 4"]);
  assert.equal(payload.placements[0].slotPosition, 3);
  assert.equal(physicalDeskApplyRpcArguments(MATCHDAY_ID, payload).p_zones[1].public_title_color, "#008A44");
  assert.throws(() => changePhysicalDeskZone(state, ids[0], { publicTitleColor: "red" }), /color-invalid/);
  assert.throws(() => parsePhysicalDeskApplyPayload({ ...payload, zones: payload.zones.map((zone, i) => i ? zone : { ...zone, publicTitleColor: "#ABC" }) }), /color-invalid/);
  state = changePhysicalDeskZone(state, ids[0], { publicTitleColor: null });
  payload = buildPhysicalDeskApplyPayload("liga_portugal_v1", state);
  assert.equal(payload.zones[0].publicTitleColor, null);
  state = movePhysicalDeskItemToDisplaced(state, id(40, 1));
  state = deletePhysicalDeskZone(state, ids[0]);
  assert.equal(state.current.zones.length, 4);
  assert.ok(state.current.displacedBankItemIds.includes(id(40, 1)));
});

test("column host: direct association, manipulated payload and current host conversion rejected; final-state relocation allowed", () => {
  let state = createPhysicalDeskState(workspace(2));
  const first = state.current.zones[0].id;
  const second = state.current.zones[1].id;
  state = changePhysicalDeskLatestPlacement(state, { kind: "zone", zoneId: first });
  assert.throws(() => changePhysicalDeskZone(state, first, { visualFamily: "five_news_column" }), /host-ineligible/);
  const payload = buildPhysicalDeskApplyPayload("liga_portugal_v1", state);
  const converted = payload.zones.map((zone) => zone.id === first ? { ...zone, visualFamily: "five_news_column" } : zone);
  assert.throws(() => parsePhysicalDeskApplyPayload({ ...payload, zones: converted }), /host-ineligible/);
  const relocated = parsePhysicalDeskApplyPayload({ ...payload, zones: converted, latestCompanionZoneId: second });
  assert.equal(relocated.zones[0].visualFamily, "five_news_column");
  for (const latest_zone_placement of ["top", "hidden"]) {
    assert.equal(parsePhysicalDeskApplyPayload({ ...payload, zones: converted, latestCompanionZoneId: null,
      presentation: { ...payload.presentation, latest_zone_placement } }).latestCompanionZoneId, null);
  }
  state = changePhysicalDeskLatestPlacement(state, { kind: "zone", zoneId: second });
  state = changePhysicalDeskZone(state, first, { visualFamily: "five_news_column" });
  assert.throws(() => changePhysicalDeskLatestPlacement(state, { kind: "zone", zoneId: first }), /host-ineligible/);
});

test("five-slot zone keeps normal Bank, full placement, reorder, displacement and deletion behavior", () => {
  let state = createPhysicalDeskZone(createPhysicalDeskState(workspace(0)), {
    publicTitle: "Coluna", visualFamily: "five_news_column", publicTitleColor: "#D71920",
  });
  const zoneId = state.current.zones[0].id;
  const itemIds = [1, 2, 3, 4, 5].map((i) => id(40, i));
  state = bulkMovePhysicalDeskItemsToBank(state, itemIds);
  assert.ok(itemIds.every((item) => state.current.explicitBankItemIds.includes(item)));
  state = bulkMovePhysicalDeskItemsToZone(state, itemIds, zoneId, 1);
  assert.deepEqual(state.current.placements.map((item) => item.slotPosition), [1, 2, 3, 4, 5]);
  assert.ok(itemIds.every((item) => !state.current.explicitBankItemIds.includes(item)));
  const block = state.current.blocks.find((candidate) => candidate.kind === "zone")!;
  const initialOrder = state.current.blocks.map((candidate) => candidate.id);
  state = movePhysicalDeskBlock(state, block, "up");
  assert.notDeepEqual(state.current.blocks.map((candidate) => candidate.id), initialOrder);
  state = movePhysicalDeskBlock(state, block, "down");
  assert.deepEqual(state.current.blocks.map((candidate) => candidate.id), initialOrder);
  assert.equal(parsePhysicalDeskApplyPayload(buildPhysicalDeskApplyPayload("liga_portugal_v1", state)).placements.length, 5);
  assert.throws(() => movePhysicalDeskItemToSlot(state, id(40, 6), {
    placementType: "zone", zoneId, slotPosition: 6,
  }), /target-zone-slot-invalid/);
  state = deletePhysicalDeskZone(state, zoneId);
  assert.equal(state.current.placements.length, 0);
  assert.ok(itemIds.every((item) => state.current.displacedBankItemIds.includes(item)));
  state = bulkMovePhysicalDeskItemsToBank(state, itemIds);
  assert.ok(itemIds.every((item) => state.current.explicitBankItemIds.includes(item)));
});
