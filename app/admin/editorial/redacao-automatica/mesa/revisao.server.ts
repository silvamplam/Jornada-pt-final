import "server-only";
import { cookies } from "next/headers";
import { ADMIN_SESSION_COOKIE, verifyAdminSession } from "@/lib/admin-session";
import { isNewsroom } from "@/lib/newsroom-access";

export async function mesaActor() {
  const token=(await cookies()).get(ADMIN_SESSION_COOKIE)?.value;
  if (!await verifyAdminSession(token)) throw new Error("session-expired");
  return isNewsroom(token) ? "redacao" as const : "direcao" as const;
}
