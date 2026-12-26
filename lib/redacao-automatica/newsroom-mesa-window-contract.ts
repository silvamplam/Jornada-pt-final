import type { ArticleClassificationKey } from "@/lib/editorial-classifications";

export const MESA_WINDOW_SIZE = 100;
export type MesaWindowView = "new" | "published" | "archive";
export type MesaWindowFilter = "all" | "unclassified" | ArticleClassificationKey;
export type MesaWindowSpec = Readonly<{
  view: MesaWindowView;
  filter: MesaWindowFilter;
  sourceCode: string | null;
}>;

export function validMesaIds(ids: unknown): ids is string[] {
  return Array.isArray(ids) && ids.every((id) => typeof id === "string"
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id))
    && new Set(ids).size === ids.length;
}
