import { createHash } from "node:crypto";
import { load } from "cheerio";
import { createHttpPageLoader, type HttpPageLoaderOptions } from "../page-loaders/http-page-loader";
import type { Feed, Health, Mention } from "./model";

import { abolaPath } from "../adapters/article-paths";
import { evaluateSourceExecution, findRegisteredSource } from "../source-registry";
import { covers, parseCover, type Cover, type CoverCode, type Edition } from "./covers";
import { channels } from "./channels";
import { editorialTitle, relevant } from "./quality";

export { channels };
export type Checkpoint = Health & {
  count: number;
  etag?: string;
  modified?: string;
  digest?: string;
  failures: number;
};
type ChannelCode = Feed | CoverCode;
export type Progress = Partial<Record<ChannelCode, Checkpoint>>;
export type Headline = Pick<Mention, "source" | "title" | "url" | "published"> & { updated: string | null };
export type Batch = { progress: Progress; headlines: Headline[]; editions: Edition[] };

const lisbon = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Lisbon",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function instant(value: string) {
  // Notícias ao Minuto emits local wall time, including in summer.
  if (/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d$/.test(value)) {
    const local = value.replace("T", " ");
    const t = Date.parse(local.replace(" ", "T") + "Z");
    if (Number.isFinite(t)) {
      for (const utc of [t, t - 3600000]) if (lisbon.format(utc) === local) return utc;
    }
    return null;
  }
  if (!/(Z|GMT|UTC|[+-]\d\d:?\d\d)$/i.test(value)) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

function articleUrl(source: Feed, raw: string) {
  const channel = channels[source];
  const hosts = channel.hosts ?? [new URL(channel.url).hostname];
  try {
    const url = new URL(raw);
    if (
      !hosts.includes(url.hostname) ||
      url.username ||
      url.password ||
      url.port ||
      url.protocol !== "https:" ||
      url.pathname === "/" ||
      raw.length > 1024
    )
      return null;
    if (source === "abola") {
      if (!abolaPath.test(url.pathname)) return null;
      return url.origin + url.pathname.replace(/\/$/, "");
    }
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (/^(?:utm_|at_medium$|at_campaign$|fbclid$|gclid$)/i.test(key)) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    return url.href.length <= 1024 ? url.href : null;
  } catch {
    return null;
  }
}

