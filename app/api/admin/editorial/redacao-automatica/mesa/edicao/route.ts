import { isArticleAdminUuid } from "@/lib/admin-article-redirect";
import { sameOrigin } from "@/lib/newsroom-access";
import { readEdition } from "@/lib/redacao-automatica/mesa-edicao.server";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };
const reply = (value: unknown, status = 200) => Response.json(value, { status, headers });

function failure(error: unknown) {
  const detail = error instanceof Error ? error.message : "";
  if (detail.includes("brief-pending")) return reply({ error: "Falta a direção concluir a ficha de abordagens." },409);
  if (detail.includes("edition-ambiguous")) return reply({ error: "É necessária uma única jornada viva." },409);
  if (/edition-(changed|invalid)/.test(detail))
    return reply({ error: "A edição mudou ou a leitura expirou. Volta a comparar antes de concluir." },409);
  return reply({ error: "Não foi possível confirmar a operação. Reabre a edição antes de repetir." },503);
}

// A sessão é verificada pelo middleware de /api/admin. Nenhuma escrita no GET.
export async function GET() {
  try { return reply(await readEdition()); } catch (error) { return failure(error); }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return reply({ error: "Origem inválida." },403);
  const input = await request.json().catch(() => null);
  if (input?.action !== "confirm" || typeof input.day !== "string" || !isArticleAdminUuid(input.day)
      || typeof input.at !== "string" || input.at.length > 40 || !Number.isFinite(Date.parse(input.at))
      || typeof input.token !== "string" || !/^[0-9a-f]{32}$/.test(input.token)) {
    return reply({ error: "Leitura inválida." },400);
  }
  try {
    return reply(await readEdition({ day:input.day, at:input.at, token:input.token }));
  } catch (error) { return failure(error); }
}
