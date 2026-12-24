import assert from "node:assert/strict";
import test from "node:test";

import {
  bulkMovePhysicalDeskItemsToZone,
  changePhysicalDeskPresentation,
  changePhysicalDeskZone,
  createPhysicalDeskZone,
  createPhysicalDeskState,
  deletePhysicalDeskZone,
  movePhysicalDeskBlock,
  movePhysicalDeskItemToBank,
  movePhysicalDeskItemToDisplaced,
  movePhysicalDeskItemToFaixaTop,
  movePhysicalDeskItemToSlot,
  movePhysicalDeskRailBlock,
  movePhysicalDeskZone,
  physicalDeskFaixaSlots,
  physicalDeskHasChanges,
  physicalDeskPlacementForBankItem,
  physicalDeskPlacementsOfType,
  physicalDeskZoneSlots,
  resetPhysicalDeskState,
  synchronizePhysicalDeskClassificationCorrection,
  undoPhysicalDeskState,
} from "./editorial-matchday-live-layout-desk-state";
import {
  parseLiveLayoutBlockId,
  parseLiveLayoutZoneId,
} from "./editorial-matchday-live-layout-physical";
import type { LiveLayoutWorkspaceState } from "./editorial-matchday-live-layout-workspace";

const MATCHDAY_ID = "10000000-0000-4000-8000-000000000001";
const NOW = "2026-09-04T13:00:00.000Z";

function zoneId(index: number) {
  return parseLiveLayoutZoneId(
    `20000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
  );
}

function bankId(index: number) {
  return `30000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
}

function workspace(zoneCount: number, itemCount = 3): LiveLayoutWorkspaceState {
  const zones = Array.from({ length: zoneCount }, (_, index) => ({
    id: zoneId(index + 1),
    publicTitle: `Zona física ${index + 1}`,
    visualFamily: "six_news" as const,
    capacity: 6,
    sortOrder: index + 2,
    items: [],
  }));
  const blocks = [
    {
      id: parseLiveLayoutBlockId("50000000-0000-4000-8000-000000000001"),
      kind: "latest" as const,
      sortOrder: zoneCount + 2,
    },
    ...zones.map((zone, index) => ({
      id: parseLiveLayoutBlockId(
        `50000000-0000-4000-8000-${String(index + 2).padStart(12, "0")}`,
      ),
      kind: "zone" as const,
      zoneId: zone.id,
      sortOrder: zoneCount - index + 1,
    })),
    {
      id: parseLiveLayoutBlockId(
        `50000000-0000-4000-8000-${String(zoneCount + 2).padStart(12, "0")}`,
      ),
      kind: "video" as const,
      sortOrder: 1,
    },
  ];
  const bankItems = Array.from({ length: itemCount }, (_, index) => ({
    id: bankId(index + 1),
    sourceType: "editorial_article",
    sourceId: `40000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    status: "active",
    label: `Item ${index + 1}`,
    title: `Notícia ${index + 1}`,
    subtitle: null,
    imageUrl: null,
    linkUrl: null,
    automaticEligible: true,
    editoriallyWorkedAt: null,
    classification: {
      key: "benfica" as const,
      source: "test",
      classifiedAt: NOW,
    },
    continuitySourceMatchdayId: null,
    continuitySourceCompositionId: null,
    isExplicitBank: false,
  }));
  return {
    matchdayId: MATCHDAY_ID,
    stateToken: "physical-token",
    zones,
    blocks,
    placements: [],
    bankItems,
    memory: [],
    explicitBankItemIds: [],
    displacedBankItemIds: [],
    workedBankItemIds: [],
    workspaceSettings: null,
    physicalCutover: null,
  };
}

function state(zoneCount: number, itemCount = 3) {
  return stateFromWorkspace(workspace(zoneCount, itemCount));
}

function stateFromWorkspace(source: LiveLayoutWorkspaceState) {
  return createPhysicalDeskState(source, {
    faixaPublicTitle: "",
    headlineTitleColor: null,
    latestZonePlacement: "top",
    latestZoneTitle: "Últimas",
    videoModuleActive: true,
    roundupVideoHeading: "A JORNADA EM VÍDEO",
    videoHighlightSectionTitle: "DESTAQUE DA JORNADA",
  });
}

function stateWithBaselinePlacement() {
  const source = workspace(2);
  return stateFromWorkspace({
    ...source,
    placements: [{
      id: "60000000-0000-4000-8000-000000000001",
      bankItemId: bankId(1),
      placementType: "zone",
      zoneId: zoneId(1),
      slotPosition: 3,
      createdAt: NOW,
      updatedAt: NOW,
    }],
    bankItems: source.bankItems.map((item) => item.id === bankId(1)
      ? { ...item, editoriallyWorkedAt: NOW }
      : item),
    workedBankItemIds: [bankId(1)],
  });
}

function stateWithBaselineDisplaced() {
  const source = workspace(1);
  return stateFromWorkspace({
    ...source,
    memory: [{
      bankItemId: bankId(1),
      memoryKind: "displaced",
      recordedAt: NOW,
    }],
    bankItems: source.bankItems.map((item) => item.id === bankId(1)
      ? { ...item, editoriallyWorkedAt: NOW }
      : item),
    displacedBankItemIds: [bankId(1)],
    workedBankItemIds: [bankId(1)],
  });
}

function stateWithBaselineOpening() {
  const source = workspace(1, 7);
  const placements: LiveLayoutWorkspaceState["placements"] = [
    ...Array.from({ length: 5 }, (_, index) => ({
      id: `60000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
      bankItemId: bankId(index + 1),
      placementType: "opening" as const,
      zoneId: null,
      slotPosition: index + 1,
      createdAt: NOW,
      updatedAt: NOW,
    })),
    {
      id: "60000000-0000-4000-8000-000000000006",
      bankItemId: bankId(6),
      placementType: "zone",
      zoneId: zoneId(1),
      slotPosition: 3,
      createdAt: NOW,
      updatedAt: NOW,
    },
    {
      id: "60000000-0000-4000-8000-000000000007",
      bankItemId: bankId(7),
      placementType: "faixa",
      zoneId: null,
      slotPosition: 1,
      createdAt: NOW,
      updatedAt: NOW,
    },
  ];
  return stateFromWorkspace({
    ...source,
    placements,
    bankItems: source.bankItems.map((item) => ({ ...item, editoriallyWorkedAt: NOW })),
    workedBankItemIds: placements.map((placement) => placement.bankItemId),
  });
}

