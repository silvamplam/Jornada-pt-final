import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { cleanDeclaration } from "./editorial-responsibility";
import { ADMIN_SESSION_COOKIE } from "./admin-session";

// Called only inside the protected admin routes. The session class is not a personal identity.
// Keep declarations out of article payloads, caches, public projections and generation prompts.
const context = new AsyncLocalStorage<string>();
export function withArticleResponsibility<T>(
  request: Request, via: "editor" | "batch", input: unknown, run: () => T,
): T {
  const token = request.headers.get("cookie")?.split(";").map(s => s.trim())
    .find(s => s.startsWith(ADMIN_SESSION_COOKIE + "="))?.slice(ADMIN_SESSION_COOKIE.length + 1);
  const access = token?.startsWith("r1.") ? "newsroom" : token?.startsWith("v1.") ? "owner" : null;
  const data = { via, access, requestId: randomUUID(), ...cleanDeclaration(input) };
  const encoded = Buffer.from(JSON.stringify(data)).toString("base64");
  return context.run(encoded, run);
}

// Supabase receives the context in the very same write. Never forward a browser-supplied header.
export function articleResponsibilityHeaders(): Record<string,string> {
  const value = context.getStore();
  return value ? { "x-jornada-editorial": value } : {};
}
