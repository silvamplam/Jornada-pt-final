import { fetchSupabaseAdminTable, getSupabaseServiceConfig } from "./supabase";

// This cache can only save bytes. Postgres still confirms the exact content on
// EVERY call. A cold instance, eviction or a rollback must remain safe.
const snapshots = new Map<string, { revision: string; json: string }>();
const unavailableUntil = new Map<string, number>();
const maxChars = 6 * 1024 * 1024;
let chars = 0;

function remember(key: string, revision: string, json: string) {
  if (json.length > maxChars / 2) return;
  const previous = snapshots.get(key);
  if (previous) {
    snapshots.delete(key);
    chars -= previous.json.length;
  }
  while (snapshots.size >= 48 || chars + json.length > maxChars) {
    const first = snapshots.entries().next().value;
    if (!first) break;
    snapshots.delete(first[0]);
    chars -= first[1].json.length;
  }
  snapshots.set(key, { revision, json });
  chars += json.length;
}

function isMissingRpc(error: unknown) {
  if (!(error instanceof Error) || !("status" in error) || error.status !== 404) return false;
  try { return JSON.parse(error.message)?.code === "PGRST202"; }
  catch { return false; }
}

type Envelope<T> = { revision: string; payload: T | null };

export async function readVersionedRpc<T extends object>(
  path: string, fetchTable = fetchSupabaseAdminTable,
): Promise<{ revision: string; payload: T } | undefined> {
  const project = getSupabaseServiceConfig()?.url;
  if (!project) return undefined;
  const endpoint = project + "/" + path.split("?", 1)[0];
  const key = project + "/" + path;
  if ((unavailableUntil.get(endpoint) ?? 0) > Date.now()) return undefined;
  const prior = snapshots.get(key); // Use the entry sent, even if another request finishes first.
  let rows: Envelope<T>[];
  try {
    rows = await fetchTable<Envelope<T>>(path + (prior ? "&p_known=" + prior.revision : ""));
  } catch (error) {
    // Rolling deploy: only a missing function permits the old query. Never
    // use a previous snapshot for a timeout, invalid response or access error.
    if (!isMissingRpc(error)) throw error;
    unavailableUntil.set(endpoint, Date.now() + 60_000);
    return undefined;
  }
  if (!Array.isArray(rows) || rows.length !== 1 || typeof rows[0]?.revision !== "string"
    || !/^[a-f0-9]{32}$/.test(rows[0].revision)) throw new Error("Invalid read revision");
  const { revision, payload } = rows[0];
  if (payload === null) {
    if (!prior || prior.revision !== revision) throw new Error("Unknown read revision");
    remember(key, revision, prior.json);
    return { revision, payload: JSON.parse(prior.json) as T };
  }
  if (typeof payload !== "object") throw new Error("Invalid read payload");
  remember(key, revision, JSON.stringify(payload));
  return { revision, payload };
}
