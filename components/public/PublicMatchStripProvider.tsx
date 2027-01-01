"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { Notice } from "@/lib/liga-kickoff";
import type { GoalClip } from "@/lib/liga-goal-clips";
import { currentHeadline, type CopyState, type PublishedCopy } from "@/lib/liga-match-copy";
import type { PublicMatchSummary } from "@/lib/public-match-summary-links";
import { followFixture, isRoundGame, type CalendarMatch } from "@/lib/public-cover";
import {
  PUBLIC_MATCH_STRIP_REFRESH_INTERVAL_MS,
  PUBLIC_MATCH_STRIP_LIVE_INTERVAL_MS,
  publicLiveMatchIds,
  pendingPublicationIds,
  reconcileLiveBatch,
  mergePublicMatchStripLiveUpdates,
  type LiveConfirmation,
  type PublicMatchStripLiveUpdate
} from "@/lib/public-match-strip-live-refresh";

type VisibleMatch = CalendarMatch & {
  headline?: PublishedCopy;
  beforeEvent?: CopyState;
  eventRevision?: number;
  chronicleHref?: string | null;
};

// Refresh server-rendered copy once per actual publication, never on a clock tick.
function RefreshEdition({ stamp }: { stamp: number }) {
  const router = useRouter();
  const done = useRef(0);
  useEffect(() => {
    if (done.current >= stamp) return;
    done.current = stamp;
    router.refresh();
  }, [router, stamp]);
  return null;
}

// Store only the state immediately before the last change of phase or result.
// A clock correction must never overwrite that event, e.g. after a VAR review.
export function mergeVisibleMatches(current: VisibleMatch[], updates: PublicMatchStripLiveUpdate[]) {
  const merged = mergePublicMatchStripLiveUpdates(current, updates);
  if (merged === current) return current;
  return merged.map((match, index) => {
    const old = current[index];
    if (match === old) return old;
    const { status, home_score, away_score } = old;
    if (match.status === status && match.home_score === home_score && match.away_score === away_score) {
      // A missed pair of revisions can hide both a goal and its reversal.
      if (old.live_revision != null && match.live_revision! > old.live_revision + 1)
        return { ...match, headline:undefined, eventRevision:match.live_revision };
      return { ...match, eventRevision: old.eventRevision ?? old.live_revision };
    }
    return { ...match, headline:undefined, eventRevision:match.live_revision, beforeEvent: { status, home_score, away_score } };
  });
}

// A return to 0-0 after review is a different edition from the opening 0-0.
// Clock adjustments keep using the same cache entry and the same headline.
export function liveEdition(matches: VisibleMatch[], ids: string[]) {
  return matches.filter(m => ids.includes(m.id) && (m.status === "live" || m.status === "halftime"))
    .map(m => [m.id, m.status, m.home_score, m.away_score, m.eventRevision ?? m.live_revision ?? 0].join("-"))
    .sort().join(",");
}

const MatchStripContext = createContext<{
  notices?: Record<string,Notice>;
  goalClips: Record<string,GoalClip[]>;
  currentMatches: VisibleMatch[];
  calendar: VisibleMatch[];
  nowMs: number;
  interruptedAt?: Readonly<Record<string, number>>;
  watchPhoto: (id:string) => () => void;
} | null>(null);

export function useMatchStripSnapshot() {
  return useContext(MatchStripContext);
}

