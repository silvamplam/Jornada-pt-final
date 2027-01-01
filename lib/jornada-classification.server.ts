import { shouldDefer } from "./jornada-load.server";

type Result = { consideredCount: number; domesticCount?: number; chronicles: number };
type Write = (path: string, init: RequestInit) => Promise<unknown>;

// The existing job runs twice a minute in play. Use only its first window
// every third minute, plus a confirmed close. The queue lives in PostgreSQL,
// not in a serverless instance. Two concurrent drains are safe.
export async function reconcileAfterLiga(started: number, result: Result, write: Write) {
  const close = result.chronicles > 0;
  if (!close && (!(result.domesticCount ?? result.consideredCount) || started % 180_000 >= 30_000 || await shouldDefer())) return;
  try {
    await write("rpc/liga_flush_classifications_v1", {
      method: "POST", body: "{}", signal: AbortSignal.timeout(5_000),
    });
  } catch {
    // No editorial payload or upstream response in logs. A rolled-back batch
    // remains queued for the next ordinary run, including a later match.
    console.warn("jornada.liga.classification_pending");
  }
}
