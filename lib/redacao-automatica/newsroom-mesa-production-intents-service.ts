import "server-only";
import { articleResponsibilityHeaders } from "@/lib/editorial-responsibility.server";
import { requirePublishableEditorialImage } from "../editorial-image-publication.server";
import { fetchSupabaseAdminTable, writeSupabaseAdminReturning } from "@/lib/supabase";
import { mesaProductionIntentsService } from "./newsroom-mesa-production-intents-service-internal";
import { compareMesaArticleSourceCaptureByArticle } from "./newsroom-mesa-production-intents";
import type { MesaIntentFrozenContext } from "./newsroom-mesa-production-intents-contract";

export const mesaIntentService = mesaProductionIntentsService({
  post: async (name, args) => {
    if (name === "newsroom_publish_mesa_intent_output_v2") {
      const article = args.p_article as { id: string; imageUrl: string | null };
      await requirePublishableEditorialImage(article.imageUrl, article.id);
    }
    return writeSupabaseAdminReturning<unknown>(`rpc/${name}`, {
      method: "POST", body: JSON.stringify(args),
      ...(name === "newsroom_publish_mesa_intent_output_v2" && { headers: articleResponsibilityHeaders() }),
    });
  },
  get: (name, args) => fetchSupabaseAdminTable<unknown>(`rpc/${name}?${new URLSearchParams(args)}`),
});

/** Read the most recent receipts for each article. NEW never supplies a baseline
 * for its older siblings; missing or ambiguous history stays UNKNOWN. */
export async function readMesaIntentArticleContinuity(context: MesaIntentFrozenContext) {
  const articleIds=context.publishedArticles.map((article) => article.editorialArticleId);
  if (!articleIds.length) return [];
  const receipts = await mesaIntentService.readArticleReceipts(articleIds);
  return context.publishedArticles.map((article) => ({
    articleId: article.editorialArticleId,
    sources: compareMesaArticleSourceCaptureByArticle(article.editorialArticleId, context.sources, receipts),
  }));
}