function parseEntries(source: Feed, body: string, now: number): Headline[] {
  const channel = channels[source];
  const news = channel.format === "news";
  // One publisher sends a bare, inert marker. Never allow a DTD or entities.
  if (source === "gazzetta") body = body.replace(/^\s*<!DOCTYPE xml>\s*/, "");
  const xml = body.replace(/<!--[\s\S]*?-->/g, "").trimEnd();
  if (/<!DOCTYPE|<!ENTITY/i.test(body) || !xml.endsWith(news ? "</urlset>" : "</rss>"))
    throw new Error("invalid_feed");
  const $ = load(body, { xml: true });
  const entries = new Map<string, Headline>();
  let valid = 0;
  for (const el of $(news ? "urlset > url" : "rss > channel > item").toArray()) {
    const node = $(el);
    const metadata = news ? node.children("news\\:news").first() : node;
    const get = (name: string) => metadata.children(name).first().text().trim();
    const url = articleUrl(
      source,
      news ? node.children("loc").first().text().trim() : get("link") || get("guid"),
    );
    let title = get(news ? "news\\:title" : "title");
    if (/<[^>]*>|&(?:#\d+|#x[\da-f]+|[a-z]+);/i.test(title)) title = load(title, {}, false).root().text();
    title = title
      .replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 420);
    if (!url || !title) continue;
    const raw = news ? get("news\\:publication_date") : get("pubDate") || get("dc\\:date");
    const published = instant(raw);
    const updated = news
      ? null
      : instant(get("updated") || get("atom\\:updated") || get("dcterms\\:modified"));
    if (((news || raw) && published === null) || (published && published > now)) continue;
    valid++;
    const changed = updated && updated <= now && updated > (published ?? 0) ? updated : null;
    if (source !== "abola" && (changed ?? published ?? 0) < now - 48 * 3600000) continue;
    const categories = node
      .children("category")
      .toArray()
      .map((c) => $(c).text())
      .join(" ");
    if (!relevant(channel.filter, url, title, categories) || !editorialTitle(title, url)) continue;
    const key = source === "abola" ? abolaPath.exec(new URL(url).pathname)![1] : url;
    if (!entries.has(key))
      entries.set(key, {
        source,
        url,
        title,
        published: published ? new Date(published).toISOString() : null,
        updated: changed ? new Date(changed).toISOString() : null,
      });
  }
  if (!valid) throw new Error("no_items");
  return [...entries.values()].sort((a, b) => a.url.localeCompare(b.url));
}

function inHorizon(entries: Headline[], now: number) {
  return entries.filter((row) => Date.parse(row.updated ?? row.published ?? "") >= now - 48 * 3600000);
}

export function parseChannel(source: Feed, body: string, now: number): Headline[] {
  return inHorizon(parseEntries(source, body, now), now);
}

function fingerprint(rows: Headline[]) {
  return createHash("sha256").update(JSON.stringify(rows)).digest("hex");
}

// Check the XML independently of the moving 48 h display window. When the prefix
// is identical, only the newly published rows need to cross the database boundary.
// A correction, deletion or late arrival falls back to the full idempotent upsert.
function readFeed(source: Feed, body: string, now: number, previous?: Checkpoint) {
  const all = parseEntries(source, body, now);
  const recent = inHorizon(all, now);
  const digest = fingerprint(all);
  let rows = digest === previous?.digest ? [] : recent;
  if (source === "abola" && rows.length && previous?.okAt && previous.digest) {
    const cutoff = Date.parse(previous.okAt);
    if (fingerprint(all.filter((row) => Date.parse(row.published!) <= cutoff)) === previous.digest)
      rows = recent.filter((row) => Date.parse(row.published!) > cutoff);
  }
  return { digest, rows, count: recent.length };
}

type Options = Pick<HttpPageLoaderOptions, "fetchImpl" | "resolveHostname"> & {
  mode?: "legacy" | "record";
};
function header(value: string | null) {
  return value && value.length <= 256 && /^[\x20-\x7e]+$/.test(value) ? value : undefined;
}

function isCover(code: ChannelCode): code is CoverCode {
  return code.startsWith("cover_");
}
type Result = { state: Checkpoint; rows: Headline[]; edition?: Edition };
async function collectOne(
  code: ChannelCode,
  previous: Checkpoint | undefined,
  now: number,
  options: Options,
): Promise<Result> {
  const cover = isCover(code) ? (code.slice(6) as Cover) : null;
  const channel = isCover(code) ? covers[cover!] : channels[code];
  const checked = new Date(now).toISOString();
  const due = (minutes: number) => new Date(now + minutes * 60000).toISOString();
  const base = { checked, okAt: checked, error: null, failures: 0, due: due(channel.minutes) };
  const host = new URL(channel.url).hostname;
  let notModified = false;
  let etag: string | undefined, modified: string | undefined;
  const fetcher = options.fetchImpl ?? globalThis.fetch;
  const loader = createHttpPageLoader({
    resolveHostname: options.resolveHostname,
    resolvePolicy: (source) =>
      source === code
        ? {
            sourceCode: code,
            allowedHostnames: [host],
            allowedProtocols: ["https:"],
            allowedPurposes: ["listing"],
            timeoutMs: 14000,
            maxBytes: (cover ? 2 : code === "noticias" ? 5 : 1) * 1024 * 1024,
            maxRedirects: 0,
            allowedContentTypes: cover
              ? ["text/html"]
              : ["application/rss+xml", "application/xml", "text/xml"],
            acceptedStatusCodes: [200],
            userAgent: "Jornada.pt-Newsroom/1.0 (+https://www.jornada.pt/)",
            acceptLanguage: "pt-PT,pt;q=0.9,en;q=0.5",
          }
        : null,
    async fetchImpl(input, init) {
      const headers = new Headers(init?.headers);
      headers.set("Accept-Encoding", "gzip, deflate");
      if (previous?.etag) headers.set("If-None-Match", previous.etag);
      if (previous?.modified) headers.set("If-Modified-Since", previous.modified);
      const response = await fetcher(input, { ...init, headers });
      notModified = response.status === 304 && !!previous?.digest && !!(previous.etag || previous.modified);
      etag = header(response.headers.get("etag"));
      modified = header(response.headers.get("last-modified"));
      return response;
    },
  });
  let error = "invalid_feed";
  try {
    const result = await loader.load({ sourceCode: code, url: channel.url, purpose: "listing" });
    if (notModified && previous) return { state: { ...previous, ...base }, rows: [] };
    if (result.ok) {
      if (isCover(code)) {
        const slots = parseCover(cover!, result.value.body);
        const digest = createHash("sha256").update(JSON.stringify(slots)).digest("hex");
        return {
          state: { ...base, etag, modified, digest, count: slots.length },
          rows: [],
          edition: digest === previous?.digest ? undefined : { source: cover!, slots },
        };
      }
      const { digest, rows, count } = readFeed(code, result.value.body, now, previous);
      return { state: { ...base, etag, modified, digest, count }, rows };
    }
    error = result.error.statusCode ? "HTTP " + result.error.statusCode : result.error.code;
  } catch (e) {
    if (cover) error = "invalid_cover";
    else if (e instanceof Error && e.message === "no_items") error = "no_items";
  }
  const failures = Math.min(7, (previous?.failures ?? 0) + 1);
  return {
    state: {
      ...previous,
      checked,
      error,
      failures,
      count: previous?.count ?? 0,
      okAt: previous?.okAt ?? null,
      due: due(Math.min(360, channel.minutes * 2 ** failures)),
    },
    rows: [],
  };
}

export async function collectAgenda(
  previous: Progress,
  now = Date.now(),
  options: Options = {},
): Promise<Batch> {
  const progress = { ...previous };
  const headlines: Headline[] = [];
  const editions: Edition[] = [];
  // Allow time for the slowest remaining request and the single database write.
  // Leave overdue channels due if the cycle runs out of time.
  const due = (code: ChannelCode) => {
    const state = previous[code];
    if (!state) return 0;
    // A new channel has no usable data. Retry the first network timeout once
    // on the next scheduled cycle. Never shorten a publisher's HTTP backoff.
    if (!isCover(code) && !state.okAt && state.error === "timeout" && state.failures === 1)
      return Date.parse(state.checked) + 5 * 60000;
    return Date.parse(state.due) || 0;
  };
  // The Record listing is a separate manual command, never part of cron.
  let codes: ChannelCode[] = Object.keys(channels) as Feed[];
  if (options.mode === "record") {
    const source = findRegisteredSource("record");
    codes = source && evaluateSourceExecution(source, "manual").ok ? ["cover_record"] : [];
  } else if (options.mode === "legacy") {
    codes = codes.filter((code) => code !== "abola");
  } else {
    codes.push("cover_abola", "cover_zerozero");
  }
  const queue = codes.filter((code) => due(code) <= now + 10000).sort((a, b) => due(a) - due(b));
  const until = Date.now() + 27000;
  async function worker() {
    while (Date.now() < until) {
      const code = queue.shift();
      if (!code) return;
      const { state, rows, edition } = await collectOne(code, previous[code], now, options);
      progress[code] = state;
      headlines.push(...rows);
      if (edition) editions.push(edition);
    }
  }
  await Promise.all(Array.from({ length: Math.min(8, queue.length) }, worker));
  return { progress, headlines, editions };
}
