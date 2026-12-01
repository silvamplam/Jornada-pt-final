import assert from "node:assert/strict";
import test from "node:test";

import {
  classifyVideoSummaryTitle,
  chooseAutomaticVideoSummaryCandidate,
  cleanRoundupTitleFromYouTube,
  formatVideoDuration,
  isMainVideoSummaryTitle,
  matchVideoSummaryTitle,
  normalizeVideoSummaryText,
  parseYouTubeDurationSeconds,
  upgradedVideoSummaryKind,
  videoSummaryKindPriority,
} from "./match-video-summary-matcher";

const matches = [
  {
    matchId: "sporting-vitoria",
    homeVariants: ["Sporting", "Sporting CP"],
    awayVariants: ["Vitória SC", "Vitória"],
    homeScore: 3,
    awayScore: 2,
  },
  {
    matchId: "benfica-academico",
    homeVariants: ["Benfica", "SL Benfica"],
    awayVariants: ["Académico de Viseu", "Académico"],
    homeScore: 2,
    awayScore: 2,
  },
];

test("normaliza acentos e pontuação", () => {
  assert.equal(normalizeVideoSummaryText("Vitória SC — Sporting CP"), "vitoria sc sporting cp");
});

test("candidato pode subir de flash para full, mas nunca descer de full para flash", () => {
  assert.equal(upgradedVideoSummaryKind("flash", "full"), "full");
  assert.equal(upgradedVideoSummaryKind("full", "flash"), "full");
  assert.equal(upgradedVideoSummaryKind("flash", "flash"), "flash");
});

test("classifica resumo completo, resumo flash e rejeita flash interview", () => {
  assert.equal(isMainVideoSummaryTitle("Resumo: Sporting 3-2 Vitória SC - Liga Portugal Betclic | sport tv"), true);
  assert.equal(classifyVideoSummaryTitle("Resumo: Sporting 3-2 Vitória SC"), "full");
  assert.equal(classifyVideoSummaryTitle("Resumo Flash Sporting 3-2 Vitória SC"), "flash");
  assert.equal(isMainVideoSummaryTitle("Resumo Flash Sporting 3-2 Vitória SC"), true);
  assert.equal(classifyVideoSummaryTitle("Flash Interview Rui Borges"), "not-summary");
  assert.ok(videoSummaryKindPriority("full") > videoSummaryKindPriority("flash"));
});

test("associa automaticamente quando equipas e resultado coincidem", () => {
  assert.deepEqual(
    matchVideoSummaryTitle("Resumo: Sporting 3-2 Vitória SC - Liga Portugal Betclic | sport tv", matches),
    {
      eligible: true,
      summaryKind: "full",
      matchId: "sporting-vitoria",
      confidence: 100,
      reason: "teams-and-score",
      matchedHomeVariant: "sporting",
      matchedAwayVariant: "vitoria sc",
    },
  );
});

test("não associa quando o resultado contradiz o jogo", () => {
  const decision = matchVideoSummaryTitle("Resumo: Sporting 2-0 Vitória SC", matches);
  assert.equal(decision.matchId, null);
  assert.equal(decision.reason, "score-mismatch");
});

test("Resumo Flash Sporting 2-2 Arouca é elegível e mantém tipo flash", () => {
  const decision = matchVideoSummaryTitle("Resumo Flash Sporting 2-2 Arouca", [{
    matchId: "sporting-arouca",
    homeVariants: ["Sporting", "Sporting CP"],
    awayVariants: ["Arouca"],
    homeScore: 2,
    awayScore: 2,
  }]);
  assert.equal(decision.eligible, true);
  assert.equal(decision.summaryKind, "flash");
  assert.equal(decision.matchId, "sporting-arouca");
  assert.equal(decision.reason, "teams-and-score");
});

test("aceita alias curto existente no circuito editorial", () => {
  const decision = matchVideoSummaryTitle("Resumo: Benfica 2-2 Académico - Liga Portugal Betclic", matches);
  assert.equal(decision.matchId, "benfica-academico");
  assert.equal(decision.confidence, 100);
});

test("limpa o título editorial do ruído do YouTube", () => {
  assert.equal(
    cleanRoundupTitleFromYouTube("Resumo: Sporting 3-2 Vitória SC - Liga Portugal Betclic | sport tv"),
    "Sporting 3 - 2 Vitória SC",
  );
  assert.equal(
    cleanRoundupTitleFromYouTube("Liga Portugal Betclic (2ªJ): Resumo Sporting 3-2 Vitória SC"),
    "Sporting 3 - 2 Vitória SC",
  );
});

test("converte duração ISO 8601 para formato editorial", () => {
  assert.equal(parseYouTubeDurationSeconds("PT5M2S"), 302);
  assert.equal(formatVideoDuration(302), "05:02");
});


