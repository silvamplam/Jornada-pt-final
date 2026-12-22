import type { CoverCode, Placement } from "./covers";
import { normalizeNewsroomTopicText as normalize } from "../newsroom-topic-search";

import { groups, media, scopeMembers, type Feed, type Medium } from "./catalog";
import { editorialTitle, headlineKey } from "./quality";

export { media, type Medium, type Feed };

export type Mention = {
  source: Medium;
  url: string;
  title: string;
  published: string | null;
  first: string;
  revised: string | null;
  previous: string | null;
};

export type Health = {
  checked: string;
  okAt: string | null;
  error: string | null;
  due: string;
};
export type AgendaSnapshot = {
  scope?: string;
  at: string;
  enabled: boolean;
  status: Partial<Record<Feed | CoverCode, Health>>;
  coversEnabled?: boolean;
  placements?: Placement[];
  articles: Mention[];
  truncated: boolean;
  view: View;
  minutes: number;
};

export type View = "current" | "edits" | "context" | "covers";
export const periods = [15, 60, 180, 360] as const;
export function occurrence(item: Mention, view: View): number {
  return Date.parse((view === "edits" ? item.revised : item.published) ?? "");
}

export function inWindow(item: Mention, view: View, minutes: number, now: number) {
  if (view === "covers") return false;
  const cutoff = now - minutes * 60000;
  const time = occurrence(item, view);
  return view === "context"
    ? time >= now - 48 * 3600000 && time < cutoff
    : time >= cutoff &&
        time <= now &&
        (view !== "edits" || !item.published || Date.parse(item.published) < cutoff);
}

const ignore = new Set(
  (
    "da das do dos nos nas com que sao por sem para em uma uns umas mas seu sua mais menos este esta estas estes " +
    "antes apos sobre como entre pelo pela hoje ontem esta foi sera diz nao sim aos contra tem ate todos duas " +
    "jogo jogos jogador jogadores treinador golos golo equipa liga futebol primeira segunda novo nova pode vai " +
    "vitoria vence derrota recebe frente fora casa final epoca ano anos video direto hora minutos titular onze " +
    "the and for against how win first football live with their from who has after cup new over man match " +
    "las los del que una con tras por para como mas pero ese hoy sobre ante dos sus todo esta jornada video"
  ).split(" "),
);

const clubs = [
  ["Benfica", "benfica|slb"],
  ["Porto", "porto|fcp"],
  ["Sporting", "sporting|scp"],
  ["Braga", "braga"],
  ["Estrela da Amadora", "estrela da amadora|estrela amadora|estrela"],
  ["Gil Vicente", "gil vicente"],
  ["Vitória SC", "vitoria de guimaraes|vitoria sc"],
  ["Moreirense", "moreirense"],
  ["Famalicão", "famalicao"],
  ["Santa Clara", "santa clara"],
  ["Estoril", "estoril"],
  ["Marítimo", "maritimo"],
  ["Rio Ave", "rio ave"],
  ["Casa Pia", "casa pia"],
  ["Alverca", "alverca"],
  ["Arouca", "arouca"],
  ["Nacional", "cd nacional|nacional da madeira"],
  ["Académica", "academica"],
].map(([label, pattern]) => ({ label, regex: new RegExp("\\b(?:" + pattern + ")\\b") }));

export function agendaWords(title: string) {
  return normalize(title)
    .replace(/\b(?:sporting (?:clube )?(?:de )?|sp |sc )braga\b/g, "braga")
    .replace(/\bfc porto\b/g, "porto")
    .replace(/\bsl benfica\b/g, "benfica");
}

