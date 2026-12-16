import type { NextRequest } from "next/server";
import { ADMIN_SESSION_COOKIE, verifyAdminSession } from "@/lib/admin-session";
import { adminRelativeRedirect } from "@/lib/admin-relative-redirect";
import { ACCESS_TABLE, approvedId, closeGrant, enabled, isNewsroom, sameOrigin } from "@/lib/newsroom-access";
import { writeSupabaseAdmin } from "@/lib/supabase";

const feedback = (state: string) => adminRelativeRedirect("/admin/acesso-redacao?estado=" + state);

export async function POST(request: NextRequest) {
  const session = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  if (!enabled() || !sameOrigin(request) || isNewsroom(session) || !await verifyAdminSession(session)) {
    return new Response(null, { status: 403 });
  }
  const form = await request.formData();
  try {
    if (form.get("action") === "revoke") {
      return feedback(await closeGrant(String(form.get("device"))) ? "revogado" : "erro");
    }
    if (form.get("action") === "approve") {
      const id = await approvedId(String(form.get("code")).trim());
      if (!id) return feedback("invalido");
      await writeSupabaseAdmin(ACCESS_TABLE, { method: "POST", body: JSON.stringify({ device_id: id }) });
      return feedback("autorizado");
    }
    return new Response(null, { status: 400 });
  } catch {
    return feedback("erro");
  }
}