test("resolve os nove padrões reais de uma jornada sem colisões", () => {
  const jornada = [
    ["estoril-famalicao", ["Estoril Praia", "Estoril"], ["Famalicão", "Famalicao"], 1, 1, "Resumo: Estoril 1-1 Famalicão - Liga Portugal Betclic | sport tv"],
    ["maritimo-casa-pia", ["Marítimo", "Maritimo M"], ["Casa Pia"], 1, 0, "Resumo: Marítimo 1-0 Casa Pia - Liga Portugal Betclic | sport tv"],
    ["vitoria-arouca", ["Vitória SC", "Vitoria"], ["Arouca"], 0, 1, "Resumo: Vitória SC 0-1 Arouca - Liga Portugal Betclic | sport tv"],
    ["estrela-sporting", ["Estrela da Amadora", "Estrela Amadora"], ["Sporting", "Sporting CP"], 2, 2, "Resumo: Estrela Amadora 2-2 Sporting - Liga Portugal Betclic | sport tv"],
    ["porto-alverca", ["FC Porto", "Porto"], ["Alverca", "FC Alverca"], 2, 0, "Resumo: FC Porto 2-0 Alverca - Liga Portugal Betclic | sport tv"],
    ["benfica-academico-real", ["Benfica", "SL Benfica"], ["Académico de Viseu", "Académico"], 2, 2, "Resumo: Benfica 2-2 Académico - Liga Portugal Betclic | sport tv"],
    ["gil-rio-ave", ["Gil Vicente", "Gil Vicente FC"], ["Rio Ave", "Rio Ave FC"], 1, 0, "Resumo: Gil Vicente 1-0 Rio Ave - Liga Portugal Betclic | sport tv"],
    ["moreirense-braga", ["Moreirense", "Moreirense FC"], ["Braga", "SC Braga"], 2, 2, "Resumo: Moreirense 2-2 SC Braga - Liga Portugal Betclic | sport tv"],
    ["santa-clara-nacional", ["Santa Clara"], ["Nacional"], 2, 2, "Resumo: Santa Clara 2-2 Nacional - Liga Portugal Betclic | sport tv"],
  ] as const;

  const targets = jornada.map(([matchId, homeVariants, awayVariants, homeScore, awayScore]) => ({
    matchId,
    homeVariants: [...homeVariants],
    awayVariants: [...awayVariants],
    homeScore,
    awayScore,
  }));

  for (const [matchId, , , , , title] of jornada) {
    const decision = matchVideoSummaryTitle(title, targets);
    assert.equal(decision.matchId, matchId, title);
    assert.equal(decision.confidence, 100, title);
  }
});

test("fixture da Jornada 7 cobre os quatro jogos terminados", () => {
  const jornada7 = [
    ["nacional-famalicao", ["Nacional"], ["Famalicão", "Famalicao"], 0, 4, "Resumo Flash Nacional 0-4 Famalicão"],
    ["gil-maritimo", ["Gil Vicente"], ["Marítimo", "Maritimo"], 1, 1, "Resumo Flash Gil Vicente 1-1 Marítimo"],
    ["alverca-rio-ave", ["Alverca", "FC Alverca"], ["Rio Ave"], 1, 0, "Resumo Flash Alverca 1-0 Rio Ave"],
    ["sporting-arouca", ["Sporting", "Sporting CP"], ["Arouca"], 2, 2, "Resumo Flash Sporting 2-2 Arouca"],
  ] as const;
  const targets = jornada7.map(([matchId, homeVariants, awayVariants, homeScore, awayScore]) => ({
    matchId,
    homeVariants: [...homeVariants],
    awayVariants: [...awayVariants],
    homeScore,
    awayScore,
  }));

  for (const [matchId, , , , , title] of jornada7) {
    const decision = matchVideoSummaryTitle(title, targets);
    assert.equal(decision.matchId, matchId, title);
    assert.equal(decision.summaryKind, "flash", title);
    assert.equal(decision.confidence, 100, title);
  }
});

test("J12: associa os nove resultados certos e prefere completo a flash", () => {
  const fixtures = [
    ["mar-nac", "Marítimo", "Nacional", 1, 2],
    ["mor-san", "Moreirense", "Santa Clara", 0, 2],
    ["aro-rio", "Arouca", "Rio Ave", 0, 0],
    ["ac-alv", "Académico", "Alverca", 1, 2],
    ["vit-est", "Vitória SC", "Estrela Amadora", 1, 1],
    ["gil-estoril", "Gil Vicente", "Estoril", 4, 1],
    ["por-spo", "FC Porto", "Sporting", 2, 0],
    ["ben-fam", "Benfica", "Famalicão", 4, 0],
    ["cas-bra", "Casa Pia", "Braga", 1, 1],
  ] as const;
  const targets = fixtures.map(([matchId, home, away, homeScore, awayScore]) => ({
    matchId, homeVariants: [home], awayVariants: [away], homeScore, awayScore,
  }));
  for (const [id, home, away, hs, as] of fixtures) {
    const full = { id, match_id: id, title: `Liga Portugal Betclic (12ªJ): Resumo ${home} ${hs}-${as} ${away}`,
      status: "candidate" as const, match_confidence: 100, summary_kind: "full" as const,
      provider: "vsports" as const, is_embeddable: true };
    const flash = { ...full, id: id + "-flash", title: full.title.replace("Resumo ", "Resumo Flash "), summary_kind: "flash" as const };
    assert.equal(chooseAutomaticVideoSummaryCandidate([flash, full], id, targets)?.id, id);
    assert.equal(chooseAutomaticVideoSummaryCandidate([{ ...full, status: "rejected" }], id, targets), null);
    assert.equal(chooseAutomaticVideoSummaryCandidate([{ ...full, is_embeddable: false }], id, targets), null);
    assert.equal(chooseAutomaticVideoSummaryCandidate([{ ...full, title: `Resumo ${away} ${hs}-${as} ${home}` }], id, targets), null);
    assert.equal(chooseAutomaticVideoSummaryCandidate([{ ...full, title: `Resumo ${home} 99-99 ${away}` }], id, targets), null);
  }
});