test("create gera UUIDs, nasce vazio, entra no fim e fica dirty", () => {
  const initial = state(1);
  const previousMaximumOrder = Math.max(
    ...initial.current.blocks.map((block) => block.sortOrder),
  );
  const created = createPhysicalDeskZone(initial, {
    publicTitle: "  Nova zona física  ",
    visualFamily: "five_news_balanced",
  });
  const createdZone = created.current.zones.find((zone) => (
    !initial.current.zones.some((candidate) => candidate.id === zone.id)
  ));
  assert.ok(createdZone);
  const createdBlock = created.current.blocks.find((block) => (
    block.kind === "zone" && block.zoneId === createdZone.id
  ));
  assert.ok(createdBlock);
  assert.match(createdZone.id, /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u);
  assert.match(createdBlock.id, /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u);
  assert.notEqual(createdZone.id, createdBlock.id);
  assert.equal(createdZone.publicTitle, "Nova zona física");
  assert.equal(createdZone.visualFamily, "five_news_balanced");
  assert.equal(createdZone.capacity, 5);
  assert.equal(createdBlock.sortOrder, previousMaximumOrder + 1);
  assert.equal(
    created.current.placements.some((placement) => placement.zoneId === createdZone.id),
    false,
  );
  assert.equal(physicalDeskHasChanges(created), true);
  assert.deepEqual(created.current.bankItems, initial.current.bankItems);
});

test("create aceita zona sem título público", () => {
  const initial = state(1);
  const created = createPhysicalDeskZone(initial, {
    publicTitle: "   ",
    visualFamily: "four_news",
  });

  const createdZone = created.current.zones.find((zone) => (
    !initial.current.zones.some((candidate) => candidate.id === zone.id)
  ));

  assert.ok(createdZone);
  assert.equal(createdZone.publicTitle, "");
  assert.equal(createdZone.visualFamily, "four_news");
  assert.equal(createdZone.capacity, 4);
});

test("Undo e Reset removem uma zona acabada de criar", () => {
  const initial = state(1);
  const created = createPhysicalDeskZone(initial, {
    publicTitle: "Nova zona",
    visualFamily: "six_news",
  });
  const undone = undoPhysicalDeskState(created);
  const reset = resetPhysicalDeskState(created);

  assert.deepEqual(undone.current, initial.current);
  assert.equal(physicalDeskHasChanges(undone), false);
  assert.deepEqual(reset.current, initial.baseline);
  assert.equal(physicalDeskHasChanges(reset), false);
});

test("delete de zona vazia remove zona e block sem referências internas", () => {
  const initial = state(2);
  const deleted = deletePhysicalDeskZone(initial, zoneId(2));

  assert.equal(deleted.current.zones.some((zone) => zone.id === zoneId(2)), false);
  assert.equal(deleted.current.blocks.some((block) => (
    block.kind === "zone" && block.zoneId === zoneId(2)
  )), false);
  assert.equal(deleted.current.placements.some((placement) => (
    placement.zoneId === zoneId(2)
  )), false);
  assert.deepEqual(deleted.current.displacedBankItemIds, []);
  assert.equal(physicalDeskHasChanges(deleted), true);
});

test("delete ocupado transforma o item em DESALOJADA, nunca Banco nem NOVA", () => {
  const initial = stateWithBaselinePlacement();
  const deleted = deletePhysicalDeskZone(initial, zoneId(1));

  assert.equal(physicalDeskPlacementForBankItem(deleted, bankId(1)), null);
  assert.deepEqual(deleted.current.displacedBankItemIds, [bankId(1)]);
  assert.deepEqual(deleted.current.displacedArrivalBankItemIds, [bankId(1)]);
  assert.equal(deleted.current.explicitBankItemIds.includes(bankId(1)), false);
  assert.equal(deleted.current.workedBankItemIds.includes(bankId(1)), true);
  assert.deepEqual(deleted.current.memory, [{
    bankItemId: bankId(1),
    memoryKind: "displaced",
    recordedAt: null,
  }]);
  assert.deepEqual(deleted.current.bankItems, initial.current.bankItems);
});

test("mover antes do delete preserva o destino final sobrevivente", () => {
  let current = state(2);
  current = movePhysicalDeskItemToSlot(current, bankId(1), {
    placementType: "zone", zoneId: zoneId(1), slotPosition: 1,
  });
  current = movePhysicalDeskItemToSlot(current, bankId(1), {
    placementType: "zone", zoneId: zoneId(2), slotPosition: 4,
  });
  current = deletePhysicalDeskZone(current, zoneId(1));

  assert.deepEqual(physicalDeskPlacementForBankItem(current, bankId(1)), {
    bankItemId: bankId(1),
    placementType: "zone",
    zoneId: zoneId(2),
    slotPosition: 4,
  });
  assert.equal(current.current.displacedBankItemIds.includes(bankId(1)), false);
  assert.equal(current.current.displacedArrivalBankItemIds.includes(bankId(1)), false);
});

test("Bank para zona e delete termina em DESALOJADA", () => {
  let current = movePhysicalDeskItemToBank(state(1), bankId(1));
  current = movePhysicalDeskItemToSlot(current, bankId(1), {
    placementType: "zone", zoneId: zoneId(1), slotPosition: 2,
  });
  current = deletePhysicalDeskZone(current, zoneId(1));

  assert.deepEqual(current.current.displacedBankItemIds, [bankId(1)]);
  assert.deepEqual(current.current.displacedArrivalBankItemIds, [bankId(1)]);
  assert.equal(current.current.explicitBankItemIds.includes(bankId(1)), false);
  assert.equal(current.current.workedBankItemIds.includes(bankId(1)), true);
});

test("baseline DESALOJADA regressa sem arrival falsa e recupera a memória", () => {
  const initial = stateWithBaselineDisplaced();
  const placed = movePhysicalDeskItemToSlot(initial, bankId(1), {
    placementType: "zone", zoneId: zoneId(1), slotPosition: 5,
  });
  const deleted = deletePhysicalDeskZone(placed, zoneId(1));

  assert.deepEqual(deleted.current.displacedBankItemIds, [bankId(1)]);
  assert.deepEqual(deleted.current.displacedArrivalBankItemIds, []);
  assert.deepEqual(deleted.current.memory, [{
    bankItemId: bankId(1),
    memoryKind: "displaced",
    recordedAt: NOW,
  }]);
});