// The strip and opening photographs must use the same revision and clock tick.
export default function PublicMatchStripProvider({ matches, children, bodyMatchId, followReports, initialNowMs }: {
  initialNowMs?: number;
  bodyMatchId?: string;
  followReports?: readonly string[];
  matches: (CalendarMatch & { chronicleHref?: string | null })[];
  children: ReactNode;
}) {
  const [currentMatches, setCurrentMatches] = useState<VisibleMatch[]>(matches);
  // Use exactly the server's instant for hydration, even across a minute
  // boundary. Start both listeners together after the first visible tick.
  const [clockMs, setNowMs] = useState<number | null>(null);
  const [interrupted, setInterrupted] = useState<Record<string, number>>({});
  const lastConfirmed = useRef(new Map<string, LiveConfirmation>());
  // An unavailable fixture must not freeze the other games or the polling window.
  const matchIdsKey = clockMs === null ? "" : publicLiveMatchIds(currentMatches.filter(m => followFixture(m,clockMs)), clockMs);
  const nowMs = clockMs ?? initialNowMs ?? Date.now();
  const activeIds = new Set(matchIdsKey ? matchIdsKey.split(",") : []);
  const waitingOnly = !!matchIdsKey && !currentMatches.some(m => activeIds.has(m.id.toLowerCase())
    && (isRoundGame(m) || m.status === "live" || m.status === "halftime"));
  const interruptedAt: Record<string, number> = {};
  for (const match of currentMatches) {
    const key = match.id.toLowerCase();
    if (activeIds.has(key) && interrupted[key] !== undefined) interruptedAt[match.id] = interrupted[key];
  }
  const stopped = Object.values(interruptedAt);
  useEffect(() => {
    const at = initialNowMs ?? Date.now();
    for (const match of matches) {
      const key = match.id.toLowerCase();
      const last = lastConfirmed.current.get(key);
      const revision = match.live_revision ?? -1;
      if (!last || revision > last.revision) lastConfirmed.current.set(key, { revision, at });
    }
    // Replace static data and order from the server, retaining newer live states.
    setCurrentMatches((current) => {
      const merged = mergePublicMatchStripLiveUpdates<VisibleMatch>(matches, current);
      return merged.map((m,i) => {
        const old = current.find(item => item.id === m.id);
        // A server refresh can race the first read of the final links. Keep
        // those already received for this same fixture until the props arrive.
        const keepLinks = old?.status === "finished" && m.status === "finished"
          && old.live_revision === m.live_revision && (old.chronicleHref || old.summary);
        const sameRevision = old && old.status === m.status && old.home_score === m.home_score
          && old.away_score === m.away_score && old.live_revision === m.live_revision;
        const headline = sameRevision ? old.headline : undefined;
        const eventRevision = sameRevision ? old.eventRevision : undefined;
        if (m === matches[i] && !keepLinks && !headline && eventRevision === undefined) return m;
        return {
          ...m,headline,eventRevision,
          ...(m !== matches[i] ? {beforeEvent:old?.beforeEvent ?? matches[i]} : {}),
          ...(keepLinks ? {chronicleHref:m.chronicleHref ?? old.chronicleHref,summary:m.summary ?? old.summary} : {})
        };
      });
    });
  }, [matches, initialNowMs]);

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
    const requested = matchIdsKey.split(",");
    let timer: number | undefined;
    let pending: AbortController | null = null;
    let delay = PUBLIC_MATCH_STRIP_LIVE_INTERVAL_MS;

    const stop = () => {
      window.clearTimeout(timer);
      pending?.abort();
      pending = null;
    };

    const applyBatch = (rows: PublicMatchStripLiveUpdate[]) => {
      const result = reconcileLiveBatch(requested, rows, lastConfirmed.current, Date.now());
      lastConfirmed.current = result.confirmed;
      // Repeated identical responses should not cause extra renders.
      setInterrupted(previous => Object.keys(previous).length === Object.keys(result.interrupted).length
        && requested.every(id => previous[id] === result.interrupted[id]) ? previous : result.interrupted);
      if (result.updates.length) {
        setCurrentMatches(current => mergeVisibleMatches(current, result.updates));
        delay = waitingOnly ? PUBLIC_MATCH_STRIP_REFRESH_INTERVAL_MS : PUBLIC_MATCH_STRIP_LIVE_INTERVAL_MS;
      } else {
        delay = Math.min(Math.max(delay * 2, 15_000), 30_000);
      }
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
        if (pending !== controller) return;
        applyBatch(controller.signal.aborted ? [] : payload.matches);
      } catch {
        // Keep the last confirmed state and back off during outages.
        if (pending === controller) applyBatch([]);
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
    const offline = () => { stop(); applyBatch([]); };
    if (!navigator.onLine) offline();
    window.addEventListener("offline", offline);
    window.addEventListener("online", resume);
    window.addEventListener("pagehide", stop);
    window.addEventListener("pageshow", restore);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", resume);
      window.removeEventListener("pagehide", stop);
      window.removeEventListener("pageshow", restore);
    };
  }, [matchIdsKey, waitingOnly]);

  const opened = useRef(nowMs);
  const photoPhases = useRef(new Map<string,string>());
  // Only watch for action photos on surfaces actually showing this match.
  const visiblePhotos = useRef(new Map<string,number>());
  const watchPhoto = useCallback((id:string) => {
    const counts = visiblePhotos.current;
    counts.set(id,(counts.get(id) ?? 0)+1);
    return () => {
      const remaining = (counts.get(id) ?? 1)-1;
      if (remaining) counts.set(id,remaining);
      else counts.delete(id);
    };
  },[]);
  const [goalClips,setGoalClips] = useState<Record<string,GoalClip[]>>({});
  const [notices,setNotices] = useState<Record<string,Notice>>({});
  const [stamp, setStamp] = useState(0);
  const completedReports = useRef(new Set<string>());
  const checkedFinals = useRef(new Set<string>());
  // Other competitions share this score batch, never this edition's copy,
  // photos, summaries, chronicle requests or automatic refresh.
  const localMatches = currentMatches.filter(isRoundGame);
  const available = stopped.length ? localMatches.filter(m => interruptedAt[m.id] === undefined) : localMatches;
  const missing = clockMs === null ? "" : pendingPublicationIds(available, nowMs, photoPhases.current, visiblePhotos.current, bodyMatchId,
    followReports, completedReports.current, checkedFinals.current);
  // A goal requests a new shared edition immediately, even when a previous
  // edition remains in the CDN. Clock-only revisions never change the key.
  const ids = missing.split(",");
  const edition = liveEdition(currentMatches, ids);
  const waiting=currentMatches.some(m=>m.status==="scheduled" && nowMs>=Date.parse(m.kickoff_at??"") && ids.includes(m.id));
  const summaryMinute = Math.floor((nowMs - 10000) / (edition ? PUBLIC_MATCH_STRIP_REFRESH_INTERVAL_MS : waiting ? 30000 : 60000));
  useEffect(() => {
    if (!missing || document.visibilityState !== "visible" || !navigator.onLine) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    void (async () => {
      try {
        const response = await fetch("/api/public/matches/summaries?ids=" + encodeURIComponent(missing)
          + (edition ? "&edition="+encodeURIComponent(edition) : ""),
          { credentials: "omit", signal: controller.signal });
        if (!response.ok) return;
        const { notices: waitingNotes, goalClips: clips, summaries = {}, chronicles = {}, changes = {}, bodyChanges = {}, headlines = {}, phases = {}, completedReports: complete = [] } = await response.json() as {
          notices?: Record<string,Notice>; goalClips?: Record<string,GoalClip[]>;
          completedReports?: string[];
          summaries?: Record<string, PublicMatchSummary>; chronicles?: Record<string,string>;
          headlines?: Record<string,PublishedCopy>;
          changes?: Record<string,string>; bodyChanges?: Record<string,string>; phases?: Record<string,string>;
        };
        if (controller.signal.aborted) return;
        if (waitingNotes) setNotices(waitingNotes);
        // A batch can contain only the other games. Keep verified clips
        // across the final whistle until their own summary reaches the strip.
        if (clips) setGoalClips(previous=>({...previous,...clips}));
        for (const id of missing.split(",")) {
          checkedFinals.current.add(id);
          if (Array.isArray(complete) && complete.includes(id)) completedReports.current.add(id);
          if (phases[id]) photoPhases.current.set(id,phases[id]);
          else if (changes[id]) photoPhases.current.set(id,"lineups");
        }
        const published = Math.max(bodyMatchId ? Date.parse(bodyChanges[bodyMatchId]) || 0 : 0,
          ...missing.split(",").map(id => Date.parse(changes[id]) || 0));
        if (published > opened.current) setStamp(old => Math.max(old,published));
        if (!Object.keys(summaries).length && !Object.keys(chronicles).length && !Object.keys(headlines).length) return;
        setCurrentMatches(current => current.map(m => {
          const headline = headlines[m.id];
          if (headline && currentHeadline(m,headline)
              && headline.live_revision >= (m.headline?.live_revision??0)) return {...m,headline};
          if (m.status !== "finished") return m;
          const summary = summaries[m.id];
          const href = chronicles[m.id];
          if ((!summary?.embedUrl || m.summary) && (!href || href === m.chronicleHref)) return m;
          return { ...m, ...(!m.summary && summary?.embedUrl ? {summary} : {}),
            ...(href?.startsWith("/noticias/") ? {chronicleHref:href} : {}) };
        }));
      } catch {
        // Keep the existing links. Retry on the next visible minute.
      } finally {
        window.clearTimeout(timeout);
      }
    })();
    return () => { controller.abort(); window.clearTimeout(timeout); };
  }, [missing, summaryMinute, bodyMatchId, edition]);

  return (
    <MatchStripContext.Provider value={{ currentMatches:localMatches, calendar:currentMatches, nowMs, interruptedAt, watchPhoto, goalClips, notices }}>
      {stopped.length > 0 ? <div role="status" style={{ background: "#052243", color: "white", font: "14px/2 system-ui", textAlign: "center" }}>
        {stopped.length === 1
          ? <>Atualização interrompida num jogo. Última confirmação às {new Date(stopped[0]).toLocaleTimeString("pt-PT",
            { timeZone: "Europe/Lisbon", hour: "2-digit", minute: "2-digit" })}.</>
          : <>Atualização interrompida em {stopped.length} jogos. Consulte a hora de confirmação de cada marcador.</>}
      </div> : null}
      {stamp > 0 ? <RefreshEdition stamp={stamp} /> : null}
      {children}
    </MatchStripContext.Provider>
  );
}
