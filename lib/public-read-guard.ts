import { observeOrigin } from "./jornada-load.server";

// No shared user state. Keys must consist only of validated public identifiers.
type Group<T> = { pending: boolean; expires: number; read: Promise<T> };
export function publicReadGuard<T>(name: string, ttlMs: number, timeoutMs = 4_000, capacity = 128) {
  const groups = new Map<string, Group<T>>();
  let pausedUntil = 0;
  let lastWarning = -Infinity;
  return (key: string, load: (signal: AbortSignal) => Promise<T>) => {
    const now = Date.now();
    const previous = groups.get(key);
    if (previous && (previous.pending || previous.expires > now)) return previous;
    if (pausedUntil > now) throw new Error("public-read-paused");
    if (!previous && groups.size >= capacity) {
      for (const [k, item] of groups) {
        if (!item.pending) { groups.delete(k); break; }
      }
      if (groups.size >= capacity) throw new Error("public-read-busy");
    }

    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error("public-read-timeout"));
      }, timeoutMs);
    });
    const group: Group<T> = { pending: true, expires: now + ttlMs,
      read: Promise.race([Promise.resolve().then(() => load(controller.signal)), deadline]) };
    groups.set(key, group);
    const settle = () => {
      clearTimeout(timer);
      group.pending = false;
      if (group.expires <= Date.now()) groups.delete(key);
    };
    group.read.then(() => {
      settle();
      observeOrigin(name, Date.now() - now);
    }, error => {
      settle();
      groups.delete(key);
      // A bad query or a forbidden ID must not take all other games offline.
      if (controller.signal.aborted || error instanceof TypeError ||
          [502, 503, 504, 522, 524].includes(error?.status)) {
        observeOrigin(name, Date.now() - now, true);
        pausedUntil = Date.now() + 15_000;
        if (Date.now() - lastWarning >= 60_000) {
          lastWarning = Date.now();
          console.warn("jornada.public.read_paused", { name, waitMs: 15_000 });
        }
      }
    });
    return group;
  };
}