test("Undo delete recupera o draft anterior e Reset recupera o baseline", () => {
  const initial = stateWithBaselineDisplaced();
  const placed = movePhysicalDeskItemToSlot(initial, bankId(1), {
    placementType: "zone", zoneId: zoneId(1), slotPosition: 5,
  });
  const deleted = deletePhysicalDeskZone(placed, zoneId(1));
  const undone = undoPhysicalDeskState(deleted);
  const reset = resetPhysicalDeskState(deleted);

  assert.deepEqual(undone.current, placed.current);
  assert.equal(
    physicalDeskPlacementForBankItem(undone, bankId(1))?.slotPosition,
    5,
  );
  assert.deepEqual(reset.current, initial.baseline);
  assert.equal(physicalDeskHasChanges(reset), false);
});

test("aceita cardinalidade física 0, 1, 5, 6 e superior a 6", () => {
  for (const count of [0, 1, 5, 6, 8]) {
    const current = state(count);
    assert.equal(current.current.zones.length, count);
    assert.equal(
      current.current.blocks.filter((block) => block.kind === "zone").length,
      count,
    );
  }
});

test("preserva a ordem arbitrária dos blocks físicos", () => {
  const current = state(3);
  assert.deepEqual(
    current.current.blocks.map((block) => block.kind),
    ["video", "zone", "zone", "zone", "latest"],
  );
  const moved = movePhysicalDeskBlock(current, current.current.blocks[1], "down");
  assert.notDeepEqual(moved.current.blocks, current.current.blocks);
});

test("move zonas nos dois sentidos através de blocos intercalados sem os deslocar", () => {
  const source = workspace(3);
  const zoneBlocks = source.blocks.filter((block) => block.kind === "zone");
  const latestBlock = source.blocks.find((block) => block.kind === "latest");
  const videoBlock = source.blocks.find((block) => block.kind === "video");
  assert.ok(latestBlock && videoBlock);
  const current = stateFromWorkspace({
    ...source,
    blocks: [zoneBlocks[0], latestBlock, zoneBlocks[1], videoBlock, zoneBlocks[2]].map(
      (block, index) => ({ ...block, sortOrder: index + 1 }),
    ),
  });
  const beforeKinds = current.current.blocks.map((block) => block.kind);
  const beforeFixedBlocks = current.current.blocks
    .filter((block) => block.kind !== "zone")
    .map((block) => ({ id: block.id, sortOrder: block.sortOrder }));
  const beforeZones = current.current.blocks.flatMap((block) => (
    block.kind === "zone" ? [block.zoneId] : []
  ));

  const moved = movePhysicalDeskZone(current, beforeZones[0], "down");

  assert.deepEqual(moved.current.blocks.map((block) => block.kind), beforeKinds);
  assert.deepEqual(
    moved.current.blocks.flatMap((block) => (
      block.kind === "zone" ? [block.zoneId] : []
    )),
    [beforeZones[1], beforeZones[0], beforeZones[2]],
  );
  assert.deepEqual(
    moved.current.blocks
      .filter((block) => block.kind !== "zone")
      .map((block) => ({ id: block.id, sortOrder: block.sortOrder })),
    beforeFixedBlocks,
  );
  assert.equal(moved.history.length, 1);
  assert.equal(physicalDeskHasChanges(moved), true);

  const restored = movePhysicalDeskZone(moved, beforeZones[0], "up");
  assert.deepEqual(
    restored.current.blocks.flatMap((block) => (
      block.kind === "zone" ? [block.zoneId] : []
    )),
    beforeZones,
  );
  assert.equal(movePhysicalDeskZone(current, beforeZones[0], "up"), current);
  assert.equal(movePhysicalDeskZone(current, beforeZones[2], "down"), current);
});

test("move zone e video um passo visível na rail ignorando latest", () => {
  const source = workspace(3);
  const zoneBlocks = source.blocks.filter((block) => block.kind === "zone");
  const latestBlock = source.blocks.find((block) => block.kind === "latest");
  const videoBlock = source.blocks.find((block) => block.kind === "video");
  assert.ok(latestBlock && videoBlock);
  const current = stateFromWorkspace({
    ...source,
    blocks: [zoneBlocks[0], latestBlock, videoBlock, zoneBlocks[1], zoneBlocks[2]].map(
      (block, index) => ({ ...block, sortOrder: index + 1 }),
    ),
    placements: [{
      id: "60000000-0000-4000-8000-000000000002",
      bankItemId: bankId(1),
      placementType: "video_highlight",
      zoneId: null,
      slotPosition: 1,
      createdAt: NOW,
      updatedAt: NOW,
    }],
  });
  const visibleBlockIds = (desk: typeof current) => desk.current.blocks
    .filter((block) => block.kind === "zone" || block.kind === "video")
    .map((block) => block.id);
  const initialVisibleBlockIds = visibleBlockIds(current);
  const initialLatestOrder = current.current.blocks.find(
    (block) => block.id === latestBlock.id,
  )?.sortOrder;

  const videoMovedUp = movePhysicalDeskRailBlock(current, videoBlock.id, "up");
  assert.deepEqual(visibleBlockIds(videoMovedUp), [
    videoBlock.id,
    zoneBlocks[0].id,
    zoneBlocks[1].id,
    zoneBlocks[2].id,
  ]);
  assert.equal(
    videoMovedUp.current.blocks.find((block) => block.id === latestBlock.id)?.sortOrder,
    initialLatestOrder,
  );

  const videoMovedDown = movePhysicalDeskRailBlock(current, videoBlock.id, "down");
  assert.deepEqual(visibleBlockIds(videoMovedDown), [
    zoneBlocks[0].id,
    zoneBlocks[1].id,
    videoBlock.id,
    zoneBlocks[2].id,
  ]);

  const zoneMovedDown = movePhysicalDeskRailBlock(current, zoneBlocks[0].id, "down");
  assert.deepEqual(visibleBlockIds(zoneMovedDown), [
    videoBlock.id,
    zoneBlocks[0].id,
    zoneBlocks[1].id,
    zoneBlocks[2].id,
  ]);

  assert.equal(
    movePhysicalDeskRailBlock(current, zoneBlocks[0].id, "up"),
    current,
  );
  assert.equal(
    movePhysicalDeskRailBlock(current, zoneBlocks[2].id, "down"),
    current,
  );
  assert.equal(
    movePhysicalDeskRailBlock(current, latestBlock.id, "up"),
    current,
  );
  assert.deepEqual(initialVisibleBlockIds, [
    zoneBlocks[0].id,
    videoBlock.id,
    zoneBlocks[1].id,
    zoneBlocks[2].id,
  ]);
  const { blocks: initialBlocks, ...initialContent } = current.current;
  const { blocks: movedBlocks, ...movedContent } = videoMovedUp.current;
  assert.notDeepEqual(movedBlocks, initialBlocks);
  assert.deepEqual(movedContent, initialContent);
  assert.equal(videoMovedUp.history.length, 1);
  assert.equal(physicalDeskHasChanges(videoMovedUp), true);
});

