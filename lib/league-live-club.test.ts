import assert from "node:assert/strict";
import test from "node:test";
import { clubKey } from "./league-live-club";
import { premierClub } from "./premier-club";

const fixtures = {
  "liga-portugal-2": [
    ["fc-porto-b", "FC Porto B", "Porto B", "FC Porto II"],
    ["sporting-cp-b", "Sporting B", "Sporting Lisbon B", "Sporting CP (B)"],
    ["benfica-b", "SL Benfica B", "Benfica II"],
    ["uniao-de-leiria", "União de Leiria", "U. Leiria"],
    ["academica-de-coimbra", "Académica", "Académica Coimbra"],
    ["lusitania-de-lourosa", "Lusitânia Lourosa", "Lourosa"],
    ["fc-felgueiras-1932", "Felgueiras", "FC Felgueiras"],
    ["leixoes", "Leixões SC"], ["torreense", "SCU Torreense"],
  ],
  "serie-a": [
    ["inter-de-milao", "Inter de Milão", "Internazionale", "Inter Milan", "Inter"],
    ["ac-milan", "Milan"], ["as-roma", "Roma"], ["napoli", "Nápoles"],
    ["juventus", "Juventus FC"], ["fiorentina", "ACF Fiorentina"],
  ],
  "la-liga": [
    ["atletico-de-madrid", "Atlético Madrid", "At. Madrid"],
    ["athletic-club", "Athletic Bilbao", "Athletic de Bilbau"],
    ["real-madrid", "Real Madrid CF"], ["fc-barcelona", "Barcelona"],
    ["rc-deportivo", "Deportivo La Coruña"], ["deportivo-alaves", "Alavés"],
    ["rc-celta-de-vigo", "Celta Vigo", "Celta de Vigo"],
  ],
  "ligue-1": [
    ["paris-saint-germain", "PSG", "Paris Saint-Germain", "Paris SG"],
    ["paris-fc", "Paris FC"], ["olympique-de-marseille", "Marseille", "Marselha"],
    ["olympique-lyonnais", "Lyon"], ["as-monaco", "Mónaco"],
  ],
  bundesliga: [
    ["bayern-munchen", "Bayern Munich", "FC Bayern München", "Bayern Munique"],
    ["bayer-leverkusen", "Bayer 04 Leverkusen"],
    ["borussia-dortmund", "Dortmund"], ["borussia-monchengladbach", "Borussia Mönchengladbach", "M’gladbach"],
    ["fc-koln", "1. FC Köln", "Colónia"], ["union-berlin", "1. FC Union Berlin", "Union Berlim"],
    ["mainz", "1. FSV Mainz 05"], ["vfb-stuttgart", "Estugarda"],
  ],
};

for (const [league, rows] of Object.entries(fixtures)) {
  test(league + " reconhece as grafias das fontes sem juntar adversários", () => {
    const keys = new Set<string>();
    for (const [slug, ...aliases] of rows) {
      const expected = clubKey(league, slug);
      keys.add(expected);
      for (const name of aliases) {
        assert.equal(clubKey(league, name), expected, name);
        assert.equal(clubKey(league, "  " + name.toUpperCase().replaceAll(" ", "\u00a0")), expected, name);
      }
    }
    assert.equal(keys.size, rows.length);
  });
}

test("a Premier League mantém as equivalências existentes", () => {
  for (const name of ["Man Utd", "Man City", "Brighton & Hove Albion", "Tottenham FC", "Arsenal B"]) {
    assert.equal(clubKey("premier-league", name), premierClub(name));
  }
});

test("a equipa, o escalão e a competição são indispensáveis", () => {
  const second = (name: string) => clubKey("liga-portugal-2", name);
  for (const name of ["FC Porto", "SL Benfica", "Sporting CP"]) {
    for (const other of [name, name + " Sub-23", name + " Feminino", name + " B U19"]) {
      assert.notEqual(second(name + " B"), second(other));
    }
  }
  assert.notEqual(second("CD Aves"), second("AVS"));
  assert.notEqual(clubKey("ligue-1", "Paris"), clubKey("ligue-1", "PSG"));
  assert.notEqual(clubKey("la-liga", "Madrid"), clubKey("la-liga", "Real Madrid"));
  assert.notEqual(clubKey("bundesliga", "Borussia"), clubKey("bundesliga", "Dortmund"));
  assert.notEqual(clubKey("serie-a", "Inter Miami"), clubKey("serie-a", "Inter"));
  assert.notEqual(clubKey("liga-portugal-2", "Inter"), clubKey("liga-portugal-2", "Inter Milan"));
  assert.notEqual(clubKey("la-liga", "Man Utd"), clubKey("la-liga", "Manchester United"));
});
