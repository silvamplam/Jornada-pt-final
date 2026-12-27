import assert from "node:assert/strict";
import test from "node:test";
import { editionCredits } from "./mesa-edicao";

test("as legendas entram juntas e pela chave certa, sem aplicar uma lista incompleta ou repetida", () => {
  const keys = ["01","02"];
  const credits = editionCredits("02 Visitante. Foto B\r\n01 Visitado. Foto A",keys);
  assert.equal(credits?.get("01"),"Visitado. Foto A");
  assert.equal(credits?.get("02"),"Visitante. Foto B");
  for (const text of ["01 A","01 A\n01 B","01 A\n04 B","01 A\n02 [/JORNADA_ARTIGO_V1]","01 A\n02   "]) {
    assert.equal(editionCredits(text,keys),null);
  }
});