test("movimento usa LiveLayoutZoneId e vagas são ausência de placement", () => {
  const initial = state(2);
  const moved = movePhysicalDeskItemToSlot(initial, bankId(1), {
    placementType: "zone",
    zoneId: zoneId(2),
    slotPosition: 3,
  });
  assert.equal(physicalDeskPlacementForBankItem(moved, bankId(1))?.zoneId, zoneId(2));
  assert.equal(physicalDeskZoneSlots(moved, zoneId(2))[1].placement, null);
  assert.equal(physicalDeskZoneSlots(moved, zoneId(2))[2].placement?.bankItemId, bankId(1));
  assert.equal(physicalDeskZoneSlots(moved, zoneId(2))[5].placement, null);
  assert.equal("vacantZoneSlots" in moved.current, false);
});

test("swap físico não compacta nem redistribui", () => {
  let current = state(1);
  current = movePhysicalDeskItemToSlot(current, bankId(1), {
    placementType: "zone", zoneId: zoneId(1), slotPosition: 1,
  });
  current = movePhysicalDeskItemToSlot(current, bankId(2), {
    placementType: "zone", zoneId: zoneId(1), slotPosition: 4,
  });
  current = movePhysicalDeskItemToSlot(current, bankId(1), {
    placementType: "zone", zoneId: zoneId(1), slotPosition: 4,
  });
  assert.equal(physicalDeskZoneSlots(current, zoneId(1))[0].placement?.bankItemId, bankId(2));
  assert.equal(physicalDeskZoneSlots(current, zoneId(1))[3].placement?.bankItemId, bankId(1));
  assert.equal(physicalDeskZoneSlots(current, zoneId(1))[1].placement, null);
  assert.equal(physicalDeskZoneSlots(current, zoneId(1))[2].placement, null);
});

test("zona e Abertura desalojam apenas a ocupante do destino", () => {
  let zoneToOpening = state(1, 2);
  zoneToOpening = movePhysicalDeskItemToSlot(zoneToOpening, bankId(1), {
    placementType: "zone", zoneId: zoneId(1), slotPosition: 1,
  });
  zoneToOpening = movePhysicalDeskItemToSlot(zoneToOpening, bankId(2), {
    placementType: "opening", zoneId: null, slotPosition: 1,
  });
  zoneToOpening = movePhysicalDeskItemToSlot(zoneToOpening, bankId(1), {
    placementType: "opening", zoneId: null, slotPosition: 1,
  });

  assert.equal(physicalDeskPlacementForBankItem(zoneToOpening, bankId(1))?.placementType, "opening");
  assert.equal(physicalDeskPlacementForBankItem(zoneToOpening, bankId(2)), null);
  assert.deepEqual(zoneToOpening.current.displacedBankItemIds, [bankId(2)]);
  assert.equal(physicalDeskZoneSlots(zoneToOpening, zoneId(1))[0].placement, null);

  let openingToZone = state(1, 2);
  openingToZone = movePhysicalDeskItemToSlot(openingToZone, bankId(1), {
    placementType: "opening", zoneId: null, slotPosition: 1,
  });
  openingToZone = movePhysicalDeskItemToSlot(openingToZone, bankId(2), {
    placementType: "zone", zoneId: zoneId(1), slotPosition: 1,
  });
  openingToZone = movePhysicalDeskItemToSlot(openingToZone, bankId(1), {
    placementType: "zone", zoneId: zoneId(1), slotPosition: 1,
  });

  assert.equal(physicalDeskPlacementForBankItem(openingToZone, bankId(1))?.placementType, "zone");
  assert.equal(physicalDeskPlacementForBankItem(openingToZone, bankId(2)), null);
  assert.deepEqual(openingToZone.current.displacedBankItemIds, [bankId(2)]);
  assert.equal(physicalDeskPlacementsOfType(openingToZone, "opening").length, 0);
});

test("candidata de Bank substitui destino ocupado e desaloja a ocupante", () => {
  let current = state(1, 2);
  current = movePhysicalDeskItemToSlot(current, bankId(1), {
    placementType: "zone", zoneId: zoneId(1), slotPosition: 2,
  });
  current = movePhysicalDeskItemToBank(current, bankId(2));
  current = movePhysicalDeskItemToSlot(current, bankId(2), {
    placementType: "zone", zoneId: zoneId(1), slotPosition: 2,
  });

  assert.equal(physicalDeskPlacementForBankItem(current, bankId(2))?.slotPosition, 2);
  assert.equal(physicalDeskPlacementForBankItem(current, bankId(1)), null);
  assert.deepEqual(current.current.displacedBankItemIds, [bankId(1)]);
  assert.equal(current.current.explicitBankItemIds.includes(bankId(2)), false);
});

test("bulk move mantém buracos e desaloja apenas ocupantes dos destinos", () => {
  let current = state(2);
  current = movePhysicalDeskItemToSlot(current, bankId(1), {
    placementType: "zone", zoneId: zoneId(1), slotPosition: 1,
  });
  current = movePhysicalDeskItemToSlot(current, bankId(2), {
    placementType: "zone", zoneId: zoneId(2), slotPosition: 3,
  });
  current = movePhysicalDeskItemToSlot(current, bankId(3), {
    placementType: "zone", zoneId: zoneId(2), slotPosition: 4,
  });
  current = bulkMovePhysicalDeskItemsToZone(
    current,
    [bankId(1), bankId(2)],
    zoneId(2),
    3,
  );
  assert.equal(physicalDeskZoneSlots(current, zoneId(1))[0].placement, null);
  assert.equal(physicalDeskZoneSlots(current, zoneId(2))[2].placement?.bankItemId, bankId(1));
  assert.equal(physicalDeskZoneSlots(current, zoneId(2))[3].placement?.bankItemId, bankId(2));
  assert.deepEqual(current.current.displacedBankItemIds, [bankId(3)]);
});

