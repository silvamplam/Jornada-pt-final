import { isArticleAdminUuid } from "@/lib/admin-article-redirect";
import { validCursor, type Sheet } from "@/lib/editorial-responsibility";
import { writeSupabaseAdminReturning } from "@/lib/supabase";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };
const error = (status: number) => Response.json({ error: status === 400 ? "invalid" : "unavailable" }, { status, headers });

// Uses the same session and revocation check as the rest of /api/admin (middleware).
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const article = params.get("article"), before = params.get("before");
  if (!isArticleAdminUuid(article) || !validCursor(before)) return error(400);
  try {
    const [row] = await writeSupabaseAdminReturning<{ sheet: Sheet }>("rpc/editorial_responsibility_v1", {
      method: "POST",
      body: JSON.stringify({ p_article: article, p_before: before }),
    });
    if (!row) return error(404);
    if (!Array.isArray(row.sheet?.events)) return error(503);
    return Response.json(row.sheet, { headers });
  } catch {
    return error(503);
  }
}
