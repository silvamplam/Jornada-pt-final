import {originalTime} from "./liga-photo-time";
import { load, type CheerioAPI } from "cheerio";
import { key, type Fixture } from "./liga-match-automation";
import { livePair } from "./liga-match-copy";
import { normalizeAgendaTvText as norm } from "./matchday-agenda-tv-sync";

export type PhotoStage = "arrival" | "warmup" | "play";
export type Archive = { id: string; label: string; image: string; caption: string; version: string;
  closeTitle?: string;
  after?: string; capturedAt?: string; stage?: PhotoStage; page?: string; seen?: string[] };

export function archiveFor(match: Fixture) {
  if (match.coverage?.linked) return null;
  const found = match.archive?.filter(row => {
    if (!row.image || !row.version || (match.coverage?.article && match.coverage.article !== row.id)) return false;
    if (row.stage==="play") {
      if (!row.page || !Number.isFinite(Date.parse(row.after ?? ""))
        || !["live","halftime"].includes(match.status)) return false;
    } else if (row.stage ? !["arrival","warmup"].includes(row.stage) || !row.page : !/\barquivo\b/i.test(row.caption)) return false;
    const pair = livePair(row.label);
    if (!pair || key(pair.home,pair.away) !== key(match.home,match.away)) return false;
    if (match.status === "scheduled") {
      return pair.lineups && match.coverage?.ready && match.coverage.article === row.id && row.stage !== "warmup";
    }
    return true;
  });
  return found?.length === 1 ? found[0] : null;
}

function localDay(match: Fixture) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Lisbon" })
    .format(new Date(match.kickoff_at)).split("-");
}

const publisher = "https://www.abola.pt";
export type PhotoSource = { page: string; url: string; alt: string };
export function mediaId(url: string) {
  return url.substring(url.lastIndexOf("/")+1).split(".")[0];
}

export function original(raw: string, match: Fixture) {
  const url = URL.parse(raw);
  if (!url || url.origin !== "https://sportal365images.com" || url.username || url.password) return null;
  const path = /^\/process\/smp-images-production\/abola\.pt\/(\d{8})\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.(?:jpe?g|webp)$/.exec(url.pathname);
  return path && path[1] === localDay(match).reverse().join("") ? url.origin + url.pathname : null;
}

function pagePairs(raw: string) {
  const link = URL.parse(raw,publisher);
  if (!link || link.origin !== publisher || link.username || link.password || link.search || link.hash) return null;
  const fixture = /^\/futebol\/jogo\/([a-z0-9-]+)-\d+\/liveblog$/.exec(link.pathname);
  if (!fixture) return null;
  const parts = fixture[1].split("-");
  const pairs = parts.slice(1).map((_, i) => key(parts.slice(0,i+1).join(" "),parts.slice(i+1).join(" ")));
  return { page:link.href, pairs };
}

// Discover the live page even while its card is still a graphic or a portrait.
// A stored page is revalidated against the event on every visit.
export type PhotoPage = { page: string; covers: Map<string, PhotoSource> };
export function photoPages(html: string, matches: Fixture[]) {
  const $ = load(html);
  const items = new Map<string, PhotoPage | null>();
  for (const match of matches) {
    const saved = archiveFor(match)?.page;
    const page = saved && pagePairs(saved);
    if (page && page.pairs.includes(key(match.home,match.away))) items.set(match.id,{page:page.page,covers:new Map()});
  }
  $('a[href*="/futebol/jogo/"][href$="/liveblog"]').each((_, el) => {
    const route = pagePairs($(el).attr("href") || "");
    if (!route) return;
    const matchesHere = matches.filter(m => route.pairs.includes(key(m.home,m.away)));
    if (matchesHere.length !== 1) return;
    const match = matchesHere[0];
    const current = items.get(match.id);
    if (current === null) return;
    if (current && current.page !== route.page) { items.set(match.id,null); return; }
    const page = current ?? {page:route.page,covers:new Map<string,PhotoSource>()};
    $(el).find("img[src]").each((_,image) => {
      const url = original($(image).attr("src") || "",match);
      if (url) page.covers.set(url,{page:page.page,url,alt:$(image).attr("alt")?.trim() ?? ""});
    });
    items.set(match.id,page);
  });
  return items;
}

