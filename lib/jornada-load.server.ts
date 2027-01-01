import { getCache, waitUntil } from "@vercel/functions";

// Only measurements from real work. No health probes, extra schedules or private payloads.
const cache = () => getCache({ namespace: "jornada-work-v1-" + (process.env.VERCEL_ENV || "local") });
const COOLING_MS = 90_000;
type Write = <T>(path: string, init: RequestInit) => Promise<T[]>;

async function bestEffort<T>(fn: () => Promise<T>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([fn(), new Promise<undefined>(resolve => {
      timer = setTimeout(() => resolve(undefined), 180);
    })]);
  } catch { return undefined; }
  finally { clearTimeout(timer); }
}

let localUntil = 0;
let slowAt = -Infinity;
export function observeOrigin(kind: string, elapsed: number, failed = false) {
  const now = Date.now();
  if (localUntil > now || (!failed && elapsed < 1800)) return;
  const repeated = now - slowAt < 60_000;
  slowAt = now;
  const defer = failed || elapsed >= 4_000 || repeated;
  console.warn("jornada.origin.slow", { kind, elapsed, failed, defer });
  if (!defer) return;
  localUntil = now + COOLING_MS;
  waitUntil(bestEffort(() => cache().set("defer", localUntil, { ttl: 90, name: "optional-work" })));
}

export async function shouldDefer() {
  if (localUntil > Date.now()) return true;
  const until = await bestEffort(() => cache().get("defer"));
  if (typeof until === "number") localUntil = until;
  return localUntil > Date.now();
}

export function monitorLiga(write: Write) {
  const measured: Write = async <T>(path: string, init: RequestInit) => {
    const start = Date.now();
    const kind = path === "rpc/liga_desk_fixtures_v4" ? "games" :
      path === "rpc/liga_write_body_v1" ? "commentary" : "update";
    try {
      const result = await write<T>(path, init);
      observeOrigin(kind, Date.now() - start);
      return result;
    } catch (error) {
      // Only observe. Never resubmit or change optimistic revision checks.
      const timeout = error instanceof TypeError ||
        (error instanceof Error && /57014|timeout|timed out|\b5[02][234]\b/i.test(error.message));
      observeOrigin(kind, Date.now() - start, timeout);
      throw error;
    }
  };
  return { write: measured, paused: () => localUntil > Date.now() };
}

export function recordLigaCycle(started: number, confirmed: number, live: boolean) {
  if (!live) return;
  waitUntil(bestEffort(async () => {
    const previous = await cache().get("cycle") as { at: number; confirmed: number } | null;
    if (previous && previous.at >= started) return;
    if (previous && started - previous.at > 95_000) {
      console.warn("jornada.liga.gap", { gapMs: started - previous.at, lastConfirmation: previous.confirmed });
    }
    const last = confirmed > 0 ? started : previous?.confirmed || 0;
    if (!confirmed) console.warn("jornada.liga.unconfirmed", { lastConfirmation: last || null });
    await cache().set("cycle", { at: started, confirmed: last }, { ttl: 900, name: "liga-cycle" });
  }));
}
