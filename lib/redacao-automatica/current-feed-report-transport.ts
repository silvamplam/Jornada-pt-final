import { deflateRawSync, inflateRawSync } from "node:zlib";
import { reportReasons, reportStages, type FeedIssue, type FeedReport, type FeedSourceReport } from "./current-feed-report";
import { findRegisteredSource } from "./source-registry";
import { safeCollectionDetail } from "./collection-error-detail";

// Reserve room for filters and legacy counters. Measure the final encoded Location too.
export const MAX_FEED_LOCATION_BYTES = 4096;
export const MAX_FEED_REPORT_BYTES = 3072;
const MAX_INFLATED_BYTES = 256 * 1024;

function compactReport(report: FeedReport, compact: NonNullable<FeedReport["compact"]>): FeedReport {
  const sources = report.sources.map((row) => {
    const groups = new Map<string, FeedIssue>();
    for (const { scope, stage, code, cause, count } of row.issues) {
      const issue: FeedIssue = compact === "reasons"
        ? { scope, stage, code, cause, count }
        : { scope, stage, code: "grouped", count };
      const key = [scope, stage, issue.code, issue.cause].join("/");
      const group = groups.get(key);
      if (group) group.count += count;
      else groups.set(key, issue);
    }
    return { ...row, issues: [...groups.values()] };
  });
  return { ...report, compact, sources };
}

// The tuple order belongs to v1. Totals and editorial labels are derived on the destination page.
function pack(report: FeedReport): string | null {
  const rows = report.sources.map((row) => [
    row.sourceCode, row.startedAt, row.finishedAt, row.planned, row.loaded, row.discovered,
    row.rejected, row.duplicates, row.candidates, row.created, row.updated, row.reused,
    row.issues.map((i) => [i.scope, i.stage, i.code, i.cause ?? null, i.http ?? null, i.count, i.detail ?? null]),
  ]);
  const data = JSON.stringify([report.startedAt, report.finishedAt, rows, report.compact ?? null]);
  if (Buffer.byteLength(data) > MAX_INFLATED_BYTES) return null;
  const value = "1." + deflateRawSync(data).toString("base64url");
  return value.length <= MAX_FEED_REPORT_BYTES ? value : null;
}

export function encodeFeedReport(report: FeedReport): string {
  // The final form has at most two groups per known stage and registered source.
  return pack(report) ?? pack(compactReport(report, "reasons")) ?? pack(compactReport(report, "stages")) ?? "";
}

export function feedRedirectLocation(url: URL, report: FeedReport): string {
  const value = encodeFeedReport(report);
  url.searchParams.set("feed_report", value || "unavailable");
  const location = url.pathname + url.search;
  if (Buffer.byteLength(location) <= MAX_FEED_LOCATION_BYTES) return location;

  // Only an oversized return path/filter can exhaust the reserved space.
  // Keep the destination and legacy result, discarding optional filters first.
  const compact = new URL(url.pathname, url.origin);
  compact.searchParams.set("feed_report", value || "unavailable");
  for (const key of ["feed_state", "feed_error", "feed_available", "feed_created", "feed_updated",
    "feed_existing", "feed_failed", "feed_more", "tab", "classification", "view", "period", "source", "query"]) {
    const param = url.searchParams.get(key);
    if (!param) continue;
    compact.searchParams.set(key, param);
    if (Buffer.byteLength(compact.pathname + compact.search) > MAX_FEED_LOCATION_BYTES) compact.searchParams.delete(key);
  }
  return compact.pathname + compact.search;
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isTime(value: unknown): value is number {
  return isCount(value) && value <= 8640000000000000;
}

function isKey<T extends object>(dictionary: T, key: unknown): key is keyof T {
  return typeof key === "string" && Object.hasOwn(dictionary, key);
}

function decodeIssue(value: unknown): FeedIssue | null {
  if (!Array.isArray(value) || value.length !== 7) return null;
  const [scope, stage, code, cause, http, count, rawDetail] = value;
  const detail = safeCollectionDetail(rawDetail);
  if ((scope !== "collection" && scope !== "integration") || !isKey(reportStages, stage)
    || !isKey(reportReasons, code) || (cause !== null && !isKey(reportReasons, cause))
    || (http !== null && (!isCount(http) || http < 100 || http > 599))
    || (rawDetail !== null && detail !== rawDetail) || !isCount(count) || count === 0) return null;
  return { scope, stage, code, ...(cause && { cause }), ...(http && { http }), ...(detail && { detail }), count };
}

function decodeSource(value: unknown): FeedSourceReport | null {
  if (!Array.isArray(value) || value.length !== 13) return null;
  const [sourceCode, startedAt, finishedAt, planned, loaded, discovered, rejected, duplicates,
    candidates, created, updated, reused, groups] = value;
  if (typeof sourceCode !== "string" || findRegisteredSource(sourceCode)?.code !== sourceCode
    || !isTime(startedAt) || !isTime(finishedAt) || finishedAt < startedAt
    || (planned !== null && !isCount(planned)) || !value.slice(4, 12).every(isCount)
    || !Array.isArray(groups)) return null;
  const issues: FeedIssue[] = [];
  for (const group of groups) {
    const issue = decodeIssue(group);
    if (!issue) return null;
    issues.push(issue);
  }
  return { sourceCode, startedAt, finishedAt, planned, loaded, discovered, rejected, duplicates,
    candidates, created, updated, reused, issues };
}

export function decodeFeedReport(value: string | null | undefined): FeedReport | null {
  if (!value || value.length > MAX_FEED_REPORT_BYTES || !/^1\.[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const bytes = inflateRawSync(Buffer.from(value.slice(2), "base64url"), { maxOutputLength: MAX_INFLATED_BYTES });
    const data: unknown = JSON.parse(bytes.toString("utf8"));
    if (!Array.isArray(data) || (data.length !== 3 && data.length !== 4)) return null;
    const [startedAt, finishedAt, rows, compact = null] = data;
    if (compact !== null && compact !== "reasons" && compact !== "stages") return null;
    if (!isTime(startedAt) || !isTime(finishedAt) || finishedAt < startedAt || !Array.isArray(rows)) return null;
    const sources: FeedSourceReport[] = [];
    for (const row of rows) {
      const source = decodeSource(row);
      if (!source || sources.some((s) => s.sourceCode === source.sourceCode)) return null;
      sources.push(source);
    }
    return { startedAt, finishedAt, sources, ...(compact && { compact }) };
  } catch {
    return null;
  }
}
