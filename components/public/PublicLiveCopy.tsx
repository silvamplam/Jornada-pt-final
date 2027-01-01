"use client";

import { kickoffMessage } from "@/lib/liga-kickoff";
import { liveCopy, publishedCopyFor, type LiveCopy } from "@/lib/liga-match-copy";
import { openingMatchForLabel, resultHeadlineColor } from "@/lib/public-opening-score";
import { useMatchStripSnapshot } from "./PublicMatchStripProvider";
import PublicOpeningTitle from "./PublicOpeningTitle";

function useLiveCopy(label: string) {
  const snapshot = useMatchStripSnapshot();
  if (!snapshot) return null;
  // An identical cup pairing must never inherit the league's automatic copy.
  const fixture = openingMatchForLabel(label, snapshot.calendar.filter(m => !m.otherRound));
  if (!fixture) return null;
  const current = snapshot.currentMatches.find(m => m.id === fixture.id);
  if (!current) return null;
  const waiting=fixture.lineups && kickoffMessage(current.status,current.kickoff_at,snapshot.nowMs,snapshot.notices?.[current.id]);
  const copy: Partial<LiveCopy> | null = waiting ? { subtitle: waiting } : publishedCopyFor(label,current,current.headline)
    ?? (current.beforeEvent ? liveCopy(label, current.beforeEvent, current) : null);
  return { copy, current };
}

export default function PublicLiveCopy({ label, field, fallback }: {
  label: string; field: keyof LiveCopy; fallback?: string | null;
}) {
  return useLiveCopy(label)?.copy?.[field] ?? fallback ?? null;
}

export function LiveHeadline({ label, title, tag: Tag, color, align }: {
  label: string; title: string; tag: "h1" | "h2"; color?: string | null; align: boolean;
}) {
  const live = useLiveCopy(label);
  const text = live?.copy?.title ?? title;
  const titleColor = resultHeadlineColor(live?.current) ?? color;
  return align ? <PublicOpeningTitle tag={Tag} title={text} color={titleColor} />
    : <Tag style={titleColor ? {color: titleColor} : undefined}>{text}</Tag>;
}
