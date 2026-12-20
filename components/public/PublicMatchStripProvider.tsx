"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { CopyState } from "@/lib/liga-match-copy";
import type { PublicMatchSummary } from "@/lib/public-match-summary-links";
import type { PublicMatchStripMatch } from "./PublicMatchStrip";
import {
  PUBLIC_MATCH_STRIP_REFRESH_INTERVAL_MS,
  PUBLIC_MATCH_STRIP_LIVE_INTERVAL_MS,
  publicLiveMatchIds,
  pendingSummaryIds,
  mergePublicMatchStripLiveUpdates,
  type PublicMatchStripLiveUpdate
} from "@/lib/public-match-strip-live-refresh";

type VisibleMatch = PublicMatchStripMatch & { beforeEvent?: CopyState };

// Store only the state immediately before the last change of phase or result.
// A clock correction must never overwrite that event, e.g. after a VAR review.
export function mergeVisibleMatches(current: VisibleMatch[], updates: PublicMatchStripLiveUpdate[]) {
  const merged = mergePublicMatchStripLiveUpdates(current, updates);
  if (merged === current) return current;
  return merged.map((match, index) => {
    const { status, home_score, away_score } = current[index];
    if (match.status === status && match.home_score === home_score && match.away_score === away_score) return match;
    return { ...match, beforeEvent: { status, home_score, away_score } };
  });
}

const MatchStripContext = createContext<{
  currentMatches: VisibleMatch[];
  nowMs: number;
} | null>(null);

export function useMatchStripSnapshot() {
  return useContext(MatchStripContext);
}

// The strip and opening photographs must use the same revision and clock tick.
export default function PublicMatchStripProvider({ matches, children }: {
  matches: PublicMatchStripMatch[];
  children: ReactNode;
}) {
  const [currentMatches, setCurrentMatches] = useState<VisibleMatch[]>(matches);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const matchIdsKey = publicLiveMatchIds(currentMatches, nowMs);
  useEffect(() => {
    // Replace static data and order from the server, retaining newer live states.
    setCurrentMatches((current) => {
      const merged = mergePublicMatchStripLiveUpdates<VisibleMatch>(matches, current);
      if (merged === matches) return matches;
      return merged.map((m,i) => m === matches[i] ? m : {
        ...m, beforeEvent: current.find(old => old.id === m.id)?.beforeEvent ?? matches[i]
      });
    });
  }, [matches]);

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") setNowMs(Date.now());
    };
    tick();
    const clock = window.setInterval(tick, PUBLIC_MATCH_STRIP_REFRESH_INTERVAL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(clock);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);

  useEffect(() => {
    if (!matchIdsKey) return;
    let timer: number | undefined;
    let pending: AbortController | null = null;
    let delay = PUBLIC_MATCH_STRIP_LIVE_INTERVAL_MS;

    const stop = () => {
      window.clearTimeout(timer);
      pending?.abort();
      pending = null;
    };

    const refresh = async () => {
      if (document.visibilityState !== "visible" || !navigator.onLine || pending) return;

      const controller = new AbortController();
      pending = controller;
      const started = Date.now();
      const timeout = window.setTimeout(() => controller.abort(), 8_000);
      try {
        const response = await fetch(
          `/api/public/matches/live?ids=${encodeURIComponent(matchIdsKey)}`,
          { signal: controller.signal, credentials: "omit" }
        );
        if (!response.ok) throw new Error("live-refresh-unavailable");
        const payload = await response.json() as { matches?: PublicMatchStripLiveUpdate[] };
        if (!Array.isArray(payload.matches)) throw new Error("invalid-live-refresh");
        if (pending !== controller || controller.signal.aborted) return;
        const updates = payload.matches;
        setCurrentMatches((current) => mergeVisibleMatches(current, updates));
        delay = PUBLIC_MATCH_STRIP_LIVE_INTERVAL_MS;
      } catch {
        // Keep the last confirmed state and back off during outages.
        if (pending === controller) delay = Math.min(delay * 2, 30_000);
      } finally {
        window.clearTimeout(timeout);
        if (pending === controller) {
          pending = null;
          timer = window.setTimeout(refresh, Math.max(250, delay - (Date.now() - started)));
        }
      }
    };
    const resume = () => {
      if (document.visibilityState !== "visible" || !navigator.onLine) return stop();
      window.clearTimeout(timer);
      void refresh();
    };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) resume();
    };

    resume();
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("offline", stop);
    window.addEventListener("online", resume);
    window.addEventListener("pagehide", stop);
    window.addEventListener("pageshow", restore);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("offline", stop);
      window.removeEventListener("online", resume);
      window.removeEventListener("pagehide", stop);
      window.removeEventListener("pageshow", restore);
    };
  }, [matchIdsKey]);

  const missing = pendingSummaryIds(currentMatches, nowMs);
  const summaryMinute = Math.floor((nowMs - 15000) / 60000);
  useEffect(() => {
    if (!missing || document.visibilityState !== "visible" || !navigator.onLine) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    void (async () => {
      try {
        const response = await fetch("/api/public/matches/summaries?ids=" + encodeURIComponent(missing),
          { credentials: "omit", signal: controller.signal });
        if (!response.ok) return;
        const { summaries } = await response.json() as { summaries: Record<string, PublicMatchSummary> };
        if (controller.signal.aborted || !summaries || !Object.keys(summaries).length) return;
        setCurrentMatches(current => current.map(m => {
          const summary = summaries[m.id];
          return m.status === "finished" && !m.summary && summary?.embedUrl ? { ...m, summary } : m;
        }));
      } catch {
        // Keep the existing links. Retry on the next visible minute.
      } finally {
        window.clearTimeout(timeout);
      }
    })();
    return () => { controller.abort(); window.clearTimeout(timeout); };
  }, [missing, summaryMinute]);

  return (
    <MatchStripContext.Provider value={{ currentMatches, nowMs }}>
      {children}
    </MatchStripContext.Provider>
  );
}
