import { findJornadaStructuralMarker } from "./editorial-structural-markers";

// O bloco é validado por inteiro antes de alterar qualquer legenda.
export function editionCredits(text: string, keys: string[]) {
  const values = new Map<string,string>();
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const match = /^(\d\d)\s+(.+)$/.exec(raw.trim());
    if (!match || !keys.includes(match[1]) || values.has(match[1]) || match[2].length > 600 || findJornadaStructuralMarker(match[2])) return null;
    values.set(match[1],match[2]);
  }
  return values.size === keys.length && keys.length > 0 ? values : null;
}
