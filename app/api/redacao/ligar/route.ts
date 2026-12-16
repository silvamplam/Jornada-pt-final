import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_SESSION_COOKIE } from "@/lib/admin-session";
import { activateBrowser, beginPairing, cookieFlags, enabled, PAIR_COOKIE, PAIR_SECONDS, sameOrigin } from "@/lib/newsroom-access";

function back(path: string) {
  return new NextResponse(null, { status: 303, headers: { Location: path, "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest) {
  if (!enabled() || !sameOrigin(request)) return new NextResponse(null, { status: 403 });
  const action = (await request.formData()).get("action");
  if (action === "start") {
    const response = back("/redacao/ligar");
    response.cookies.set(PAIR_COOKIE, await beginPairing(), { ...cookieFlags, maxAge: PAIR_SECONDS });
    return response;
  }
  if (action !== "activate") return new NextResponse(null, { status: 400 });
  try {
    const access = await activateBrowser(request.cookies.get(PAIR_COOKIE)?.value);
    if (!access) return back("/redacao/ligar?estado=pendente");
    const response = back("/admin/acesso-confirmado");
    response.cookies.set(ADMIN_SESSION_COOKIE, access.value, { ...cookieFlags, maxAge: access.maxAge });
    response.cookies.set(PAIR_COOKIE, "", { ...cookieFlags, maxAge: 0 });
    return response;
  } catch {
    return back("/redacao/ligar?estado=erro");
  }
}