test("Bank e Desalojadas são estados exclusivos", () => {
  let current = state(1);
  current = movePhysicalDeskItemToBank(current, bankId(1));
  assert.deepEqual(current.current.explicitBankItemIds, [bankId(1)]);
  current = movePhysicalDeskItemToDisplaced(current, bankId(1));
  assert.deepEqual(current.current.explicitBankItemIds, []);
  assert.deepEqual(current.current.displacedBankItemIds, [bankId(1)]);
  assert.deepEqual(current.current.memory, [{
    bankItemId: bankId(1),
    memoryKind: "displaced",
    recordedAt: null,
  }]);
});

test("candidata Nova para Desalojadas fica apenas no draft e Undo ou Reset restauram Novas", () => {
  const initial = stateWithBaselinePlacement();
  const candidateId = bankId(2);
  const displaced = movePhysicalDeskItemToDisplaced(initial, candidateId);

  assert.equal(physicalDeskPlacementForBankItem(displaced, candidateId), null);
  assert.deepEqual(displaced.current.placements, initial.current.placements);
  assert.deepEqual(displaced.current.explicitBankItemIds, []);
  assert.deepEqual(displaced.current.displacedBankItemIds, [candidateId]);
  assert.deepEqual(displaced.current.displacedArrivalBankItemIds, [candidateId]);
  assert.deepEqual(displaced.current.memory, [{
    bankItemId: candidateId,
    memoryKind: "displaced",
    recordedAt: null,
  }]);
  assert.equal(displaced.current.workedBankItemIds.includes(candidateId), true);
  assert.equal(physicalDeskHasChanges(displaced), true);
  assert.equal(displaced.history.length, 1);
  assert.deepEqual(displaced.baseline, initial.baseline);
  assert.deepEqual(displaced.current.bankItems, initial.current.bankItems);
  assert.equal(displaced.physicalStateToken, initial.physicalStateToken);
  assert.equal(physicalDeskHasChanges(initial), false);

  for (const restored of [undoPhysicalDeskState(displaced), resetPhysicalDeskState(displaced)]) {
    assert.deepEqual(restored.current, initial.baseline);
    assert.equal(physicalDeskHasChanges(restored), false);
    assert.deepEqual(restored.current.displacedBankItemIds, []);
    assert.deepEqual(restored.current.explicitBankItemIds, []);
  }
});

test("candidata classificada do Bank para Desalojadas preserva composição e restaura Bank com Undo ou Reset", () => {
  const source = workspace(1);
  const candidateId = bankId(2);
  const initial = stateFromWorkspace({
    ...source,
    bankItems: source.bankItems.map((item) => item.id === candidateId
      ? { ...item, isExplicitBank: true, editoriallyWorkedAt: NOW }
      : item),
    explicitBankItemIds: [candidateId],
    workedBankItemIds: [candidateId],
  });
  const displaced = movePhysicalDeskItemToDisplaced(initial, candidateId);

  assert.equal(physicalDeskPlacementForBankItem(displaced, candidateId), null);
  assert.deepEqual(displaced.current.placements, initial.current.placements);
  assert.deepEqual(displaced.current.explicitBankItemIds, []);
  assert.deepEqual(displaced.current.displacedBankItemIds, [candidateId]);
  assert.deepEqual(displaced.current.displacedArrivalBankItemIds, [candidateId]);
  assert.deepEqual(displaced.current.memory, [{
    bankItemId: candidateId,
    memoryKind: "displaced",
    recordedAt: null,
  }]);
  assert.equal(physicalDeskHasChanges(displaced), true);
  assert.equal(displaced.history.length, 1);
  assert.deepEqual(displaced.baseline, initial.baseline);
  assert.deepEqual(displaced.current.bankItems, initial.current.bankItems);
  assert.equal(displaced.physicalStateToken, initial.physicalStateToken);
  assert.equal(physicalDeskHasChanges(initial), false);

  for (const restored of [undoPhysicalDeskState(displaced), resetPhysicalDeskState(displaced)]) {
    assert.deepEqual(restored.current, initial.baseline);
    assert.equal(physicalDeskHasChanges(restored), false);
    assert.deepEqual(restored.current.displacedBankItemIds, []);
    assert.deepEqual(restored.current.explicitBankItemIds, [candidateId]);
  }
});

test("zona para Desalojadas fica pendente e Undo limpa a alteração sem Apply", () => {
  const initial = stateWithBaselinePlacement();
  const displaced = movePhysicalDeskItemToDisplaced(initial, bankId(1));

  assert.equal(physicalDeskPlacementForBankItem(displaced, bankId(1)), null);
  assert.deepEqual(displaced.current.displacedBankItemIds, [bankId(1)]);
  assert.deepEqual(displaced.current.displacedArrivalBankItemIds, [bankId(1)]);
  assert.equal(physicalDeskHasChanges(displaced), true);
  assert.equal(displaced.history.length, 1);

  const undone = undoPhysicalDeskState(displaced);

  assert.deepEqual(undone.current, initial.current);
  assert.equal(physicalDeskHasChanges(undone), false);
  assert.equal(undone.history.length, 0);
  assert.deepEqual(undone.selectedBankItemIds, []);
});

