"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { OperationalDeskSourceItem } from "@/lib/redacao-automatica/newsroom-operational-desk-read-model";
import type { MesaArchiveSourceItem } from "@/lib/redacao-automatica/newsroom-mesa-archive-read-model";
import { MESA_WINDOW_SIZE, type MesaWindowSpec } from "@/lib/redacao-automatica/newsroom-mesa-window-contract";
import styles from "./mesa.module.css";

type Batch = {
  sources: OperationalDeskSourceItem[];
  archive: MesaArchiveSourceItem[];
  offset: number;
};

export function useMesaContinuation(spec: MesaWindowSpec, ids: readonly string[]) {
  const { view, sourceCode, filter } = spec;
  const [batch, setBatch] = useState<Batch>({ sources: [], archive: [], offset: MESA_WINDOW_SIZE });
  const [status, setStatus] = useState<"idle" | "loading" | "failed">("idle");
  const pending = useRef<AbortController | null>(null);
  const consumed = useRef(MESA_WINDOW_SIZE);
  useEffect(() => () => { pending.current?.abort(); pending.current = null; }, []);
  const more = useCallback(async () => {
    if (pending.current || consumed.current !== batch.offset || batch.offset >= ids.length) return;
    const requested = ids.slice(batch.offset, batch.offset + MESA_WINDOW_SIZE);
    const controller = new AbortController();
    pending.current = controller;
    setStatus("loading");
    try {
      const response = await fetch("/api/admin/editorial/redacao-automatica/mesa/fontes", {
        method: "POST", cache: "no-store", signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ view, filter, sourceCode, ids: requested }),
      });
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (controller.signal.aborted) return;
      if (!result?.ok || !Array.isArray(result.items)) throw new Error();
      const positions = result.items.map((row: { newsroomArticleId: string }) => requested.indexOf(row.newsroomArticleId));
      if (positions.some((pos: number, i: number) => pos < 0 || (i > 0 && pos <= positions[i - 1]))) throw new Error();
      // A reopened, moved or reclassified source may no longer be eligible.
      // Consume the requested IDs, not the length of the returned subset.
      consumed.current = batch.offset + requested.length;
      setBatch({
        offset: consumed.current,
        archive: view === "archive" ? [...batch.archive, ...result.items] : batch.archive,
        sources: view === "archive" ? batch.sources : [...batch.sources, ...result.items],
      });
      setStatus("idle");
    } catch {
      if (!controller.signal.aborted) setStatus("failed");
    } finally {
      if (pending.current === controller) pending.current = null;
    }
  }, [batch, filter, ids, sourceCode, view]);
  return { ...batch, remaining: Math.max(0, ids.length - batch.offset), status, more };
}

export function MesaProgressiveList({ items, empty, storageKey, continuation }: Readonly<{
  items: readonly ReactNode[]; empty: string; storageKey: string;
  continuation: ReturnType<typeof useMesaContinuation>;
}>) {
  const { remaining, status, more, offset } = continuation;
  const list = useRef<HTMLOListElement>(null);
  const sentinel = useRef<HTMLLIElement>(null);
  const restore = useRef(0);

  useEffect(() => {
    const root = list.current;
    if (!root) return;
    try {
      const value = Number(sessionStorage.getItem(storageKey));
      if (Number.isFinite(value) && value > 0) restore.current = value;
    } catch { /* Optional. */ }
    const save = () => {
      if (!restore.current) {
        try { sessionStorage.setItem(storageKey, String(root.scrollTop)); } catch { /* Optional. */ }
      }
    };
    const cancel = () => { restore.current = 0; };
    root.addEventListener("scroll", save, { passive: true });
    root.addEventListener("wheel", cancel, { passive: true });
    root.addEventListener("touchstart", cancel, { passive: true });
    return () => {
      root.removeEventListener("scroll", save);
      root.removeEventListener("wheel", cancel);
      root.removeEventListener("touchstart", cancel);
    };
  }, [storageKey]);

  useEffect(() => {
    const root = list.current;
    if (!root || status !== "idle") return;
    if (restore.current) {
      root.scrollTop = restore.current;
      if (root.scrollTop + 1 < restore.current && remaining) { void more(); return; }
      restore.current = 0;
    }
    if (!remaining || !sentinel.current || !window.IntersectionObserver) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) void more();
    }, { root, rootMargin: "0px 0px 350px" });
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [more, remaining, offset, status]);

  if (!items.length && !remaining) return <p className={styles.emptyPanel}>{empty}</p>;
  return <ol ref={list} className={styles.sourceGrid} aria-busy={status === "loading"}>
    {items}
    {remaining > 0 ? <li key={offset} className={styles.windowMore} ref={sentinel}
      style={{ overflowAnchor: "none" }}>
      {status === "failed" ? <span role="alert">Não foi possível carregar mais fontes. </span> : null}
      <button type="button" disabled={status === "loading"} onClick={() => void more()}>
        {status === "failed" ? "Tentar de novo" : status === "loading" ? "A carregar…" : `Mostrar mais (${remaining})`}
      </button>
    </li> : null}
  </ol>;
}
