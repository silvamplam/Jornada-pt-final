"use server";

import { revalidatePath } from "next/cache";
import { HEADLINE_TABLE, isHeadlineFormat, type HeadlineFormat } from "@/lib/live-headline-fusion";
import { writeSupabaseAdminReturning } from "@/lib/supabase";
import { allowed } from "../direita/desk";
import { loadHeadlineDesk, type Stamp } from "./desk";

const stale = "A manchete ou a apresentação mudou. Atualiza a página para confirmar a nova versão.";
type Result = { revision: string } | { error: string };

export async function publishHeadline(stamp: Stamp, format: HeadlineFormat): Promise<Result> {
  if (!(await allowed())) return { error: "A sessão expirou. Volta a entrar na Mesa." };
  if (!isHeadlineFormat(format)) return { error: "Escolhe Papel ou Fusão." };
  try {
    const current = await loadHeadlineDesk(false);
    if (typeof current === "string") return { error: current };
    const { matchdayId, sourceId, revision, title, imageUrl } = current.stamp;
    if (!stamp || stamp.matchdayId !== matchdayId || stamp.sourceId !== sourceId ||
        stamp.revision !== revision || stamp.title !== title || stamp.imageUrl !== imageUrl) {
      return { error: stale };
    }

    // Only the appearance row is writable. Never re-save the layout or the article.
    // The unique day/article key and the revision guard concurrent first and later saves.
    const expected = revision ? `&matchday_id=eq.${matchdayId}&article_id=eq.${sourceId}&revision=eq.${revision}` : "";
    const rows = await writeSupabaseAdminReturning<{ revision: string }>(
      HEADLINE_TABLE + "?select=revision" + expected, {
        method: revision ? "PATCH" : "POST",
        body: JSON.stringify({
          matchday_id: matchdayId, article_id: sourceId, format, revision: crypto.randomUUID(),
        }),
      },
    );
    if (rows.length !== 1) return { error: stale };
    revalidatePath(current.path);
    return { revision: rows[0].revision };
  } catch (error) {
    return { error: error instanceof Error && error.message.includes("23505") ? stale :
      "Não foi possível confirmar a publicação. Atualiza a página para verificar a escolha." };
  }
}
