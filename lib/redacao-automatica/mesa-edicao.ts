import { conferencePhase } from "../match-press-links";
import { orderedOpening, type OpeningSelection } from "../live-opening-picks";
import { excludeSelectedEditorialItemsFromLatest, publicEditorialLinkKey } from "../public-four-news-latest-dedup";
import { findJornadaStructuralMarker } from "./editorial-structural-markers";
import { agendaWords } from "./agenda/model";
import { editorialTitle } from "./agenda/quality";
import { isOfficial, media, type Medium } from "./agenda/catalog";
import { newsroomTopicSearchTerms } from "./newsroom-topic-search";

export const editionPath = "/admin/editorial/redacao-automatica/mesa/edicao";
export const editionEndpoint = "/api/admin/editorial/redacao-automatica/mesa/edicao";

export type Source = {
  source: string; url?: string; title: string; id?: string; snapshot?: string;
  published?: string; revised?: string; first_seen: string; at: string; previous?: string;
};
export type Article = {
  id: string; slug: string; title: string; status: "draft" | "published";
  created: string; published?: string; version: string; photo?: string;
  caption: boolean; complete: boolean; sources?: string[];
};
export type Slot = {
  kind: string; zone?: string; name?: string; order?: number; slot: number;
  id: string; title: string; slug?: string; photo?: string; version?: string; side?: string; related?: string[];
};
export type Game = {
  id: string; home: string; away: string; phase: string; kickoff: string | null;
  score: string | null; lineups: string | null; press: { slug: string; home?: string; away?: string }[] | null;
};
export type Layout = {
  slots: Slot[]; companion: string | null;
  picks?: OpeningSelection | null;
  latest: { id: string; title: string; linkUrl: string; time: string; pos: number }[];
  games: Game[];
};
export type Edition = {
  day: { id: string; competition: string; season: string; number: number };
  agenda?: { enabled: boolean; lastOk: string | null; errors: string[] };
  at: string; token: string; since: string; through: string; remaining: boolean;
  last: string | null; before: Layout | null; page: Layout; articles: Article[]; sources: Source[];
};
export type Confirmation = { confirmed: string; through: string; remaining: boolean };
export type Receipt = { id: string; title: string; slug: string; published?: string };

export function publicPath(day: Edition["day"]) {
  return "/competicoes/" + encodeURIComponent(day.competition) + "/" +
    encodeURIComponent(day.season.trim().replaceAll("/", "-")) + "/jornadas/" + day.number;
}

export function sourceName(source: string) {
  return Object.hasOwn(media, source) ? media[source as Medium] : source;
}

export function safeSourceUrl(value?: string) {
  try {
    const url = new URL(value ?? "");
    if (url.protocol === "https:" && !url.username && !url.password) return url;
  } catch { /* Fonte manual sem endereço. */ }
  return null;
}

function sourceKey(source: Source) {
  const url = safeSourceUrl(source.url);
  if (!url) return "manual:" + source.id;
  const story = source.source === "abola" && url.pathname.match(/-(\d{19})\/?$/)?.[1];
  if (story) return "abola:" + story;
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_.+|fbclid|gclid)$/i.test(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  return url.href;
}

function signature(title: string) {
  const words = agendaWords(title);
  const scope = words.match(/\b(?:sub \d+|feminino|feminina|futsal|andebol|hoquei|basquetebol|benfica b|porto b|sporting b)\b/g);
  const terms = newsroomTopicSearchTerms(words).filter(term => term.length >= 3 &&
    !/^(?:jogo|jogos|hoje|apos|para|com|mais|que|uma|sua|seu|dos|das|por|aos|sem|sobre|nao|tem|foi|vai|esta|primeiro|liga|futebol)$/.test(term));
  return { words, terms: new Set(terms), scope: scope?.sort().join(" ") ?? "" };
}

// Coincidência lexical nunca equivale a prova de identidade nem autoriza
// substituir um texto. Conservar factos contraditórios e todas as origens.
function relation(a: ReturnType<typeof signature>, b: ReturnType<typeof signature>) {
  if (!a.words || !b.words) return null;
  if (a.words === b.words) return "Título igual";
  if (a.scope !== b.scope) return null;
  const common = [...a.terms].filter(term => b.terms.has(term)).length;
  return common >= 3 && common / Math.max(a.terms.size,b.terms.size) >= 0.65 ? "Assunto próximo" : null;
}

