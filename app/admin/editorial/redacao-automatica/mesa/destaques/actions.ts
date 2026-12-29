"use server";

import { revalidatePath } from "next/cache";
import { writeSupabaseAdminReturning } from "@/lib/supabase";
import { isSideId } from "@/lib/live-side-composition";
import { orderedOpening, validFive } from "@/lib/live-opening-picks";
import { allowed } from "../direita/desk";
import { loadHighlights } from "./desk";

const stale = "A edição mudou. Reabre os destaques para veres a escolha da redação.";
const invalid = "Escolhe cinco notícias diferentes, publicadas e livres na abertura.";

export async function publishHighlights(day: string, revision: string | null, ids: string[])
  : Promise<{ revision: string } | { error: string }> {
  if (!(await allowed())) return { error: "A sessão expirou. Volta a entrar na Mesa." };
  if (!isSideId(day) || (revision !== null && !isSideId(revision)) || !validFive(ids)) return { error: invalid };
  try {
    const desk = await loadHighlights(ids);
    if (typeof desk === "string") return { error: desk };
    if (desk.matchdayId !== day || desk.revision !== revision) return { error: stale };
    if (orderedOpening(desk.choices, []).length !== 5) return { error: invalid };
    const [result] = await writeSupabaseAdminReturning<{ saved: string }>("rpc/publish_live_opening_picks_v1", {
      method: "POST", body: JSON.stringify({ p_day: day, p_expected: revision, p_ids: ids }),
    });
    if (!isSideId(result?.saved)) return { error: stale };
    revalidatePath(desk.path);
    revalidatePath("/admin/editorial/redacao-automatica/mesa/destaques");
    return { revision: result.saved };
  } catch (error) {
    const detail = error instanceof Error ? error.message : "";
    if (/picks-(day|stale)/.test(detail)) return { error: stale };
    if (/picks-(invalid|conflict)/.test(detail)) return { error: invalid };
    return { error: "Não foi possível confirmar a gravação. A tua escolha continua neste separador." };
  }
}
