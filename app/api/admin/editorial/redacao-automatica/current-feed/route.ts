import { NextResponse } from "next/server";

import { refreshNewsroomCurrentFeed } from "@/lib/redacao-automatica/newsroom-current-feed";
import { feedRedirectLocation } from "@/lib/redacao-automatica/current-feed-report-transport";
import type { FeedReport } from "@/lib/redacao-automatica/current-feed-report";
import {
  newsroomTopicPeriod,
} from "@/lib/redacao-automatica/newsroom-topic-search";

export const maxDuration = 300;

function cleanText(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value.trim() : "";
}

const LEGACY_PATH = "/admin/editorial/redacao-automatica";
const MESA_PATH = "/admin/editorial/redacao-automatica/mesa";

function safeReturnTo(value: string): string {
  if (!value) {
    return LEGACY_PATH;
  }
  try {
    const url = new URL(value, "https://jornada.local");
    if (url.origin !== "https://jornada.local" || url.pathname !== MESA_PATH) {
      return LEGACY_PATH;
    }
    return `${url.pathname}${url.search}`;
  } catch {
    return LEGACY_PATH;
  }
}

function redirectTo(path: string, report: FeedReport, params: Record<string, string>) {
  const url = new URL(path, "https://jornada.local");
  for (const key of Array.from(url.searchParams.keys())) {
    if (key.startsWith("feed_")) url.searchParams.delete(key);
  }
  for (const [key, value] of Object.entries(params)) {
    if (value) {
      url.searchParams.set(key, value);
    }
  }

  return new NextResponse(null, {
    status: 303,
    headers: { Location: feedRedirectLocation(url, report), "Cache-Control": "private, no-store" },
  });
}

export async function POST(request: Request) {
  const formData = await request.formData();
  const period = newsroomTopicPeriod(cleanText(formData.get("period")));
  const source = cleanText(formData.get("source"));
  const query = cleanText(formData.get("query"));
  const view = cleanText(formData.get("view"));
  const returnTo = safeReturnTo(cleanText(formData.get("return_to")));
  const result = await refreshNewsroomCurrentFeed(source || null);

  if (!result.ok) {
    return redirectTo(returnTo, result.report, {
      period,
      ...(source ? { source } : {}),
      ...(query ? { query } : {}),
      ...(view ? { view } : {}),
      feed_error: result.error.code,
    });
  }

  return redirectTo(returnTo, result.report, {
    period,
    ...(source ? { source } : {}),
    ...(query ? { query } : {}),
    ...(view ? { view } : {}),
    feed_state: result.value.status,
    feed_available: String(result.value.availableCount),
    feed_created: String(result.value.createdCount),
    feed_updated: String(result.value.updatedCount),
    feed_existing: String(result.value.existingCount),
    feed_failed: String(result.value.failedCount),
    feed_more: result.value.hasMore ? "1" : "0",
  });
}