for (const [index, label] of ["Manchete", "Notícia 1", "Notícia 2", "Notícia 3", "Contexto"].entries()) {
  test(`Abertura ${label} para Desalojadas deixa o slot vazio sem compactar e Undo ou Reset restauram`, () => {
    const initial = stateWithBaselineOpening();
    const slotPosition = index + 1;
    const displacedId = bankId(slotPosition);
    const displaced = movePhysicalDeskItemToDisplaced(initial, displacedId);

    assert.equal(physicalDeskPlacementForBankItem(displaced, displacedId), null);
    assert.equal(physicalDeskPlacementsOfType(displaced, "opening").length, 4);
    assert.equal(physicalDeskPlacementsOfType(displaced, "opening").some(
      (placement) => placement.slotPosition === slotPosition,
    ), false);
    assert.deepEqual(
      displaced.current.placements,
      initial.current.placements.filter((placement) => placement.bankItemId !== displacedId),
    );
    assert.deepEqual(displaced.current.displacedBankItemIds, [displacedId]);
    assert.deepEqual(displaced.current.displacedArrivalBankItemIds, [displacedId]);
    assert.deepEqual(displaced.current.explicitBankItemIds, []);
    assert.deepEqual(displaced.current.memory, [{
      bankItemId: displacedId,
      memoryKind: "displaced",
      recordedAt: null,
    }]);
    assert.equal(physicalDeskHasChanges(displaced), true);
    assert.deepEqual(displaced.history, [initial.current]);
    assert.deepEqual(displaced.baseline, initial.baseline);
    assert.deepEqual(displaced.current.bankItems, initial.current.bankItems);
    assert.deepEqual(displaced.current.workedBankItemIds, initial.current.workedBankItemIds);
    assert.deepEqual(displaced.current.zones, initial.current.zones);
    assert.deepEqual(displaced.current.blocks, initial.current.blocks);
    assert.deepEqual(
      displaced.current.presentation,
      slotPosition === 1
        ? {
            ...initial.current.presentation,
            headlineTitleColor: "#10151B",
          }
        : initial.current.presentation,
    );
    assert.equal(displaced.physicalStateToken, initial.physicalStateToken);
    assert.equal(physicalDeskHasChanges(initial), false);

    const undone = undoPhysicalDeskState(displaced);
    assert.deepEqual(undone.history, []);
    for (const restored of [undone, resetPhysicalDeskState(displaced)]) {
      assert.deepEqual(restored.current, initial.baseline);
      assert.equal(physicalDeskHasChanges(restored), false);
      assert.equal(physicalDeskPlacementForBankItem(restored, displacedId)?.slotPosition, slotPosition);
      assert.deepEqual(restored.current.displacedBankItemIds, []);
    }
  });
}

test("Abertura Contexto: Undo preserva o pendente anterior e Reset repõe todo o baseline", () => {
  const initial = stateWithBaselineOpening();
  const previousDraft = changePhysicalDeskZone(initial, zoneId(1), {
    publicTitle: "Título pendente anterior",
  });
  const displaced = movePhysicalDeskItemToDisplaced(previousDraft, bankId(5));

  assert.equal(displaced.history.length, 2);
  assert.equal(physicalDeskHasChanges(displaced), true);
  assert.deepEqual(displaced.current.zones, previousDraft.current.zones);
  assert.deepEqual(displaced.baseline, initial.baseline);

  const undone = undoPhysicalDeskState(displaced);
  assert.deepEqual(undone.current, previousDraft.current);
  assert.deepEqual(undone.history, previousDraft.history);
  assert.equal(physicalDeskHasChanges(undone), true);
  assert.equal(physicalDeskPlacementForBankItem(undone, bankId(5))?.slotPosition, 5);
  assert.deepEqual(undone.current.displacedBankItemIds, []);
  assert.deepEqual(undoPhysicalDeskState(undone).current, initial.baseline);

  const reset = resetPhysicalDeskState(displaced);
  assert.deepEqual(reset.current, initial.baseline);
  assert.equal(physicalDeskHasChanges(reset), false);
});

test("layout shrink desaloja posições excedentes e título vazio é válido", () => {
  let current = state(1);
  current = movePhysicalDeskItemToSlot(current, bankId(1), {
    placementType: "zone", zoneId: zoneId(1), slotPosition: 6,
  });

  const shrunk = changePhysicalDeskZone(
    current,
    zoneId(1),
    { visualFamily: "five_news_balanced" },
  );

  assert.equal(
    physicalDeskPlacementForBankItem(shrunk, bankId(1)),
    null,
  );
  assert.deepEqual(
    shrunk.current.displacedBankItemIds,
    [bankId(1)],
  );
  assert.deepEqual(
    shrunk.current.displacedArrivalBankItemIds,
    [bankId(1)],
  );
  assert.equal(
    shrunk.current.workedBankItemIds.includes(bankId(1)),
    true,
  );
  assert.deepEqual(shrunk.current.memory, [{
    bankItemId: bankId(1),
    memoryKind: "displaced",
    recordedAt: null,
  }]);

  const shrunkZone =
    shrunk.current.zones.find((zone) => zone.id === zoneId(1));

  assert.equal(shrunkZone?.visualFamily, "five_news_balanced");
  assert.equal(shrunkZone?.capacity, 5);

  const untitled = changePhysicalDeskZone(
    shrunk,
    zoneId(1),
    { publicTitle: "   " },
  );

  assert.equal(
    untitled.current.zones.find((zone) => zone.id === zoneId(1))?.publicTitle,
    "",
  );
});

test("layout shrink restaura baseline DESALOJADA sem arrival falsa", () => {
  const initial = stateWithBaselineDisplaced();

  const placed = movePhysicalDeskItemToSlot(
    initial,
    bankId(1),
    {
      placementType: "zone",
      zoneId: zoneId(1),
      slotPosition: 6,
    },
  );

  const shrunk = changePhysicalDeskZone(
    placed,
    zoneId(1),
    { visualFamily: "five_news_balanced" },
  );

  assert.deepEqual(
    shrunk.current.displacedBankItemIds,
    [bankId(1)],
  );
  assert.deepEqual(
    shrunk.current.displacedArrivalBankItemIds,
    [],
  );
  assert.deepEqual(shrunk.current.memory, [{
    bankItemId: bankId(1),
    memoryKind: "displaced",
    recordedAt: NOW,
  }]);
});

test("movimentos não alteram a classificação observada", () => {
  const initial = state(1);
  const before = initial.current.bankItems[0].classification;
  const moved = movePhysicalDeskItemToSlot(initial, bankId(1), {
    placementType: "zone", zoneId: zoneId(1), slotPosition: 2,
  });
  assert.deepEqual(moved.current.bankItems[0].classification, before);
});