export function editionSources(edition: Edition) {
  const byUrl = new Map<string,Source[]>();
  for (const item of edition.sources) {
    if (!item.id && !editorialTitle(item.title, item.url ?? "")) continue;
    const key = sourceKey(item);
    const group = byUrl.get(key) ?? [];
    group.push(item);
    byUrl.set(key,group);
  }
  const stories = edition.articles.map(article => ({ article, sig: signature(article.title) }));
  const items = [...byUrl.values()].map(variants => {
    variants.sort((a,b) => Date.parse(b.at) - Date.parse(a.at) || Number(!!b.id) - Number(!!a.id));
    const source = variants[0], sig = signature(source.title);
    const matches = stories.flatMap(({ article, sig: other }) => {
      const linked = variants.some(v => v.id && article.sources?.includes(v.id));
      const reason = linked ? "Fonte associada" : relation(sig, other);
      return reason ? [{ article, reason }] : [];
    });
    const published = variants.find(v => v.published)?.published;
    const kind = Date.parse(source.at) <= Date.parse(edition.since) ? "Sobreposição"
      : variants.some(v => v.revised && Date.parse(v.revised) > Date.parse(edition.since)) ? "Revista"
      : !published ? "Sem hora confirmada"
      : Date.parse(published) <= Date.parse(edition.since) ? "Deteção tardia" : "Nova";
    return { source, variants, sig, matches, kind, official: variants.some(v => isOfficial(v.source)) };
  });
  const ordered = items.sort((a,b) => Date.parse(b.source.at) - Date.parse(a.source.at));
  return ordered.map(({ sig, ...item }, i) => {
    const similar = ordered.find((other,j) => i !== j && relation(sig,other.sig));
    return { ...item, similar: similar?.source, duplicate: !!similar || item.matches.length > 0 || item.variants.length > 1 };
  });
}

export function slotName(slot: Slot) {
  if (slot.kind === "opening") return ["", "Manchete","Abertura 1","Abertura 2","Abertura 3","Direita"][slot.slot]
    ?? "Abertura " + slot.slot;
  const names: Record<string,string> = { faixa: "Faixa", selection: "Seleção", video_highlight: "Vídeo" };
  return (slot.name || names[slot.kind] || "Destaque") + " · " + slot.slot;
}

export function visibleLatest(page: Layout) {
  const adjacent = page.slots.filter(s => page.companion ? s.zone === page.companion : s.kind === "opening");
  const rows = page.picks && !page.companion ? orderedOpening(page.picks.items, page.latest, page.picks.unavailable) : page.latest;
  return excludeSelectedEditorialItemsFromLatest(rows, adjacent.flatMap(s => [
    { title: s.title, linkUrl: s.slug ? "/noticias/" + s.slug : null },
    ...(s.related ?? []).map(slug => ({ linkUrl: "/noticias/" + slug })),
  ])).slice(0,5);
}

export function editionDiff(before: Layout | null, after: Layout) {
  const changes: { label: string; from: string; to: string }[] = [];
  if (!before) return changes;
  const key = (s: Slot) => [s.kind,s.zone,s.slot].join("/");
  const old = new Map(before.slots.map(slot => [key(slot),slot]));
  for (const item of after.slots) {
    const prior = old.get(key(item));
    old.delete(key(item));
    const notes: string[] = [];
    if (prior?.id === item.id) {
      if (item.photo !== prior.photo) notes.push("fotografia");
      if (item.side !== prior.side || JSON.stringify(item.related) !== JSON.stringify(prior.related)) notes.push("composição da direita");
      if (item.order !== prior.order) notes.push("ordem da zona");
      if (item.name !== prior.name) notes.push("nome da zona");
      if (item.slug !== prior.slug) notes.push("endereço");
      if (item.title === prior.title && !notes.length && item.version !== prior.version) notes.push("nova versão");
      if (item.title === prior.title && !notes.length) continue;
    }
    changes.push({ label: slotName(item) + (notes.length ? " · " + notes.join(", ") : ""),
      from: prior?.title ?? "", to: item.title });
  }
  for (const item of old.values()) changes.push({ label: slotName(item), from: item.title, to: "" });
  const previous = visibleLatest(before), latest = visibleLatest(after);
  for (let i=0;i<Math.max(previous.length,latest.length);i++) {
    const a=previous[i], b=latest[i];
    if (a?.linkUrl !== b?.linkUrl || a?.title !== b?.title || a?.time !== b?.time) {
      changes.push({ label: "Últimas · " + (i+1), from: a ? [a.time,a.title].join(" ") : "",
        to: b ? [b.time,b.title].join(" ") : "" });
    }
  }
  const gameLine = (game?: Game) => !game ? "" : [
    ({ scheduled:"Agendado",live:"Direto",halftime:"Intervalo",finished:"Final",postponed:"Adiado" } as Record<string,string>)[game.phase] ?? game.phase,
    game.phase === "scheduled" && game.kickoff ? lisbon(game.kickoff) : game.score,
    game.lineups ? "Onzes" : null,
    ...(game.press ?? []).map(p => "CI " + [p.home,p.away].filter(Boolean).join(" e ")),
  ].filter(Boolean).join(" · ");
  for (const id of new Set([...after.games,...before.games].map(g => g.id))) {
    const a = before.games.find(g => g.id === id), b = after.games.find(g => g.id === id);
    if (gameLine(a) !== gameLine(b) || JSON.stringify(a?.press) !== JSON.stringify(b?.press))
      changes.push({ label: (b ?? a)!.home + " / " + (b ?? a)!.away, from: gameLine(a), to: gameLine(b) });
  }
  return changes;
}

