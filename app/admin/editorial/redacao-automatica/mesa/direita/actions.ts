"use server";

import { revalidatePath } from "next/cache";
import { writeSupabaseAdminReturning } from "@/lib/supabase";
import { isSideId, parseSideDraft, type SideDraft } from "@/lib/live-side-composition";
import { allowed, loadRightDesk, type Desk } from "./desk";

const login = "A sessão expirou. Volta a entrar na Mesa.";
const stale = "A abertura ou a composição mudou. Atualiza a página antes de voltar a publicar.";

type Stamp = Pick<Desk, "revision" | "matchdayId"> & { sourceId: string; title: string; subtitle: string };
type Result = { error: string } | { revision: string | null; draft: SideDraft | null };

export async function publishRight(stamp: Stamp, input: SideDraft | null): Promise<Result> {
  if (!(await allowed())) return { error: login };
  if (!stamp || !isSideId(stamp.matchdayId) || !isSideId(stamp.sourceId) ||
      (stamp.revision !== null && !isSideId(stamp.revision))) return { error: stale };
  try {
    const desk = await loadRightDesk();
    if (typeof desk === "string") return { error: desk };
    if (desk.matchdayId !== stamp.matchdayId || desk.revision !== stamp.revision ||
        desk.story.sourceId !== stamp.sourceId || desk.story.title !== stamp.title ||
        desk.story.subtitle !== stamp.subtitle) return { error: stale };
    const draft = input === null ? null : parseSideDraft(input, desk.story);
    if (input !== null && !draft) return { error: "Revê as medidas e usa apenas frases da notícia da direita." };
    if (!draft && (!desk.custom || !desk.revision)) return { error: stale };

    // Conditional UPDATE/DELETE and a unique primary key protect parallel tabs.
    const expected = desk.revision ? "&matchday_id=eq." + desk.matchdayId + "&revision=eq." + desk.revision : "";
    const rows = await writeSupabaseAdminReturning<{ revision: string }>(
      "matchday_live_side_compositions?select=revision" + expected,
      draft ? {
        method: desk.revision ? "PATCH" : "POST",
        body: JSON.stringify({
          matchday_id: desk.matchdayId, article_id: desk.story.sourceId,
          revision: crypto.randomUUID(), details: draft,
          related_one: null, related_two: null,
        }),
      } : { method: "DELETE" },
    );
    if (rows.length !== 1) return { error: stale };
    revalidatePath(desk.path);
    revalidatePath("/admin/editorial/redacao-automatica/mesa/direita");
    return { revision: draft ? rows[0].revision : null, draft };
  } catch (error) {
    return { error: error instanceof Error && error.message.includes("23505") ? stale :
      "Não foi possível confirmar a gravação. Os teus textos continuam no editor." };
  }
}
