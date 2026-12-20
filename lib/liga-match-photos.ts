import { load } from "cheerio";
import { key, type Fixture } from "./liga-match-automation";
import { normalizeAgendaTvText as norm } from "./matchday-agenda-tv-sync";

export type Archive = { id: string; label: string; image: string; caption: string; version: string };

export function archiveFor(match: Fixture) {
  const found = match.archive?.filter(row => {
    if (!row.image || !row.version || !/\barquivo\b/i.test(row.caption)) return false;
    const parts = row.label.split("|").map(p => p.trim());
    const live = parts.findIndex(p => /^(?:onzes(?: oficiais)?|(?:em )?direto|ao vivo)$/i.test(p));
    if (parts.length !== 2 || live < 0) return false;
    const teams = parts[1 - live].split(/\s+\d{1,2}\s*[-–—]\s*\d{1,2}\s+|\s*[-–—]\s*|\s+x\s+/i);
    return teams.length === 2 && key(teams[0], teams[1]) === key(match.home, match.away);
  });
  return found?.length === 1 ? found[0] : null;
}

function localDay(match: Fixture) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Lisbon" })
    .format(new Date(match.kickoff_at)).split("-");
}

// A photograph must belong to this particular live-blog card. Never source
// other stories on the same page or use the social graphic for the fixture.
export type PhotoSource = { page: string; url: string; alt: string };
export function livePhotoSources(html: string, matches: Fixture[]) {
  const $ = load(html);
  const items = new Map<string, Map<string, PhotoSource>>();
  $('a[href*="/futebol/jogo/"][href$="/liveblog"] img[src]').each((_, image) => {
    const link = URL.parse($(image).closest("a").attr("href") || "", "https://www.abola.pt");
    if (link?.origin !== "https://www.abola.pt") return;
    const fixture = /^\/futebol\/jogo\/([a-z0-9-]+)-\d+\/liveblog$/.exec(link.pathname);
    if (!fixture) return;
    const parts = fixture[1].split("-");
    const pairs = parts.slice(1).map((_, i) => key(parts.slice(0, i+1).join(" "), parts.slice(i+1).join(" ")));
    const candidates = matches.filter(m => pairs.includes(key(m.home,m.away)));
    const url = URL.parse($(image).attr("src") || "");
    if (candidates.length !== 1 || !url || url.origin !== "https://sportal365images.com" || url.username || url.password) return;
    const path = /^\/process\/smp-images-production\/abola\.pt\/(\d{8})\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.jpe?g$/.exec(url.pathname);
    const match = candidates[0];
    if (!path || path[1] !== localDay(match).reverse().join("")) return;
    const urls = items.get(match.id) ?? new Map<string, PhotoSource>();
    const original = url.origin + url.pathname;
    urls.set(original, { page: link.href, url: original, alt: $(image).attr("alt")?.trim() ?? "" });
    items.set(match.id, urls);
  });
  return items;
}

// Read only IPTC IIM fields from the Photoshop resource supplied by sharp.
// No text in a web page or in a filename constitutes evidence of the event.
export function agencyFields(bytes: Buffer) {
  const block = bytes.indexOf(Buffer.from([0x38,0x42,0x49,0x4d,0x04,0x04]));
  if (block < 0 || block + 12 > bytes.length) return null;
  const nameLength = 1 + bytes[block+6];
  const sizeAt = block + 6 + nameLength + nameLength % 2;
  if (sizeAt + 4 > bytes.length) return null;
  let offset = sizeAt + 4;
  const end = offset + bytes.readUInt32BE(sizeAt);
  if (end > bytes.length) return null;
  const tags = new Map<number, string>();
  while (offset < end) {
    if (offset+5 > end || bytes[offset] !== 0x1c) return null;
    const length = bytes.readUInt16BE(offset+3);
    const code = bytes[offset+2];
    if (length > 32767 || offset+5+length > end) return null;
    if (bytes[offset+1] === 2 && [55,80,110,120].includes(code)) {
      if (tags.has(code)) return null;
      const field = bytes.subarray(offset+5,offset+5+length);
      let value = field.toString("utf8");
      if (value.includes("\ufffd")) value = field.toString("latin1");
      tags.set(code,value.trim());
    }
    offset += 5 + length;
  }
  return tags;
}