const time = new Intl.DateTimeFormat("pt-PT",{timeZone:"Europe/Lisbon",day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
export function lisbon(value: string) { return time.format(new Date(value)); }

export function auditEdition(edition: Edition, receipts: Receipt[] = []) {
  const { page, articles } = edition;
  const warnings: string[] = [];
  const seen = new Set<string>(), photos = new Map<string,string>();
  for (const s of page.slots) {
    if (!s.slug) warnings.push(slotName(s) + " sem artigo publicado.");
    if (seen.has(s.id)) warnings.push("Chamada repetida em " + slotName(s) + " · " + s.title);
    seen.add(s.id);
    if (s.photo && photos.has(s.photo)) warnings.push("Mesma fotografia em " + photos.get(s.photo) + " e " + slotName(s) + ".");
    if (s.photo) photos.set(s.photo,slotName(s));
  }
  for (const game of page.games) {
    if (game.press?.length && !conferencePhase(game.phase))
      warnings.push("Conferência ainda na barra · " + game.home + " / " + game.away);
  }
  const latest = visibleLatest(page).map(s => publicEditorialLinkKey(s.linkUrl));
  if (new Set(latest).size !== latest.length) warnings.push("Há repetições nas cinco Últimas.");
  const checked = receipts.map(r => {
    const row = articles.find(item => item.id === r.id);
    const reason = !row || row.status !== "published" ? "Publicação por confirmar"
      : row.slug !== r.slug ? "Endereço diferente"
      : row.title.trim() !== r.title.trim() ? "Título diferente"
      : !row.complete ? "Campos incompletos"
      : r.published && Date.parse(r.published) !== Date.parse(row.published!) ? "Data diferente"
      : !row.caption ? "Conferir legenda e crédito" : null;
    const place = page.slots.find(s => s.id === r.id);
    return { ...r, reason, position: place ? slotName(place) :
      latest.includes("/noticias/" + r.slug) ? "Últimas" : "Fora das chamadas principais" };
  });
  return { warnings, checked };
}

export function receiptKey(day: string) { return "jornada:edicao:lote:" + day; }

export function saveBatchReceipt(storage: Storage, day: string, rows: Receipt[]) {
  if (!rows.length) return;
  storage.setItem(receiptKey(day), JSON.stringify({ at: Date.now(), rows }));
}

export function readBatchReceipt(storage: Storage, edition: Edition): Receipt[] {
  try {
    const saved = JSON.parse(storage.getItem(receiptKey(edition.day.id)) ?? "null");
    if (!saved || saved.at <= Date.parse(edition.last ?? "1970-01-01") || !Number.isFinite(saved.at)
      || !Array.isArray(saved.rows) || saved.rows.length > 30) return [];
    return saved.rows.filter((r: Receipt) => r && typeof r.id === "string" && typeof r.title === "string"
      && typeof r.slug === "string" && /^[a-z0-9-]+$/.test(r.slug));
  } catch { return []; }
}

// O bloco é validado por inteiro antes de alterar qualquer legenda.
export function editionCredits(text: string, keys: string[]) {
  const values = new Map<string,string>();
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const match = /^(\d\d)\s+(.+)$/.exec(raw.trim());
    if (!match || !keys.includes(match[1]) || values.has(match[1]) || match[2].length > 600 || findJornadaStructuralMarker(match[2])) return null;
    values.set(match[1],match[2]);
  }
  return values.size === keys.length && keys.length > 0 ? values : null;
}
