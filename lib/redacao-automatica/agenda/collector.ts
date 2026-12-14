import { createHash } from "node:crypto";
import { load } from "cheerio";
import { createHttpPageLoader, type HttpPageLoaderOptions } from "../page-loaders/http-page-loader";
import type { Feed, Health, Mention } from "./model";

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
export type Progress = Partial<Record<Feed, Checkpoint>>;
export type Headline = Pick<Mention, "source" | "title" | "url" | "published"> & { updated: string | null };
export type Batch = { progress: Progress; headlines: Headline[] };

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

export function parseChannel(source: Feed, body: string, now: number): Headline[] {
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
    if ((raw && published === null) || (published && published > now)) continue;
    valid++;
    const changed = updated && updated <= now && updated > (published ?? 0) ? updated : null;
    if ((changed ?? published ?? 0) < now - 48 * 3600000) continue;
    const categories = node
      .children("category")
      .toArray()
      .map((c) => $(c).text())
      .join(" ");
    if (!relevant(channel.filter, url, title, categories) || !editorialTitle(title, url)) continue;
    if (!entries.has(url))
      entries.set(url, {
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

type Options = Pick<HttpPageLoaderOptions, "fetchImpl" | "resolveHostname">;
function header(value: string | null) {
  return value && value.length <= 256 && /^[\x20-\x7e]+$/.test(value) ? value : undefined;
}

async function collectOne(code: Feed, previous: Checkpoint | undefined, now: number, options: Options) {
  const channel = channels[code];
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
            maxBytes: code === "noticias" ? 5 * 1024 * 1024 : 1024 * 1024,
            maxRedirects: 0,
            allowedContentTypes: ["application/rss+xml", "application/xml", "text/xml"],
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
      const entries = parseChannel(code, result.value.body, now);
      const digest = createHash("sha256").update(JSON.stringify(entries)).digest("hex");
      return {
        state: { ...base, etag, modified, digest, count: entries.length },
        rows: previous?.digest === digest ? [] : entries,
      };
    }
    error = result.error.statusCode ? "HTTP " + result.error.statusCode : result.error.code;
  } catch (e) {
    if (e instanceof Error && e.message === "no_items") error = "no_items";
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
  // Allow time for the slowest remaining request and the single database write.
  // Leave overdue channels due if the cycle runs out of time.
  const due = (code: Feed) => {
    const state = previous[code];
    if (!state) return 0;
    // A new channel has no usable data. Retry the first network timeout once
    // on the next scheduled cycle. Never shorten a publisher's HTTP backoff.
    if (!state.okAt && state.error === "timeout" && state.failures === 1)
      return Date.parse(state.checked) + 5 * 60000;
    return Date.parse(state.due) || 0;
  };
  const queue = (Object.keys(channels) as Feed[])
    .filter((code) => due(code) <= now + 10000)
    .sort((a, b) => due(a) - due(b));
  const until = Date.now() + 27000;
  async function worker() {
    while (Date.now() < until) {
      const code = queue.shift();
      if (!code) return;
      const { state, rows } = await collectOne(code, previous[code], now, options);
      progress[code] = state;
      headlines.push(...rows);
    }
  }
  await Promise.all(Array.from({ length: Math.min(8, queue.length) }, worker));
  return { progress, headlines };
}
