import "server-only";
import { writeSupabaseAdminReturning } from "@/lib/supabase";
import type { Confirmation, Edition } from "./mesa-edicao";

export type Reading = Pick<Edition, "at" | "token"> & { day: string };

export function readEdition(): Promise<Edition>;
export function readEdition(reading: Reading): Promise<Confirmation>;
export async function readEdition(reading?: Reading) {
  const rows = await writeSupabaseAdminReturning<{ edition: Edition | Confirmation }>(
    reading ? "rpc/newsroom_finish_edition_v1" : "rpc/newsroom_mesa_edition_v1", {
      method: "POST",
      body: JSON.stringify(reading ? { p_day: reading.day, p_at: reading.at, p_token: reading.token } : {}),
    });
  const result = rows[0]?.edition;
  if (rows.length === 1 && result && (reading
    ? "confirmed" in result && result.confirmed
    : "token" in result && result.token && result.day?.id && Array.isArray(result.sources)
      && Array.isArray(result.articles) && Array.isArray(result.page?.slots)
      && Array.isArray(result.page?.latest) && Array.isArray(result.page?.games))) return result;
  throw new Error("edition-unavailable");
}
