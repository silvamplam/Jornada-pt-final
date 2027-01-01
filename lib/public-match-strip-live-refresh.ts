// The local clock and the scoreboard have different lifetimes.
export const PUBLIC_MATCH_STRIP_REFRESH_INTERVAL_MS = 15_000;
export const PUBLIC_MATCH_STRIP_LIVE_INTERVAL_MS = 3_000;
export const PUBLIC_MATCH_STRIP_MAX_MATCH_IDS = 50;

const MATCH_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PublicMatchStripLiveUpdate = Pick<import("./match-coverage").CoverageFields,"premier_goals"> & {
  id: string;
  live_revision: number;
  status: string | null;
  minute: number | string | null;
  live_started_at: string | null;
  live_base_minute: number | string | null;
  is_clock_running: boolean | null;
  home_score: number | null;
  away_score: number | null;
};

export function parsePublicMatchStripMatchIds(value: string | null) {
  if (!value) return [];

  const uniqueIds: string[] = [];
  const seen = new Set<string>();

  for (const candidate of value.split(",")) {
    const id = candidate.trim().toLowerCase();
    if (!MATCH_ID_PATTERN.test(id) || seen.has(id)) continue;

    seen.add(id);
    uniqueIds.push(id);

    if (uniqueIds.length === PUBLIC_MATCH_STRIP_MAX_MATCH_IDS) break;
  }

  return uniqueIds;
}

type StripMatch = { id: string; kickoff_at?: string | null } & Partial<PublicMatchStripLiveUpdate>;

export function publicLiveMatchIds(matches: readonly StripMatch[], nowMs: number) {
  const ids = matches.filter((match) => {
    const status = match.status?.trim().toLowerCase();
    const sinceKickoff = nowMs - Date.parse(match.kickoff_at ?? "");
    if (status === "live" || status === "halftime") {
      // A stale archive must not poll indefinitely. Live games can lack a kickoff.
      return !Number.isFinite(sinceKickoff) || sinceKickoff < 6 * 60 * 60_000;
    }
    // A scheduled card can become live without a navigation. Never infer a score.
    return (!status || status === "scheduled")
      && sinceKickoff >= -2 * 60_000 && sinceKickoff < 3 * 60 * 60_000;
  }).map((match) => match.id);
  // All surfaces share the same URL regardless of visual order.
  return parsePublicMatchStripMatchIds(ids.join(",")).sort().join(",");
}

function validMinute(value: unknown) {
  return value === null || (typeof value === "number" && Number.isInteger(value) && value >= 0)
    || (typeof value === "string" && /^\d+$/.test(value));
}

function validScore(value: unknown) {
  return value === null || (typeof value === "number" && Number.isInteger(value) && value >= 0);
}

export function isCompleteUpdate(row: StripMatch): row is PublicMatchStripLiveUpdate {
  return typeof row?.id === "string"
    && typeof row.live_revision === "number" && Number.isSafeInteger(row.live_revision) && row.live_revision >= 0
    && typeof row.status === "string" && row.status.length > 0
    && validMinute(row.minute) && validMinute(row.live_base_minute)
    && (row.live_started_at === null || typeof row.live_started_at === "string")
    && (row.is_clock_running === null || typeof row.is_clock_running === "boolean")
    && validScore(row.home_score) && validScore(row.away_score)
    && (row.home_score === null) === (row.away_score === null);
}

function latestCompleteUpdates(updates: readonly StripMatch[]) {
  const newest = new Map<string, PublicMatchStripLiveUpdate>();
  for (const update of updates) {
    if (!isCompleteUpdate(update)) continue;
    const id = update.id.toLowerCase();
    if (update.live_revision > (newest.get(id)?.live_revision ?? -1)) newest.set(id, update);
  }

  return newest;
}

export type LiveConfirmation = { revision: number; at: number };

// Each fixture owns its last good timestamp. A cache entry older than the
// displayed revision cannot confirm it. A more recent VAR correction can.
export function reconcileLiveBatch(
  requested: readonly string[], rows: readonly StripMatch[],
  previous: ReadonlyMap<string, LiveConfirmation>, nowMs: number
) {
  const newest = latestCompleteUpdates(rows);
  const confirmed = new Map(previous);
  const interrupted: Record<string, number> = {};
  const updates: PublicMatchStripLiveUpdate[] = [];
  for (const id of requested) {
    const key = id.toLowerCase();
    const row = newest.get(key);
    const last = previous.get(key);
    if (!row || row.live_revision < (last?.revision ?? -1)) {
      interrupted[key] = last?.at ?? nowMs;
      continue;
    }
    confirmed.set(key, { revision: row.live_revision, at: nowMs });
    updates.push(row);
  }
  return { confirmed, interrupted, updates };
}

