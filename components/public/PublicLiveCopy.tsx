"use client";

import { kickoffMessage } from "@/lib/liga-kickoff";
import { liveCopy, publishedCopyFor, type LiveCopy } from "@/lib/liga-match-copy";
import { openingMatchForLabel } from "@/lib/public-opening-score";
import { useMatchStripSnapshot } from "./PublicMatchStripProvider";
import PublicOpeningTitle from "./PublicOpeningTitle";

function useLiveCopy(label: string):Partial<LiveCopy>|null {
  const snapshot = useMatchStripSnapshot();
  if (!snapshot) return null;
  const fixture = openingMatchForLabel(label, snapshot.currentMatches);
  if (!fixture) return null;
  const current = snapshot.currentMatches.find(m => m.id === fixture.id);
  if (!current) return null;
  const waiting=fixture.lineups && kickoffMessage(current.status,current.kickoff_at,snapshot.nowMs,snapshot.notices?.[current.id]);
  if (waiting) return {subtitle:waiting};
  return publishedCopyFor(label,current,current.headline)
    ?? (current.beforeEvent ? liveCopy(label, current.beforeEvent, current) : null);
}

export default function PublicLiveCopy({ label, field, fallback }: {
  label: string; field: keyof LiveCopy; fallback?: string | null;
}) {
  const copy = useLiveCopy(label);
  return copy?.[field] ?? fallback ?? null;
}

export function LiveHeadline({ label, title, tag: Tag, color, align }: {
  label: string; title: string; tag: "h1" | "h2"; color?: string | null; align: boolean;
}) {
  const copy = useLiveCopy(label);
  const text = copy?.title ?? title;
  return align ? <PublicOpeningTitle tag={Tag} title={text} color={color} />
    : <Tag style={color ? {color} : undefined}>{text}</Tag>;
}
