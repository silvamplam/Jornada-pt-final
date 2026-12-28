import { createHash } from "node:crypto";
import { getCache } from "@vercel/functions";
import { getPublicLiveMinute } from "./live-match-clock";
import type { PublicSeasonMatch } from "./public-matchday";
import { getPublicTeamName } from "./public-team-name";
import { currentPublicReader } from "./public-read-context";

type Item = { title?: string | null; subtitle?: string | null; linkUrl?: string | null };
type Story = { title: string; subtitle: string; href: string | null };
export type PublicEdition = {
  path: string; at: number; section: string; stories: Story[]; paragraphs: string[];
  matches: { home: string; away: string; score: string; label: string }[];
};
const TTL = 6 * 3600;
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const namespace = () => "jornada-edition-v1-" + digest(JSON.stringify([
  process.env.VERCEL_PROJECT_ID, process.env.VERCEL_ENV, process.env.NEXT_PUBLIC_SUPABASE_URL,
])).slice(0, 24);
const storage = () => getCache({ namespace: namespace() });
const tag = (path: string) => namespace() + "-" + digest(path);

export function publicPath(value: string) {
  return value === "/" || (value.length < 512 &&
    /^\/(?:(?:noticias|conteudos)\/[\p{L}\p{N}_-]+|competicoes\/[\w-]+\/[\w-]+(?:\/jornadas\/[1-9]\d{0,3})?)$/u.test(value));
}
function articlePath(path?: string | null) {
  return path && (path.startsWith("/noticias/") || path.startsWith("/conteudos/")) && publicPath(path) ? path : null;
}

function scoreboard(match: PublicSeasonMatch, at: number) {
  const name = (team: PublicSeasonMatch["homeTeam"]) => getPublicTeamName({
    name: team?.name, publicName: team?.public_name, shortName: team?.short_name,
  }, "compact");
  const minute = getPublicLiveMinute(match, new Date(at));
  const status = match.status;
  const label = status === "finished" ? "Final" : status === "halftime" ? "Intervalo"
    : status === "live" ? (minute == null ? "Em jogo" : minute + "′")
    : status === "postponed" ? "Adiado"
    : match.kickoff_at && Number.isFinite(Date.parse(match.kickoff_at))
      ? new Intl.DateTimeFormat("pt-PT", { timeZone: "Europe/Lisbon", day: "numeric", month: "short",
          hour: "2-digit", minute: "2-digit" }).format(new Date(match.kickoff_at)) : "Por disputar";
  return { home: name(match.homeTeam), away: name(match.awayTeam), label,
    score: match.home_score != null && match.away_score != null && status !== "scheduled"
      ? match.home_score + "–" + match.away_score : "" };
}

// Deliberately project only the fields printed in the public edition. The full
// server context can include a draft, an editorial workspace or signed URLs.
export function makeEdition(path: string, at: number, section: string, items: readonly Item[],
  matches: readonly PublicSeasonMatch[] = [], paragraphs: string[] = []): PublicEdition {
  const seen = new Set<string>();
  const stories: Story[] = [];
  for (const item of items) {
    const title = item.title?.trim();
    const href = articlePath(item.linkUrl);
    if (!title || seen.has(href || title)) continue;
    seen.add(href || title);
    stories.push({ title, subtitle: item.subtitle?.trim() || "", href });
    if (stories.length >= 30) break;
  }
  return { path, at, section, stories, paragraphs, matches: matches.slice(0, 24).map(m => scoreboard(m, at)) };
}

let lastWarning = -Infinity;
export function publicWarning(reason: string) {
  if (Date.now() - lastWarning < 60_000) return;
  lastWarning = Date.now();
  console.warn("jornada.public.degraded", { reason });
}

async function bounded<T>(fn: () => Promise<T>): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([fn(), new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("cache-timeout")), 350);
    })]);
  } catch { publicWarning("edition-cache"); }
  finally { clearTimeout(timer); }
}

// A cache miss or eviction is always allowed. Never use an expired edition,
// a different competition or a cached failure as the current matchday.
export async function savedEdition(path: string): Promise<PublicEdition | null> {
  if (!publicPath(path)) return null;
  const value = await bounded(() => storage().get(path)) as PublicEdition | undefined;
  if (!value || typeof value.path !== "string" || !Array.isArray(value.stories) || !value.stories.length ||
      !Number.isSafeInteger(value.at) || value.at > Date.now() ||
      value.at < Date.now() - TTL * 1000 || !publicPath(value.path) ||
      !(path === value.path || (path === "/" && value.path.startsWith("/competicoes/liga-portugal/"))
        || value.path.startsWith(path + "/jornadas/"))) return null;
  return value;
}

const saved = new Map<string, { at: number; hash: string }>();
export async function saveEdition(edition: PublicEdition, current = false) {
  const reader = currentPublicReader();
  if (reader?.signal.aborted || reader?.unavailable || reader?.denied || !publicPath(edition.path)
      || !edition.stories.length) return;
  const serialized = JSON.stringify({ ...edition, at: 0 });
  if (Buffer.byteLength(serialized) > 250_000) return;
  const hash = digest(serialized);
  const keys = [edition.path];
  if (current && edition.path.includes("/jornadas/")) {
    keys.push(edition.path.split("/jornadas/")[0]);
    if (edition.path.startsWith("/competicoes/liga-portugal/")) keys.push("/");
  }
  const tags = [...new Set([tag(edition.path), ...edition.stories.flatMap(s => s.href ? [tag(s.href)] : [])])];
  await Promise.all(keys.map(async key => {
    const scoped = namespace() + key;
    const previous = saved.get(scoped);
    if (previous && (previous.at > edition.at || (previous.hash === hash && edition.at - previous.at < 60_000))) return;
    await bounded(async () => {
      const cache = storage();
      const last = await cache.get(key) as PublicEdition | null;
      if (reader?.signal.aborted || (last && last.at > edition.at)) return;
      if (last && edition.at - last.at < 60_000 && digest(JSON.stringify({ ...last, at: 0 })) === hash) {
        if (saved.size < 128) saved.set(scoped, { at: last.at, hash });
        return;
      }
      // Visiting a previous round must never move the front page backwards.
      if (key !== edition.path && last?.path?.split("/jornadas/")[0] === edition.path.split("/jornadas/")[0] &&
          Number(last.path.split("/jornadas/")[1]) > Number(edition.path.split("/jornadas/")[1])) return;
      await cache.set(key, edition, { ttl: TTL, tags, name: "public-edition" });
      if (saved.size >= 128) saved.delete(saved.keys().next().value!);
      saved.set(scoped, { at: edition.at, hash });
    });
  }));
}

export async function forgetEdition(path: string) {
  if (!publicPath(path)) return;
  saved.clear();
  await bounded(() => storage().expireTag(tag(path)));
}