test("undo e reset restauram checkpoints físicos", () => {
  const initial = state(1);
  const first = movePhysicalDeskItemToSlot(initial, bankId(1), {
    placementType: "zone", zoneId: zoneId(1), slotPosition: 2,
  });
  const second = movePhysicalDeskItemToBank(first, bankId(1));
  assert.equal(physicalDeskPlacementForBankItem(undoPhysicalDeskState(second), bankId(1))?.slotPosition, 2);
  const reset = resetPhysicalDeskState(first);
  assert.equal(physicalDeskPlacementForBankItem(reset, bankId(1)), null);
  assert.equal(physicalDeskHasChanges(reset), false);
});

test("Faixa conserva vagas intermédias e finais sem lista paralela", () => {
  let current = state(1);
  current = movePhysicalDeskItemToFaixaTop(current, bankId(1));
  current = movePhysicalDeskItemToFaixaTop(current, bankId(2));
  current = movePhysicalDeskItemToFaixaTop(current, bankId(3));
  current = movePhysicalDeskItemToBank(current, bankId(2));

  assert.equal(physicalDeskFaixaSlots(current)[1].placement, null);
  assert.equal(physicalDeskFaixaSlots(current)[2].placement?.bankItemId, bankId(1));

  current = movePhysicalDeskItemToBank(current, bankId(1));
  assert.equal(physicalDeskFaixaSlots(current)[2].placement, null);
  assert.equal("vacantFaixaSlots" in current.current, false);
});

test("settings físicos preservam vaga final da Faixa no reload model", () => {
  const source = workspace(1);
  const physicalWorkspace: LiveLayoutWorkspaceState = {
    ...source,
    placements: [{
      id: "60000000-0000-4000-8000-000000000001",
      bankItemId: bankId(1),
      placementType: "faixa",
      zoneId: null,
      slotPosition: 1,
      createdAt: NOW,
      updatedAt: NOW,
    }],
    workspaceSettings: {
      matchdayId: MATCHDAY_ID,
      faixaSlotCount: 4,
      faixaPublicTitle: "Destaques",
      headlineTitleColor: "#112233",
      latestZoneMode: "editorial_line",
      latestZonePlacement: "hidden",
      latestZoneTitle: "Estado físico",
      latestZoneTitleColor: "#AABBCC",
      videoModuleActive: false,
      roundupVideoHeading: "Os jogos em vídeo",
      videoHighlightSectionTitle: "Escolha da redação",
      createdAt: NOW,
      updatedAt: NOW,
    },
    physicalCutover: {
      matchdayId: MATCHDAY_ID,
      profileKey: "liga_portugal_v1",
      cutoverAt: NOW,
    },
  };
  const current = createPhysicalDeskState(physicalWorkspace, {
    faixaPublicTitle: "Legacy ignorado",
    headlineTitleColor: null,
    latestZonePlacement: "top",
    latestZoneTitle: "Legacy ignorado",
    videoModuleActive: true,
    roundupVideoHeading: "Legacy vídeos",
    videoHighlightSectionTitle: "Legacy destaque",
  });

  assert.equal(current.current.faixaSlotCount, 4);
  assert.equal(physicalWorkspace.workspaceSettings?.latestZoneMode, "editorial_line");
  assert.equal(physicalWorkspace.workspaceSettings?.latestZoneTitleColor, "#AABBCC");
  assert.equal(physicalDeskFaixaSlots(current)[3].placement, null);
  assert.deepEqual(current.current.presentation, {
    faixaPublicTitle: "Destaques",
    headlineTitleColor: "#112233",
    latestZonePlacement: "hidden",
    latestZoneTitle: "Estado físico",
    videoModuleActive: false,
    roundupVideoHeading: "Os jogos em vídeo",
    videoHighlightSectionTitle: "Escolha da redação",
  });
  assert.equal("latestZoneMode" in current.current.presentation, false);
  assert.equal("latestZoneTitleColor" in current.current.presentation, false);
  assert.equal(current.physicalCutover?.profileKey, "liga_portugal_v1");
});

test("títulos de Vídeos e Destaque pertencem ao draft com Undo e Reset", () => {
  const baseline = state(1);
  const videosEdited = changePhysicalDeskPresentation(baseline, {
    roundupVideoHeading: "OS JOGOS EM VÍDEO",
  });
  const bothEdited = changePhysicalDeskPresentation(videosEdited, {
    videoHighlightSectionTitle: "ESCOLHA DA REDAÇÃO",
  });

  assert.equal(physicalDeskHasChanges(bothEdited), true);
  assert.equal(
    bothEdited.current.presentation.roundupVideoHeading,
    "OS JOGOS EM VÍDEO",
  );
  assert.equal(
    bothEdited.current.presentation.videoHighlightSectionTitle,
    "ESCOLHA DA REDAÇÃO",
  );
  assert.deepEqual(bothEdited.current.blocks, baseline.current.blocks);
  assert.deepEqual(bothEdited.current.placements, baseline.current.placements);

  const undone = undoPhysicalDeskState(bothEdited);
  assert.equal(
    undone.current.presentation.videoHighlightSectionTitle,
    "DESTAQUE DA JORNADA",
  );
  assert.equal(
    undone.current.presentation.roundupVideoHeading,
    "OS JOGOS EM VÍDEO",
  );

  const reset = resetPhysicalDeskState(bothEdited);
  assert.deepEqual(reset.current.presentation, baseline.current.presentation);
});

test("título público da Faixa pertence ao draft sem alterar conteúdo físico", () => {
  const baseline = state(3, 8);
  const edited = changePhysicalDeskPresentation(baseline, {
    faixaPublicTitle: "Destaques",
  });

  assert.equal(physicalDeskHasChanges(edited), true);
  assert.equal(edited.current.presentation.faixaPublicTitle, "Destaques");
  assert.equal(edited.current.faixaSlotCount, baseline.current.faixaSlotCount);
  assert.deepEqual(edited.current.placements, baseline.current.placements);
  assert.deepEqual(edited.current.bankItems, baseline.current.bankItems);
  assert.deepEqual(
    edited.current.faixaArrivalBankItemIds,
    baseline.current.faixaArrivalBankItemIds,
  );

  const undone = undoPhysicalDeskState(edited);
  assert.equal(undone.current.presentation.faixaPublicTitle, "");
  assert.equal(physicalDeskHasChanges(undone), false);

  const reset = resetPhysicalDeskState(edited);
  assert.deepEqual(reset.current, baseline.current);
});