function classify(words: string, item: Mention) {
  const sport = words.match(
    /\b(hoquei|andebol|futsal|natacao|voleibol|basquetebol|tenis|atletismo|ciclismo|formula 1|motogp|nba|rugby|raguebi|ufc|padel|maratona|surf|ralis?|boxe|judo|golf|golfe|automobilismo)\b/,
  )?.[0];
  const teams = clubs.filter((club) => club.regex.test(words)).map((club) => club.label);
  const scope = [
    sport,
    /\bfeminin[ao]s?\b/.test(words) ? "feminino" : "",
    words.match(/\b(?:benfica|porto|sporting|braga) b\b|\bsub \d+\b/)?.[0],
  ]
    .filter(Boolean)
    .join(" ");
  const international =
    Object.prototype.hasOwnProperty.call(groups.foreign, item.source) ||
    item.source === "uefa" ||
    /\b(laliga|la liga|premier league|serie a|liga italiana|liga inglesa|liga espanhola|bundesliga|arsenal|barcelona|real madrid|manchester|chelsea|liverpool|champions|juventus|milan|napoles|psg|inter de milao|al nassr|fifa)\b/.test(
      words,
    ) ||
    item.url.includes("/internacional/");
  const sector = sport
    ? "Modalidades"
    : teams.length ||
        /\b(?:i liga|primeira liga|segunda liga|liga portugal|taca de portugal|selecao nacional|fpf)\b/.test(
          words,
        )
      ? "Futebol português"
      : international
        ? "Futebol internacional"
        : "Outros";
  return { teams, scope, sector };
}

export type AgendaTopic = {
  label: string;
  sector: string;
  items: Mention[];
  outlets: number;
  last: number;
  first: number;
  edits: number;
};
type Signature = ReturnType<typeof classify> & { keys: Set<string>; words: string };
function signature(item: Mention): Signature {
  const words = agendaWords(item.title);
  const keys = new Set(words.split(" ").filter((w) => w.length > 2 && !ignore.has(w) && !/^\d+$/.test(w)));
  return { ...classify(words, item), keys, words };
}

// Compare against a stable seed, not the union of all titles. A generic
// headline mentioning two unrelated subjects must not chain whole clusters.
function similarity(a: Signature, b: Signature): number {
  if (a.words === b.words) return 1;
  if (a.scope !== b.scope) return 0;
  if (a.teams.length === 2 && b.teams.length === 2) {
    return a.teams.every((c) => b.teams.includes(c)) ? 0.94 : 0;
  }
  if (a.teams.length && b.teams.length && !a.teams.some((c) => b.teams.includes(c))) return 0;
  const overlap = [...a.keys].filter((key) => b.keys.has(key));
  const score = overlap.length / Math.sqrt(Math.max(1, a.keys.size * b.keys.size));
  if (overlap.length >= 3 && score >= 0.39) return score;
  if (overlap.length === 2 && score >= 0.52 && overlap.every((key) => key.length >= 4)) return score;
  return 0;
}

type Bucket = { seed: Signature; items: Mention[] };
export function groupAgenda(items: Mention[], since: number, view: View): AgendaTopic[] {
  const buckets: Bucket[] = [];
  const index = new Map<string, Set<Bucket>>();
  const ordered = [...items].sort(
    (a, b) => occurrence(a, view) - occurrence(b, view) || a.url.localeCompare(b.url),
  );
  for (const item of ordered) {
    const sig = signature(item);
    const candidates = new Set<Bucket>();
    const indexes = [...sig.keys, "=" + sig.words, ...sig.teams.map((t) => "+" + t)];
    for (const word of indexes) index.get(word)?.forEach((g) => candidates.add(g));
    let winner: Bucket | undefined;
    let best = 0;
    for (const b of candidates) {
      const score = similarity(sig, b.seed);
      if (score > best) {
        best = score;
        winner = b;
      }
    }
    if (!winner) {
      winner = { seed: sig, items: [] };
      buckets.push(winner);
      for (const word of indexes) {
        if (!index.has(word)) index.set(word, new Set());
        index.get(word)!.add(winner);
      }
    }
    winner.items.push(item);
  }
  return buckets.map(({ seed, items }) => {
    const original = items[0];
    const label =
      items.length > 1 && seed.teams.length === 2 && !seed.scope ? seed.teams.join(" e ") : original.title;
    return {
      label,
      sector: seed.sector,
      outlets: new Set(items.map((d) => d.source)).size,
      first: occurrence(items[0], view),
      last: occurrence(items[items.length - 1], view),
      edits: items.filter(
        (d) =>
          d.revised && (view === "context" ? Date.parse(d.revised) < since : Date.parse(d.revised) >= since),
      ).length,
      items: items.reverse(),
    };
  });
}

export type AgendaFilter = {
  source: string;
  sector: string;
  query: string;
  order: "recent" | "mentions" | "outlets" | "single";
};

