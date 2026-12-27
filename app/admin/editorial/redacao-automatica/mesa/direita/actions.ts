"use server";

import { revalidatePath } from "next/cache";
import { fetchSupabaseAdminTable, writeSupabaseAdminReturning } from "@/lib/supabase";
import { isSideId, parseSideDraft, storyHref, type SideArticle, type SideDraft } from "@/lib/live-side-composition";
import { allowed, linkMap, loadRightDesk, type Desk } from "./desk";

const login = "A sessão expirou. Volta a entrar na Mesa.";
const stale = "A abertura ou a composição mudou. Atualiza a página antes de voltar a publicar.";
export type Choice = { id: string; title: string; href: string; date: string | null };
type SearchRow = SideArticle & { title: string; published_at: string | null };

export async function findRelated(query: string): Promise<Choice[] | string> {
  if (!(await allowed())) return login;
  const words = typeof query === "string" ? query.slice(0, 100).match(/[\p{L}\p{N}]+/gu) ?? [] : [];
  if (words.join("").length < 2) return "Escreve pelo menos duas letras ou algarismos.";
  const pattern = encodeURIComponent("*" + words.join("*") + "*");
  try {
    const rows = await fetchSupabaseAdminTable<SearchRow>(
      "editorial_articles?select=id,slug,status,title,published_at&status=eq.published&slug=not.is.null" +
      "&or=(title.ilike." + pattern + ",slug.ilike." + pattern + ")&order=published_at.desc.nullslast,id.desc&limit=15",
    );
    return rows.flatMap(row => {
      const href = storyHref(row);
      return href && row.title ? [{ href, id: row.id, title: row.title, date: row.published_at }] : [];
    });
  } catch {
    return "Não foi possível pesquisar as notícias publicadas. Tenta novamente.";
  }
}

type Stamp = Pick<Desk, "revision" | "matchdayId"> & { sourceId: string; title: string; subtitle: string };
type Result = { error: string } | { revision: string | null; draft: SideDraft | null; links: Record<string, string> };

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
    if (input !== null && !draft) return { error: "Revê o texto, os limites e a seleção das notícias." };
    if (!draft && (!desk.custom || !desk.revision)) return { error: stale };
    const ids = draft?.extras.flatMap(extra => extra.articleId ? [extra.articleId] : []) ?? [];
    const links = ids.length ? linkMap(await fetchSupabaseAdminTable<SideArticle>(
      "editorial_articles?select=id,slug,status&status=eq.published&id=in.(" + ids.join(",") + ")",
    )) : {};
    if (ids.some(id => !links[id])) return { error: "Uma das notícias deixou de estar publicada. Substitui essa ligação." };

    // Conditional UPDATE/DELETE and a unique primary key protect parallel tabs.
    const expected = desk.revision ? "&matchday_id=eq." + desk.matchdayId + "&revision=eq." + desk.revision : "";
    const rows = await writeSupabaseAdminReturning<{ revision: string }>(
      "matchday_live_side_compositions?select=revision" + expected,
      draft ? {
        method: desk.revision ? "PATCH" : "POST",
        body: JSON.stringify({
          matchday_id: desk.matchdayId, article_id: desk.story.sourceId,
          revision: crypto.randomUUID(), details: draft,
          related_one: draft.extras[0]?.articleId ?? null, related_two: draft.extras[1]?.articleId ?? null,
        }),
      } : { method: "DELETE" },
    );
    if (rows.length !== 1) return { error: stale };
    revalidatePath(desk.path);
    revalidatePath("/admin/editorial/redacao-automatica/mesa/direita");
    return { revision: draft ? rows[0].revision : null, draft, links };
  } catch (error) {
    return { error: error instanceof Error && error.message.includes("23505") ? stale :
      "Não foi possível confirmar a gravação. Os teus textos continuam no editor." };
  }
}