test("título público vazio da Faixa é válido", () => {
  const withTitle = changePhysicalDeskPresentation(state(1), {
    faixaPublicTitle: "Em foco",
  });
  const empty = changePhysicalDeskPresentation(withTitle, {
    faixaPublicTitle: "",
  });

  assert.equal(empty.current.presentation.faixaPublicTitle, "");
});

test("Abertura, Faixa, Seleção e Destaque partilham a autoridade de placements", () => {
  let current = state(1, 5);
  current = movePhysicalDeskItemToSlot(current, bankId(1), {
    placementType: "opening", zoneId: null, slotPosition: 1,
  });
  current = movePhysicalDeskItemToSlot(current, bankId(2), {
    placementType: "opening", zoneId: null, slotPosition: 2,
  });
  current = movePhysicalDeskItemToSlot(current, bankId(1), {
    placementType: "opening", zoneId: null, slotPosition: 2,
  });
  current = movePhysicalDeskItemToFaixaTop(current, bankId(3));
  current = movePhysicalDeskItemToSlot(current, bankId(4), {
    placementType: "selection", zoneId: null, slotPosition: 4,
  });
  current = movePhysicalDeskItemToSlot(current, bankId(5), {
    placementType: "video_highlight", zoneId: null, slotPosition: 1,
  });

  assert.deepEqual(
    physicalDeskPlacementsOfType(current, "opening").map((item) => [
      item.bankItemId,
      item.slotPosition,
    ]),
    [[bankId(2), 1], [bankId(1), 2]],
  );
  assert.equal(physicalDeskPlacementsOfType(current, "faixa")[0].bankItemId, bankId(3));
  assert.equal(physicalDeskPlacementsOfType(current, "selection")[0].slotPosition, 4);
  assert.equal(physicalDeskPlacementsOfType(current, "video_highlight")[0].bankItemId, bankId(5));
});

test("Abertura 1 deriva a cor da classificação no mesmo checkpoint físico", () => {
  const source = workspace(1, 4);
  const classifications = [
    "benfica",
    "sporting",
    "fc_porto",
    "outside_liga_other",
  ] as const;
  let current = stateFromWorkspace({
    ...source,
    bankItems: source.bankItems.map((item, index) => ({
      ...item,
      classification: {
        ...item.classification!,
        key: classifications[index],
      },
    })),
  });

  current = movePhysicalDeskItemToSlot(current, bankId(1), {
    placementType: "opening", zoneId: null, slotPosition: 1,
  });
  assert.equal(current.current.presentation.headlineTitleColor, "#B4232C");

  current = movePhysicalDeskItemToSlot(current, bankId(2), {
    placementType: "opening", zoneId: null, slotPosition: 1,
  });
  assert.equal(current.current.presentation.headlineTitleColor, "#146B3A");

  current = movePhysicalDeskItemToSlot(current, bankId(3), {
    placementType: "opening", zoneId: null, slotPosition: 1,
  });
  assert.equal(current.current.presentation.headlineTitleColor, "#1E4F91");

  const undone = undoPhysicalDeskState(current);
  assert.equal(
    physicalDeskPlacementsOfType(undone, "opening")[0].bankItemId,
    bankId(2),
  );
  assert.equal(undone.current.presentation.headlineTitleColor, "#146B3A");

  const neutral = movePhysicalDeskItemToSlot(undone, bankId(4), {
    placementType: "opening", zoneId: null, slotPosition: 1,
  });
  assert.equal(neutral.current.presentation.headlineTitleColor, "#10151B");

  const reset = resetPhysicalDeskState(neutral);
  assert.equal(physicalDeskPlacementsOfType(reset, "opening").length, 0);
  assert.equal(reset.current.presentation.headlineTitleColor, null);
});

test("desfazer e repor recuperam a manchete com a classificação já corrigida", () => {
  const initial = stateWithBaselineOpening();
  const moved = movePhysicalDeskItemToSlot(initial, bankId(2), {
    placementType: "opening", zoneId: null, slotPosition: 1,
  });
  const corrected = synchronizePhysicalDeskClassificationCorrection(moved, bankId(1), {
    key: "sporting", source: "manual", classifiedAt: NOW,
  });
  assert.equal(corrected.current.presentation.headlineTitleColor, "#B4232C");
  for (const restored of [undoPhysicalDeskState(corrected), resetPhysicalDeskState(corrected)]) {
    assert.equal(physicalDeskPlacementsOfType(restored, "opening")[0].bankItemId, bankId(1));
    assert.equal(restored.current.presentation.headlineTitleColor, "#146B3A");
    assert.equal(physicalDeskHasChanges(restored), false);
  }
});

test("correção de classificação só altera a cor quando o artigo é a Manchete", () => {
  const headline = movePhysicalDeskItemToSlot(state(1, 2), bankId(1), {
    placementType: "opening", zoneId: null, slotPosition: 1,
  });
  const corrected = synchronizePhysicalDeskClassificationCorrection(
    headline,
    bankId(1),
    {
      key: "fc_porto",
      source: "manual",
      classifiedAt: NOW,
    },
  );

  assert.equal(corrected.current.presentation.headlineTitleColor, "#1E4F91");
  assert.equal(corrected.current.bankItems[0].classification?.key, "fc_porto");
  assert.equal(corrected.baseline.bankItems[0].classification?.key, "fc_porto");
  assert.equal(corrected.history.length, headline.history.length);
  assert.deepEqual(undoPhysicalDeskState(corrected).current, corrected.baseline);

  const removed = movePhysicalDeskItemToBank(corrected, bankId(1));
  const restored = movePhysicalDeskItemToSlot(removed, bankId(1), {
    placementType: "opening", zoneId: null, slotPosition: 1,
  });
  assert.equal(restored.current.presentation.headlineTitleColor, "#1E4F91");

  const nonHeadline = synchronizePhysicalDeskClassificationCorrection(
    corrected,
    bankId(2),
    {
      key: "sporting",
      source: "manual",
      classifiedAt: NOW,
    },
  );
  assert.equal(nonHeadline.current.presentation.headlineTitleColor, "#1E4F91");
  assert.equal(nonHeadline.current.bankItems[1].classification?.key, "sporting");
  assert.equal(nonHeadline.history.length, corrected.history.length);
});