export function agendaView(data: AgendaSnapshot, filter: AgendaFilter) {
  const now = Date.parse(data.at);
  const since = now - data.minutes * 60000;
  const tokens = agendaWords(filter.query).split(" ").filter(Boolean);
  const sources = new Set(scopeMembers(filter.source || data.scope || ""));
  const seen = new Set<string>();
  const headlines = new Set<string>();
  const items = data.articles.filter((item) => {
    if (!sources.has(item.source) || !editorialTitle(item.title, item.url)) return false;
    const identity = item.source + "|" + item.url;
    if (!inWindow(item, data.view, data.minutes, now) || seen.has(identity)) return false;
    const headline = item.source + "|" + headlineKey(item.title);
    if (headlines.has(headline)) return false;
    headlines.add(headline);
    seen.add(identity);
    const words = new Set(agendaWords(item.title + " " + media[item.source]).split(" "));
    return tokens.every((t) => words.has(t));
  });
  const topics = groupAgenda(items, since, data.view)
    .filter(
      (t) => (!filter.sector || t.sector === filter.sector) && (filter.order !== "single" || t.outlets === 1),
    )
    .sort(
      (a, b) =>
        (filter.order === "mentions"
          ? b.items.length - a.items.length
          : filter.order === "outlets"
            ? b.outlets - a.outlets
            : 0) ||
        b.last - a.last ||
        b.items.length - a.items.length,
    );
  const visible = topics.flatMap((t) => t.items);
  return {
    topics,
    total: visible.length,
    outlets: new Set(visible.map((d) => d.source)).size,
    edits: topics.reduce((sum, t) => sum + t.edits, 0),
    since,
  };
}

// In a multilingual list "De La" alone can match dozens of unrelated headlines.
// Keep particles in complete names and keep ordinary words searchable.
const genericNameParts = new Set(
  (
    "de la le el les des di du van von al il lo gli un una une en et sur au ou aos " +
    "depois ainda apesar agora assim entre quase quando onde desde durante mesmo sempre diz " +
    "presidente diretor tecnico clube pais pai mae capitao avancado defesa " +
    "direto imagens fotos ultima ultimas resumo antevisao mercado mundial taca copa sub volta"
  ).split(" "),
);

// A shared name is a useful filter even when the titles describe different events.
// Count titles once, collapse shorter names only if they match exactly the same set.
export function frequentNames(topics: AgendaTopic[]) {
  const cases = topics
    .flatMap((t) => t.items)
    .map((d) => ({
      source: d.source,
      words: new Set(agendaWords(d.title).split(" ")),
      title: d.title,
    }));
  const candidates = new Map<string, string>();
  for (const d of cases) {
    for (const club of clubs) {
      if (club.regex.test(agendaWords(d.title))) {
        const name = club.label === "Estrela da Amadora" ? "Estrela" : club.label;
        candidates.set(agendaWords(name), name);
      }
    }
    const names = d.title.match(/\p{Lu}[\p{L}-]+(?:\s+\p{Lu}[\p{L}-]+){0,3}/gu) ?? [];
    for (const seq of names) {
      const parts = seq.split(/\s+/);
      for (let i = 0; i < parts.length; i++) {
        for (const length of [1, 2, 3]) {
          const label = parts.slice(i, i + length).join(" ");
          const key = agendaWords(label);
          const tokens = key.split(" ");
          if (
            key.length < 4 ||
            label.endsWith("-") ||
            tokens.some((s) => ignore.has(s) || s.length < 2) ||
            tokens.every((s) => genericNameParts.has(s))
          )
            continue;
          if (!candidates.has(key)) candidates.set(key, label);
        }
      }
    }
  }
  const lookup = new Map<string, number[]>();
  cases.forEach((entry, id) => {
    for (const word of entry.words) {
      const ids = lookup.get(word) ?? [];
      ids.push(id);
      lookup.set(word, ids);
    }
  });
  const result = new Map<string, { name: string; count: number; outlets: number }>();
  for (const [k, name] of candidates) {
    const [first, ...rest] = k.split(" ");
    const ids = (lookup.get(first) ?? []).filter((i) => rest.every((w) => cases[i].words.has(w)));
    if (ids.length < 2) continue;
    const identity = ids.join(",");
    if (name.length <= (result.get(identity)?.name.length ?? 0)) continue;
    result.set(identity, { name, count: ids.length, outlets: new Set(ids.map((i) => cases[i].source)).size });
  }
  return [...result.values()]
    .sort((a, b) => b.count - a.count || b.outlets - a.outlets || a.name.localeCompare(b.name, "pt"))
    .slice(0, 6);
}