export function mergePublicMatchStripLiveUpdates<T extends StripMatch>(
  matches: T[], updates: readonly StripMatch[]
): T[] {
  if (!updates.length) return matches;
  const newest = latestCompleteUpdates(updates);
  let changed = false;
  const next = matches.map((match) => {
    const update = newest.get(match.id.toLowerCase());
    // Compare revisions, never goals or minutes. A VAR correction can lower both.
    if (!update || update.live_revision <= (match.live_revision ?? -1)) return match;
    changed = true;
    return {
      ...match,
      live_revision: update.live_revision,
      ...(update.premier_goals !== undefined && {premier_goals:update.premier_goals}),
      status: update.status,
      minute: update.minute,
      live_started_at: update.live_started_at,
      live_base_minute: update.live_base_minute,
      is_clock_running: update.is_clock_running,
      home_score: update.home_score,
      away_score: update.away_score
    };
  });

  return changed ? next : matches;
}

// Once a match is over, stop score polling. Only look for a missing replay
// during the post-match window, in one request shared by the whole strip.
export function pendingSummaryIds(matches: readonly (StripMatch & { summary?: unknown })[], nowMs: number) {
  const pending = matches.filter(match => {
    const elapsed = nowMs - Date.parse(match.kickoff_at ?? "");
    return match.status === "finished" && !match.summary && elapsed >= 0 && elapsed < 5 * 3600000;
  });
  return parsePublicMatchStripMatchIds(pending.map(match => match.id).join(",")).sort().join(",");
}

// No extra score requests. Use the same minute and URL for every visible card,
// including a recently finished game whose video became available first.
export function pendingPublicationIds(matches: readonly (StripMatch & {
  summary?: unknown; chronicleHref?: string | null; beforeEvent?: unknown; match_press_links?: unknown;
})[], nowMs: number, phases?: ReadonlyMap<string,string>, visiblePhotos?: ReadonlyMap<string,number>,
  bodyMatchId?: string, followReports?: readonly string[], completedReports?: ReadonlySet<string>,
  checkedFinals?: ReadonlySet<string>) {
  const pending = matches.filter(m => {
    const age = nowMs - Date.parse(m.kickoff_at ?? "");
    const watching = visiblePhotos?.has(m.id) === true;
    const phase = phases?.get(m.id);
    if (m.status === "scheduled") {
      if (age>=30000 && age<10800000 && (m.id===bodyMatchId || watching)) return true;
      return m.match_press_links !== undefined && age >= -90 * 60000 && age < 0
        && (!phase || (watching && phase !== "warmup") || age >= -3 * 60000 || new Date(nowMs).getUTCMinutes() % 5 === 0);
    }
    if (m.status === "live" || m.status === "halftime") {
      // Even after a match photo is found, the published headline can change.
      return age >= 0 && age < 5*3600000 && (m.id === bodyMatchId || watching || (followReports !== undefined && Boolean(m.home_score || m.away_score)));
    }
    // A replay can precede the final text. Follow a visible provisional
    // chronicle in the same batch, without reactivating score polling.
    // On a fresh live edition, recover pending clips once even after the
    // polling window. Do not start a new timer or poll archived fixtures.
    if (m.status==="finished" && age>=5*3600000)
      return followReports!==undefined && !!checkedFinals && !checkedFinals.has(m.id) &&
        !m.summary && Boolean(m.home_score || m.away_score);
    // Only the live edition supplies explicit null when a report is missing
    // at page load. A replay can already exist when the reader arrives.
    const reportMissing = (m.chronicleHref === null && !completedReports?.has(m.id)) || (m.beforeEvent && !m.chronicleHref);
    const revising = (followReports?.includes(m.id) || m.beforeEvent) && !completedReports?.has(m.id);
    return m.status === "finished" && age >= 0 && age < 5*3600000
      && (!m.summary || reportMissing || revising);
  });
  return parsePublicMatchStripMatchIds(pending.map(m => m.id).join(",")).sort().join(",");
}
