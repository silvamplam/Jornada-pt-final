import { scopeMembers } from "@/lib/redacao-automatica/agenda/catalog";
import { periods, type View } from "@/lib/redacao-automatica/agenda/model";
import { configureAgenda, readAgenda, runAgenda } from "@/lib/redacao-automatica/agenda/server";

export const maxDuration = 60;
const headers = { "Cache-Control": "private, no-store" };

async function respond(request: Request, action: "read" | "collect" | "enable" | "pause" | "record") {
  const params = new URL(request.url).searchParams;
  const view = (params.get("view") ?? "current") as View;
  const minutes = Number(params.get("minutes") ?? "60");
  const scope = params.get("scope") ?? "";
  if (!scopeMembers(scope).length || (action === "record" && view !== "covers"))
    return new Response(null, { status: 400, headers });
  if (!["current", "context", "edits", "covers"].includes(view) || !periods.some((n) => n === minutes)) {
    return new Response(null, { status: 400, headers });
  }
  try {
    if (action === "enable" || action === "pause") await configureAgenda(action === "enable");
    const result =
      action === "collect" || action === "enable" || action === "record"
        ? await runAgenda(null, action === "record")
        : null;
    const snapshot = await readAgenda(view, minutes, scope);
    return Response.json({ snapshot, busy: result === "busy", skipped: result === "skipped" }, { headers });
  } catch {
    return Response.json({ error: "agenda_unavailable" }, { status: 503, headers });
  }
}

export function GET(request: Request) {
  return respond(request, "read");
}

export async function POST(request: Request) {
  // Session authentication is shared with the rest of the Mesa in middleware.
  const host = request.headers.get("host");
  const origin = request.headers.get("origin");
  if (
    !host ||
    !origin ||
    origin !== new URL(request.url).protocol + "//" + host ||
    (request.headers.has("sec-fetch-site") && request.headers.get("sec-fetch-site") !== "same-origin") ||
    request.headers.get("content-type")?.split(";")[0] !== "application/json"
  ) {
    return new Response(null, { status: 403, headers });
  }
  const action: unknown = (await request.json().catch(() => null))?.action;
  if (action !== "collect" && action !== "enable" && action !== "pause" && action !== "record") {
    return new Response(null, { status: 400, headers });
  }
  return respond(request, action);
}
