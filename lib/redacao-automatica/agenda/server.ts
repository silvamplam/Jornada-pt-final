import "server-only";

import { writeSupabaseAdminReturning } from "@/lib/supabase";
import { collectAgenda, type Progress } from "./collector";
import type { AgendaSnapshot, View } from "./model";
import { scopeMembers } from "./catalog";
import { editorialTitle } from "./quality";

function rpc<T>(action: "claim" | "finish" | "configure", params: object, version = 1) {
  return writeSupabaseAdminReturning<T>("rpc/newsroom_agenda_" + action + "_v" + version, {
    method: "POST",
    body: JSON.stringify(params),
  });
}

export async function readAgenda(view: View, minutes: number, scope = "") {
  const sources = scopeMembers(scope);
  if (!sources.length) throw new Error("invalid_scope");
  const [result] = await writeSupabaseAdminReturning<{ snapshot: AgendaSnapshot }>(
    "rpc/newsroom_agenda_read_v2",
    {
      method: "POST",
      body: JSON.stringify({ p_view: view, p_minutes: minutes, p_sources: sources }),
    },
  );
  if (!result?.snapshot) throw new Error("no_snapshot");
  const { snapshot } = result;
  return {
    ...snapshot,
    scope,
    // Apply the same rules to earlier imports without editing original articles.
    articles: snapshot.articles.filter(
      (item) => sources.includes(item.source) && editorialTitle(item.title, item.url),
    ),
  };
}

export async function configureAgenda(enabled: boolean) {
  const [result] = await rpc<{ enabled: boolean }>("configure", { p_enabled: enabled });
  if (result?.enabled !== enabled) throw new Error("configuration_failed");
}

export async function runAgenda(token: string | null, manualRecord = false) {
  if (manualRecord && token !== null) return "denied";
  const [claim] = await rpc<{ lease: string | null; progress: Progress & { coversVersion?: number } }>(
    "claim",
    { p_token: token },
  );
  if (!claim) return "denied";
  if (!claim.lease) return "busy";
  // An older database must never receive new media or cover payloads.
  const { coversVersion, ...previous } = claim.progress;
  const upgraded = coversVersion === 1;
  const batch =
    manualRecord && !upgraded
      ? { progress: previous, headlines: [], editions: [] }
      : await collectAgenda(previous, Date.now(), {
          mode: !upgraded ? "legacy" : manualRecord ? "record" : undefined,
        });
  const [result] = await rpc<{ changed: number }>(
    "finish",
    {
      p_lease: claim.lease,
      p_progress: batch.progress,
      p_rows: batch.headlines,
      ...(upgraded ? { p_covers: batch.editions } : {}),
    },
    upgraded ? 2 : 1,
  );
  if (!result) throw new Error("lease_lost");
  if (manualRecord && batch.progress.cover_record === previous.cover_record) return "skipped";
  return "finished";
}
