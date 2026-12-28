import { shouldDefer } from "@/lib/jornada-load.server";
import { runAgenda } from "@/lib/redacao-automatica/agenda/server";

export const maxDuration = 60;

export async function POST(request: Request) {
  const token: unknown = (await request.json().catch(() => null))?.token;
  if (typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token)) {
    return new Response(null, { status: 401 });
  }
  try {
    // Before reserving any work. The next ordinary invocation can claim it.
    if (await shouldDefer()) return new Response(null, { status: 503, headers: { "Retry-After": "90" } });
    const result = await runAgenda(token);
    return new Response(null, { status: result === "denied" ? 401 : 204 });
  } catch {
    return new Response(null, { status: 503 });
  }
}
