import "server-only";

import { writeSupabaseAdminReturning } from "@/lib/supabase";
import { collectAgenda, type Progress } from "./collector";
import type { AgendaSnapshot, View } from "./model";

function rpc<T>(action: "read" | "claim" | "finish" | "configure", params: object) {
  return writeSupabaseAdminReturning<T>("rpc/newsroom_agenda_" + action + "_v1", {
    method: "POST",
    body: JSON.stringify(params),
  });
}

export async function readAgenda(view: View, minutes: number) {
  const [result] = await rpc<{ snapshot: AgendaSnapshot }>("read", { p_view: view, p_minutes: minutes });
  if (!result?.snapshot) throw new Error("no_snapshot");
  return result.snapshot;
}

export async function configureAgenda(enabled: boolean) {
  const [result] = await rpc<{ enabled: boolean }>("configure", { p_enabled: enabled });
  if (result?.enabled !== enabled) throw new Error("configuration_failed");
}

export async function runAgenda(token: string | null) {
  const [claim] = await rpc<{ lease: string | null; progress: Progress }>("claim", { p_token: token });
  if (!claim) return "denied";
  if (!claim.lease) return "busy";
  const batch = await collectAgenda(claim.progress);
  const [result] = await rpc<{ changed: number }>("finish", {
    p_lease: claim.lease,
    p_progress: batch.progress,
    p_rows: batch.headlines,
  });
  if (!result) throw new Error("lease_lost");
  return "finished";
}