const monthNames = ["janeiro","fevereiro","marco","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
const names: Record<string, string[]> = {
  "vitoria sc": ["vitoria sc","vitoria de guimaraes","vitoria guimaraes","v guimaraes"],
  "estrela amadora": ["estrela amadora","estrela da amadora","est amadora"],
  academico: ["academico de viseu","academico viseu"],
  porto: ["fc porto","futebol clube do porto"],
};

export function verifiedCaption(match: Fixture, fields: Map<number, string> | null) {
  if (!fields || norm(fields.get(110) ?? "") !== "lusa") return null;
  const author = fields.get(80) ?? "";
  if (!/^[\p{L}][\p{L} .'-]{2,79}$/u.test(author)) return null;
  const text = " " + norm(fields.get(120) ?? "") + " ";
  const [year, month, day] = localDay(match);
  if (fields.get(55) !== year+month+day
      || !text.includes(" " + Number(day) + " de " + monthNames[Number(month)-1] + " de " + year + " ")
      || !/\b(primeira liga|i liga|1 a liga|liga portugal|liga betclic)\b/.test(text)
      || !/\b(jogo|partida|encontro)\b/.test(text)
      || !/\b(disputa|remata|defende|celebra|festeja|marca|lance|bola|acao)\b/.test(text)
      || /\b(arquivo|treino|amigavel|taca|liga 2|ii liga|segunda liga|feminino|sub 23|aquecimento|montagem)\b/.test(text)) return null;
  const clubs = key(match.home,match.away).split("|");
  if (!clubs.every(club => (names[club] ?? [club]).some(n => text.includes(" " + n + " ")))) return null;
  const credit = author.toLocaleLowerCase("pt-PT").replace(/(^|[ -])\p{L}/gu, part => part.toLocaleUpperCase("pt-PT"));
  return match.home + " e " + match.away + " na " + match.round_no + ".ª jornada da Liga Portugal. Foto de " + credit + "/Lusa, via A BOLA.";
}

type Item = { "@type": string; "@id": string; startDate?: string; name?: string; description?: string;
  mainEntityOfPage?: { "@id": string }; about?: { "@id": string }; image?: { "@id": string }[]; dateModified?: string };

// A club image has no agency byline. Require the exact event, the original
// named as its lead image, a new media record after kick-off, and the same
// participating club credited on both the cover and the live page.
export function livePhotoProof(match: Fixture, source: PhotoSource, html: string, now: Date) {
  const $ = load(html);
  if ($('link[rel="canonical"]').attr("href") !== source.page
    || $('meta[property="og:image"]').attr("content")?.split("?")[0] !== source.url) return null;
  const graph: Item[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const json = JSON.parse($(el).text());
      if (Array.isArray(json?.["@graph"])) graph.push(...json["@graph"]);
      else if (json?.["@type"]) graph.push(json);
    } catch { /* Missing evidence does not authorise an image. */ }
  });
  const start = Date.parse(match.kickoff_at);
  const event = graph.filter(x => x["@type"] === "SportsEvent" && x.mainEntityOfPage?.["@id"] === source.page
    && x.name === "Liga Portugal Betclic Jornada " + match.round_no && Date.parse(x.startDate ?? "") === start);
  const clubs = event[0]?.description?.split(/\s+vs\.?\s+/i);
  if (event.length !== 1 || !event[0]["@id"] || clubs?.length !== 2
    || key(clubs[0],clubs[1]) !== key(match.home,match.away)) return null;
  const blogs = graph.filter(x => x["@type"] === "LiveBlogPosting" && x.mainEntityOfPage?.["@id"] === source.page
    && x.about?.["@id"] === event[0]["@id"] && x.image?.[0]?.["@id"]?.split("?")[0] === source.url);
  const stamp = Date.parse(blogs[0]?.dateModified ?? "");
  if (blogs.length !== 1 || !Number.isFinite(stamp) || stamp < start || stamp > now.getTime()+60000) return null;
  const alt = $('meta[property="og:image:alt"]').attr("content")?.trim() ?? "";
  if (/\b(arquivo|treino|amigavel|ilustracao|montagem|antevisao)\b/.test(norm(alt + " " + source.alt))) return null;
  const club = /^Foto:\s*([\p{L} .'-]+)$/iu.exec(alt)?.[1];
  if (!club || source.alt !== alt || !clubs.some(name => norm(name) === norm(club))) return { club: null };
  const entry = html.replaceAll("&quot;", '"').replaceAll("\\/", "/");
  const metadata = /"mainMedia":\[\[\[\{"provider":"smp",.{0,150}?"data":\[\{"id":"(\d{14})\d+","description":"([^"]+)"(.{0,2400}?)"entity_type":"image","sensitive_content":false/.exec(entry);
  if (!metadata || metadata[2] !== alt || !metadata[3].includes('"original":"' + source.url + '"')) return { club: null };
  const media = metadata[1];
  const time = Date.parse(media.slice(0,4)+"-"+media.slice(4,6)+"-"+media.slice(6,8)+"T"
    +media.slice(8,10)+":"+media.slice(10,12)+":"+media.slice(12,14)+"Z");
  return { club: time >= start && time <= stamp+60000 ? club : null };
}

export function photoCaption(match: Fixture, proof: { club: string | null }, iptc?: Buffer) {
  if (iptc?.length) return verifiedCaption(match, agencyFields(iptc));
  if (!proof.club) return null;
  return match.home + " e " + match.away + " na " + match.round_no + ".ª jornada da Liga Portugal. Foto de " + proof.club + ", via A BOLA.";
}