export function livePhotoSources(html: string, matches: Fixture[]) {
  const items = new Map<string, Map<string, PhotoSource>>();
  for (const [id,card] of photoPages(html,matches)) if (card?.covers.size) items.set(id,card.covers);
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
    if (bytes[offset+1] === 2 && [55,60,80,110,116,120].includes(code)) {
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

type Evidence = { club: string | null; stage?: PhotoStage; registered?: number; warming?: boolean };
export type VerifiedPhoto = { stage: PhotoStage; caption: string; capturedAt?: string };
const excluded = /\b(arquivo|treino|amigavel|taca|liga 2|ii liga|segunda liga|feminino|sub 23|montagem|ilustracao|antevisao|fotomontagem|grafismo|adeptos|claque)\b/;

function scene(text: string): PhotoStage | null {
  const arrival = /\b(chegada|chegam|chega|chegaram|chegou|desembarque|desembarcam|descem? do autocarro)\b/.test(text)
    && /\b(estadio|recinto|autocarro|comitiva|equipa|jogadores|plantel|delegacao)\b/.test(text);
  const warmup = /\b(aquecimento|aquecem|aquece|aquecer|exercicios de ativacao)\b/.test(text);
  if (arrival && warmup) return null;
  if (warmup) return "warmup";
  if (arrival) return "arrival";
  if (/\b(antes|pre jogo|chegada|entrada em campo|onzes|veste|balneario)\b/.test(text)) return null;
  return /\b(disputam?|rematam?|defendem?|celebram?|festejam?|marcam?|lance|com a bola|acao|golo|duelo)\b/.test(text) ? "play" : null;
}

export function canAdvance(match: Fixture, stage: PhotoStage, previous?: PhotoStage) {
  if (previous === "play") return stage==="play" && (match.status==="live" || match.status==="halftime");
  if (match.status !== "scheduled") return stage === "play";
  return !!match.coverage?.ready && !!match.coverage.article &&
    (stage === "warmup" ? previous !== "warmup" : stage === "arrival" && !previous);
}

function describe(m: Fixture, stage: PhotoStage, credit: string): VerifiedPhoto {
  const pair = m.home + " e " + m.away;
  const lead = stage === "arrival" ? "Chegada ao estádio para o jogo entre " + pair
    : stage === "warmup" ? "Aquecimento antes do jogo entre " + pair : pair;
  return {stage,caption:lead + " na " + m.round_no + ".ª jornada da Liga Portugal. Foto de " + credit + ", via A BOLA."};
}

function agencyPhoto(match: Fixture, fields: Map<number, string> | null) {
  if (!fields || norm(fields.get(110) ?? "") !== "lusa") return null;
  const author = fields.get(80) ?? "";
  if (!/^[\p{L}][\p{L} .'-]{2,79}$/u.test(author)) return null;
  const text = " " + norm(fields.get(120) ?? "") + " ";
  const [year,month,day] = localDay(match);
  const stage = scene(text);
  if (!stage || !canAdvance(match,stage) || fields.get(55) !== year+month+day
      || !text.includes(" " + Number(day) + " de " + monthNames[Number(month)-1] + " de " + year + " ")
      || !/\b(primeira liga|i liga|1 a liga|liga portugal|liga betclic)\b/.test(text)
      || !/\b(jogo|partida|encontro)\b/.test(text) || excluded.test(text)) return null;
  const clubs = key(match.home,match.away).split("|");
  if (!clubs.every(club => (names[club] ?? [club]).some(n => text.includes(" " + n + " ")))) return null;
  const credit = author.toLocaleLowerCase("pt-PT").replace(/(^|[ -])\p{L}/gu, part => part.toLocaleUpperCase("pt-PT"));
  return describe(match,stage,credit+"/Lusa");
}

export function verifiedCaption(match: Fixture, fields: Map<number,string> | null) {
  return agencyPhoto(match,fields)?.caption ?? null;
}

type Item = { "@type": string; "@id": string; startDate?: string; name?: string; description?: string;
  mainEntityOfPage?: { "@id": string }; about?: { "@id": string }; image?: { "@id": string }[]; dateModified?: string };

export function eventPage(match: Fixture, page: string, $: CheerioAPI, now: Date) {
  if ($('link[rel="canonical"]').attr("href") !== page) return null;
  const graph: Item[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const json = JSON.parse($(el).text());
      if (Array.isArray(json?.["@graph"])) graph.push(...json["@graph"]);
      else if (json?.["@type"]) graph.push(json);
    } catch { /* Missing evidence does not authorise an image. */ }
  });
  const start = Date.parse(match.kickoff_at);
  const event = graph.filter(x => x?.["@type"] === "SportsEvent" && x.mainEntityOfPage?.["@id"] === page
    && x.name === "Liga Portugal Betclic Jornada " + match.round_no && Date.parse(x.startDate ?? "") === start);
  const clubs = event[0]?.description?.split(/\s+vs\.?\s+/i);
  if (event.length !== 1 || !event[0]["@id"] || clubs?.length !== 2
    || key(clubs[0],clubs[1]) !== key(match.home,match.away)) return null;
  const blogs = graph.filter(x => x?.["@type"] === "LiveBlogPosting" && x.mainEntityOfPage?.["@id"] === page
    && x.about?.["@id"] === event[0]["@id"]);
  if (blogs.length !== 1) return null;
  const blog = blogs[0], stamp = Date.parse(blog.dateModified ?? "");
  if (!Number.isFinite(stamp) || stamp > now.getTime()+60000) return null;
  return { clubs, start, stamp, blog, page };
}

type EventPage = NonNullable<ReturnType<typeof eventPage>>;
// Match the lead of this exact event, not an article embedded alongside it.
// The registration time alone cannot establish when a picture was taken.
function registration($:CheerioAPI,event:EventPage,url:string) {
  const found:{registered:number;warming:boolean}[]=[];
  $('[wire\\:snapshot]').each((_,el)=>{
    try {
      const snap=JSON.parse($(el).attr("wire:snapshot")??"");
      const blog=snap?.data?.blog?.[0], media=blog?.mainMedia?.[0]?.[0]?.[0], asset=media?.data?.[0];
      if (snap?.memo?.name!=="liveblog" || blog?.type!=="SPORT_EVENT" || !blog.id
        || !event.blog["@id"]?.endsWith("/"+blog.id) || media?.provider!=="smp"
        || asset?.entity_type!=="image" || asset.sensitive_content!==false
        || asset.urls?.[0]?.uploaded?.[0]?.original!==url
        || excluded.test(norm([asset.description,asset.caption,asset.alt].join(" ")))) return;
      const registered=Date.parse(asset.created_at);
      if (!Number.isFinite(registered) || registered>event.stamp+60000) return;
      const warming=registered<event.start && $(el).find('[wire\\:key^="post-"]').toArray()
        .some(post=>scene(norm($(post).text()))==="warmup");
      found.push({registered,warming});
    } catch { /* No additional evidence. */ }
  });
  return found.length===1 ? found[0] : undefined;
}

export function captured(fields:Map<number,string>) {
  const d=/^(\d{4})(\d\d)(\d\d)$/.exec(fields.get(55)??"");
  const t=/^([01]\d|2[0-3])([0-5]\d)([0-5]\d)([+-]\d\d)([0-5]\d)$/.exec(fields.get(60)??"");
  return d && t ? Date.parse(d[1]+"-"+d[2]+"-"+d[3]+"T"+t[1]+":"+t[2]+":"+t[3]+t[4]+":"+t[5]) : NaN;
}

function kaptaPhoto(match:Fixture,proof:Evidence,fields:Map<number,string>) {
  const name=fields.get(80)??"", rights=fields.get(116)??"";
  const at=captured(fields), start=Date.parse(match.kickoff_at);
  if (!proof.registered || !Number.isFinite(at) || at>proof.registered || proof.registered-at>30*60000
    || !/^[\p{L}][\p{L} .'-]{2,79}$/u.test(name) || !/\/\s*kapta\+$/i.test(rights)
    || norm(rights.split("/")[0])!==norm(name) || (fields.has(110) && norm(fields.get(110)!)!=="kapta")
    || fields.get(120) || fields.get(55)!==localDay(match).join("")) return null;
  const pre=match.status==="scheduled";
  if (pre ? (!proof.warming || at<start-45*60000 || at>=start-5*60000) : at<start) return null;
  const stage=pre?"warmup":"play";
  return canAdvance(match,stage) ? describe(match,stage,name+"/Kapta+") : null;
}

function clubCredit(alt: string, clubs: string[]) {
  const name = /(?:^|\s[-–—|]\s*)Foto:\s*([\p{L} .'-]+)$/iu.exec(alt)?.[1]?.trim();
  return name && clubs.some(c => key(c,c) === key(name,name)) ? name : null;
}

function leadProof(match: Fixture, source: PhotoSource, event: EventPage, $: CheerioAPI, html: string) {
  const {start,stamp,blog,clubs} = event;
  if (original(source.url,match) !== source.url || blog.image?.[0]?.["@id"]?.split("?")[0] !== source.url
    || $('meta[property="og:image"]').attr("content")?.split("?")[0] !== source.url
    || stamp < start-(match.status==="scheduled"?4*3600000:0)) return null;
  const alt = $('meta[property="og:image:alt"]').attr("content")?.trim() ?? "";
  const text = norm(alt + " " + source.alt);
  if (excluded.test(text)) return null;
  const stage = scene(text) ?? undefined;
  if (stage && !canAdvance(match,stage)) return null;
  const club = clubCredit(alt,clubs);
  if (!club || source.alt !== alt) return { club: null, stage, ...registration($,event,source.url) };
  const entry = html.replaceAll("&quot;", '"').replaceAll("\\/", "/");
  const metadata = /"mainMedia":\[\[\[\{"provider":"smp",.{0,400}?"data":\[\{"id":"(\d{14})\d+","description":"([^"]+)"(.{0,2600}?)"entity_type":"image","sensitive_content":false/.exec(entry);
  if (!metadata || !metadata[3].includes('"original":"' + source.url + '"')) return { club: null,stage };
  try { if (JSON.parse('"'+metadata[2]+'"') !== alt) return {club:null,stage}; }
  catch { return null; }
  const media = metadata[1];
  const time = Date.parse(media.slice(0,4)+"-"+media.slice(4,6)+"-"+media.slice(6,8)+"T"
    +media.slice(8,10)+":"+media.slice(10,12)+":"+media.slice(12,14)+"Z");
  const pre = match.status==="scheduled";
  const validTime = time <= stamp+60000 && (pre ? time >= start-4*3600000 && time < start : time >= start);
  // A bare club byline on the event's lead has no evidence of an arrival
  // or warm-up. Retain the existing post-kickoff registration check for play.
  const verified = stage ?? (!pre && /^Foto:/i.test(alt) ? "play" : undefined);
  return {club: validTime && verified ? club : null,stage:verified,registered:time};
}

export function livePhotoProof(match: Fixture, source: PhotoSource, html: string, now: Date) {
  const $ = load(html);
  const event = eventPage(match,source.page,$,now);
  return event && leadProof(match,source,event,$,html);
}

export type PhotoCandidate = { source: PhotoSource; proof: Evidence; record?: {caption:string;sha256?:string};
  reviewed?: {caption:string;sha256:string} };
// Delivery and publication can lag the shutter by minutes. Compare the
// images themselves when both carry verified times. Legacy images without
// a capture time keep the stricter publication cutoff.
function previousCapture(match:Fixture,article:Archive) {
  const shot=Date.parse(article.capturedAt??""), published=Date.parse(article.after??"");
  return shot>=Date.parse(match.kickoff_at) && shot<=published ? shot : published;
}

export function photoCandidates(match: Fixture, card: PhotoPage, html: string, now: Date) {
  const $ = load(html);
  const event = eventPage(match,card.page,$,now);
  const article = archiveFor(match);
  if (!event || !article) return [];
  const found = new Map<string,PhotoCandidate>();
  const add = (source: PhotoSource, proof: Evidence | null) => {
    // An individually reviewed original can replace an archive picture
    // after automated metadata checks were inconclusive. Require this
    // match's live page, exact asset and digest. Never replace a live image.
    const approval=match.coverage?.approvedPhoto;
    if (approval && !article.after && !article.stage && proof?.stage==="play" &&
        (match.status==="live" || match.status==="halftime") && match.coverage?.article===article.id &&
        approval.url===source.url && approval.page===source.page && proof.registered &&
        proof.registered>=Date.parse(match.kickoff_at) && proof.registered<=now.getTime() &&
        /^[0-9a-f]{64}$/.test(approval.sha256) && /^[^<>\r\n]{20,350}$/.test(approval.caption)) {
      found.set(source.url,{source,proof,reviewed:{caption:approval.caption,sha256:approval.sha256}});
      return;
    }
    if (!proof || article.seen?.includes(mediaId(source.url))
      || (article.after && proof.registered && proof.registered<=previousCapture(match,article))
      || (proof.stage && !canAdvance(match,proof.stage,article.stage))) return;
    const current = found.get(source.url);
    if (!current || (proof.stage && !current.proof.stage)) found.set(source.url,{source,proof});
  };
  const lead = original($('meta[property="og:image"]').attr("content") ?? "",match);
  if (lead) {
    // When the card is a graphic, only original agency metadata can prove a
    // different lead. Never infer a club credit from a headline.
    const source = card.covers.get(lead) ?? {page:card.page,url:lead,alt:""};
    add(source,leadProof(match,source,event,$,html));
  }

  // An individual photograph inside the verified feed can precede its
  // promotion to the front page. No related links, adverts or galleries.
  $('[wire\\:snapshot]').each((_,root) => {
    try {
      const data = JSON.parse($(root).attr("wire:snapshot") ?? "");
      const id = data?.data?.blog?.[0]?.id;
      if (data?.memo?.name !== "liveblog" || !id || !event.blog["@id"]?.endsWith("/"+id)) return;
    } catch { return; }
    $(root).find('[wire\\:key^="post-"]').each((_,entry) => {
      const picture = $(entry).find("picture > img[src]");
      if (picture.length !== 1 || picture.closest("a,aside,nav,footer").length) return;
      const url = original(picture.attr("src") ?? "",match);
      if (!url) return;
      const caption = picture.parent().siblings("span").text().trim() || picture.attr("alt")?.trim() || "";
      const text = norm(caption+" "+(picture.attr("alt") ?? ""));
      if (excluded.test(text)) return;
      const stage = scene(text) ?? undefined;
      // Post text alone never establishes a scene. A caption explicitly
      // credited to a participant, or the original's IPTC, is required.
      const club = stage ? clubCredit(caption,event.clubs) : null;
      add({page:card.page,url,alt:caption},{club,stage});
    });
  });
  const priority = (c:PhotoCandidate) => c.reviewed ? 5 : c.proof.stage==="warmup" ? 4 : c.proof.registered && article.after ? 3 : c.proof.stage ? 2 : 1;
  return [...found.values()].sort((a,b)=>priority(b)-priority(a));
}

export function verifiedPhoto(match: Fixture, proof: Evidence, iptc?: Buffer, exif?:Buffer) {
  const article=archiveFor(match), after=article?.after;
  if (iptc?.length) {
    const fields=agencyFields(iptc);
    if (!fields) return null;
    const lusa=agencyPhoto(match,fields);
    let at=captured(fields);
    // Some Lusa files carry a 12-hour IPTC time without the PM marker.
    // Only reconcile that exact discrepancy when BOTH camera fields agree
    // and the verified live blog registered this original after the shot.
    const start=Date.parse(match.kickoff_at);
    if (lusa?.stage==="play" && at<start && proof.registered && /[+]0000$/.test(fields.get(60)??"")) {
      const corrected=at+12*3600000;
      const expected=new Date(corrected).toISOString().slice(0,19).replaceAll("-",":").replace("T"," ");
      if (corrected>=start && corrected<=proof.registered && proof.registered-corrected<=75*60000
          && originalTime(exif)===expected) at=corrected;
    }
    if (after && !(at>previousCapture(match,article))) return null;
    const agency = lusa ?? kaptaPhoto(match,proof,fields);
    if (!agency || (proof.stage && agency.stage!==proof.stage)) return null;
    return agency.stage==="play" && at>=Date.parse(match.kickoff_at) && at<=(proof.registered??Date.now())
      ? {...agency,capturedAt:new Date(at).toISOString()} : agency;
  }
  if (!proof.club || !proof.stage || !canAdvance(match,proof.stage)
    || (after && !(proof.registered && proof.registered>Date.parse(after)))) return null;
  return describe(match,proof.stage,proof.club);
}

export function photoCaption(match: Fixture, proof: Evidence, iptc?: Buffer) {
  return verifiedPhoto(match,proof,iptc)?.caption ?? null;
}

// Require the live card, fixture, round, score, timestamp and a description of
// play. References to goals additionally require the confirmed scoring log.
const recordImage=/^https:\/\/cdn\.record\.pt\/images\/(\d{4}-\d\d)\/img_\d+x\d+uu((\d{4}-\d\d-\d\d)-(\d\d)-(\d\d)-(\d\d)-\d{4,12})\.jpg$/;
function recordPair(page:string,m:Fixture) {
  const pair=/^https:\/\/www\.record\.pt\/jogos-em-direto\/\d+\/([a-z0-9-]+)-vs-([a-z0-9-]+)$/.exec(page);
  return pair && key(pair[1].replaceAll("-"," "),pair[2].replaceAll("-"," "))===key(m.home,m.away);
}

function recordSource(m:Fixture,a:Archive,page:string,raw:string,now:Date) {
  const parts=recordImage.exec(raw);
  if (!parts || (m.status!=="live" && m.status!=="halftime") || !recordPair(page,m)
    || parts[3]!==localDay(m).join("-") || parts[1]!==parts[3].slice(0,7)) return null;
  const url="https://cdn.record.pt/images/"+parts[1]+"/img_1280x720uu"+parts[2]+".jpg";
  const local=(t:Date)=>new Intl.DateTimeFormat("pt-PT",{timeZone:"Europe/Lisbon",hour:"2-digit",
    minute:"2-digit",second:"2-digit",hourCycle:"h23"}).format(t);
  const stamp=parts.slice(4,7).join(":"), start=new Date(m.kickoff_at);
  if (stamp<local(start) || stamp>local(now) || a.seen?.includes(mediaId(url))
    || (a.after && stamp<=local(new Date(a.after)))) return null;
  return {url,page,alt:""};
}

export function recordPhoto(m:Fixture,a:Archive,html:string,now:Date):PhotoCandidate|null {
  const approved=m.coverage?.approvedPhoto;
  if (approved && !a.after && /^[a-f0-9]{64}$/.test(approved.sha256)) {
    const source=recordSource(m,a,approved.page,approved.url,now);
    if (source && source.url===approved.url)
      return {source,proof:{club:null,stage:"play"},record:{caption:approved.caption,sha256:approved.sha256}};
  }
  if (!html || m.home_score==null || m.away_score==null) return null;
  const goals=m.home_score+m.away_score===m.photoGoals?.length ? m.photoGoals : [];
  const recent=a.after?goals.slice(-1):goals;
  const $=load(html), hits=new Map<string,PhotoCandidate>();
  $('article.liveMatch figure.image a[href^="/jogos-em-direto/"] img').each((_,el)=>{
    const image=$(el), card=image.closest("article"), link=image.closest("a").attr("href");
    if (!link || card.find("h2 a").attr("href")!==link || !new RegExp("\\b"+m.round_no+
      " (?:a )?jornada da liga betclic\\b").test(norm(card.contents().toArray().map(n=>$(n).text()).join(" ")))) return;
    const score=card.find("span.matchStatusR").first().parent().parent().text().replace(/\s+/g," ");
    if (!new RegExp("\\b"+m.home_score+"\\s*-\\s*"+m.away_score+"\\b").test(score)) return;
    const page="https://www.record.pt"+link;
    const source=recordSource(m,a,page,image.attr("data-src")||image.attr("src")||"",now);
    if (!source) return;
    const alt=" "+norm(image.attr("alt")||"")+" ";
    if (excluded.test(alt) || /\b(video|arquivo|grafico|onze|fotomontagem|treinador|antes|outro jogo)\b/.test(alt)) return;
    const has=(name:string)=> {
      const full=norm(name), last=full.split(" ").at(-1)!;
      return alt.includes(" "+full+" ") || (last.length>=4 && alt.includes(" "+last+" "));
    };
    const scorer=scene(alt)==="play" && recent.some(g=>has(g.player));
    const error=!a.after && m.coverage?.bodyFault && has(m.coverage.bodyFault.name) && /\b(erro|falha)\b/.test(alt);
    // A team celebration can identify the fixture more reliably than a
    // surname. Require both clubs, in order, and a goal by the pictured team.
    const celebration=/^(?:os )?jogadores d[oa] (.+?) (?:comemoram|festejam|celebram) (?:(?:um|o) )?golo (?:contra|frente a|frente ao) (?:o |a )?(.+)$/.exec(alt.trim());
    const teamGoal=celebration && recent.some(g=>{
      const expected=g.side==="home"?key(m.home,m.away):key(m.away,m.home);
      return key(celebration[1],celebration[2])===expected;
    });
    const both=/^jogadores d[oa] (.+?) e (?:d[oa] )?(.+?) disputam a bola(?: em campo| no relvado)?$/.exec(alt.trim());
    const duel=/\b\d{1,2}\s*['’′]/.test(score) && (both
      ? [key(m.home,m.away),key(m.away,m.home)].includes(key(both[1],both[2]))
      : /^(?:dois )?jogadores disputam a bola(?: em campo| no relvado)?(?: com \w+ em destaque)?$/.test(alt.trim()));
    // A named duel is usable if two unique participants are identifiable
    // on opposite sides in this match's official squads.
    const parts=m.coverage?.squad?.trim().split(/\r?\n\r?\n/);
    const namedDuel=parts?.length===9 && /\b(disputa|disputam|duelo|tenta travar|remata perante)\b/.test(alt) &&
      /\b\d{1,2}\s*['’′]/.test(score) && [1,5].every(i=>{
        const team=parts[i]+", "+parts[i+2];
        const rival=i===1?parts[5]+", "+parts[7]:parts[1]+", "+parts[3];
        return team.split(", ").some(entry=>{
          const name=norm(entry.replace(/^\d+\. /,"").replace(/ \(cap\.\)/,""));
          return name.includes(" ") && alt.includes(" "+name+" ") && !(" "+norm(rival)+" ").includes(" "+name+" ");
        });
      });
    if (!scorer && !error && !teamGoal && !duel && !namedDuel) return;
    const caption=teamGoal?"Os jogadores do "+(key(celebration![1],m.away)===key(m.home,m.away)?m.home:m.away)
      +" festejam um golo no "+m.home+"-"+m.away+" da "+m.round_no+".ª jornada da Liga. Fotografia via Record."
      : "Lance do "+m.home+"-"+m.away+" na "+m.round_no+".ª jornada da Liga Portugal. Fotografia via Record.";
    hits.set(source.url,{source,proof:{club:null,stage:"play"},record:{caption}});
  });
  return hits.size===1?[...hits.values()][0]:null;
}
