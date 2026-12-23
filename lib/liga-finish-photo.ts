import { load } from "cheerio";
import { key, type Fixture } from "./liga-match-automation";
import { publicClub } from "./liga-match-copy";
import { agencyFields, captured, mediaId, original, type Archive, type PhotoSource } from "./liga-match-photos";
import { normalizeAgendaTvText as norm } from "./matchday-agenda-tv-sync";

const origin = "https://www.abola.pt";
const excluded = /\b(?:anulad[oa]s?|invalidado|fora de jogo|arquivo|treino|amigavel|taca|liga 2|ii liga|segunda liga|feminino|sub \d+|montagem|antevisao|juniores|futsal|autogolo)\b/;
const contains = (text:string, token:string) => (" " + norm(text) + " ").includes(" " + norm(token) + " ");

// Only the matching revision of the provisional report can request a change.
export function closingArticle(m:Fixture) {
  const [a] = m.archive ?? [];
  if (m.status !== "finished" || !m.coverage?.linked || !a?.closeTitle || a.id !== m.coverage.article
      || m.archive?.length !== 1 || !a.image || !a.caption || !a.version
      || m.home_score == null || m.away_score == null || m.home_score + m.away_score === 0) return null;
  const pair = a.label.split(" " + m.home_score + "-" + m.away_score + " ");
  if (pair.length !== 2 || key(pair[0],pair[1]) !== key(m.home,m.away)) return null;
  return a;
}

function galleryFor(m:Fixture, raw:string) {
  const url = URL.parse(raw,origin);
  if (!url || url.origin!==origin || url.username || url.password || url.search || url.hash) return null;
  const parts = /^\/galeria\/([a-z0-9-]+)-(\d{8})\d{11}$/.exec(url.pathname);
  const day = new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Lisbon"}).format(new Date(m.kickoff_at)).replaceAll("-","");
  if (!parts || parts[2]!==day || excluded.test(norm(parts[1]))) return null;
  return [m.home,m.away].every(c=>contains(parts[1],publicClub(c))) ? url.href : null;
}

export function closingGallery(m:Fixture, cover:string) {
  if (!closingArticle(m) || !cover) return null;
  const $ = load(cover);
  const hits = new Set($('a[href*="/galeria/"]').map((_,e)=>galleryFor(m,$(e).attr("href") ?? "")).get());
  return hits.size===1 ? [...hits][0] : null;
}

export type ClosingPhoto = {source:PhotoSource; caption:string; credit:string; modified:number};

// Require the result, the teams, the same match day and an explicit, credited
// celebration of the goalscorer named in the final headline.
export function closingCandidate(m:Fixture, page:string, html:string, now:Date):ClosingPhoto|null {
  const a = closingArticle(m);
  if (!a || !html || galleryFor(m,page)!==page) return null;
  const $=load(html);
  const title=$('meta[property="og:title"]').attr("content") ?? "";
  const description=$('meta[property="og:description"]').attr("content") ?? "";
  const h=m.home_score!, v=m.away_score!;
  if ($('link[rel="canonical"]').attr("href")!==page || excluded.test(norm(title))
    || ![m.home,m.away].every(c=>contains(title,publicClub(c)))
    || !(new RegExp("\\b"+h+"\\s*[-–]\\s*"+v+"\\b")).test(description)) return null;
  let modified=0;
  $('script[type="application/ld+json"]').each((_,e)=>{
    try {
      const graph=JSON.parse($(e).text())?.["@graph"];
      if (Array.isArray(graph)) for (const item of graph) {
        if (item?.["@type"]==="WebPage" && item.url===page && item.name===title) modified=Date.parse(item.dateModified);
      }
    } catch { /* An unrelated script is not evidence. */ }
  });
  if (!(modified>=Date.parse(m.kickoff_at)+75*60000 && modified<=now.getTime()+60000)) return null;
  const found=new Map<string,ClosingPhoto>();
  $("img[alt][src]").each((_,e)=>{
    const img=$(e),alt=img.attr("alt")?.trim() ?? "", url=original(img.attr("src") ?? "",m);
    if (!url || url!==img.attr("src") || img.closest("a").length || a.seen?.includes(mediaId(url)) || excluded.test(norm(alt))) return;
    const parts=/^(.{8,160}?)\s*[-–]\s*Foto:\s*([\p{L} .’'-]{4,80})$/iu.exec(alt);
    if (!parts || !/\b(?:festeja(?:m|ram|r)?|festejou|celebra(?:m|ram|r)?|celebrou|festejos?)\b/.test(norm(parts[1]))) return;
    const club=[m.home,m.away].filter(c=>contains(parts[1],publicClub(c)));
    if (club.length!==1 || (h!==v && club[0] !== (h>v?m.home:m.away))) return;
    const scorer=/\bgolo d[eo] ([\p{L} .’'-]{3,48})$/iu.exec(parts[1])?.[1];
    if (!scorer || !norm(a.closeTitle!).startsWith(norm(scorer)+" ")) return;
    const credit=parts[2].trim();
    const caption="Os jogadores do "+publicClub(club[0])+" festejam o golo de "+scorer.trim().replace(/\.$/,"")+
      " no jogo entre "+publicClub(m.home)+" e "+publicClub(m.away)+". Fotografia de "+credit+", via A BOLA.";
    found.set(url,{source:{url,page,alt},caption,credit,modified});
  });
  return found.size===1 ? [...found.values()][0] : null;
}

export function verifyClosingBytes(m:Fixture, a:Archive, photo:ClosingPhoto, iptc?:Buffer) {
  const fields=iptc && agencyFields(iptc);
  if (!fields || a.id!==closingArticle(m)?.id) return false;
  const names=norm(fields.get(80)??"").split(" "),credit=norm(photo.credit).split(" ");
  const at=captured(fields);
  return names.length>=2 && credit.length>=2 && names[0]===credit[0] && names.at(-1)===credit.at(-1)
    && !excluded.test(norm(fields.get(120)??"")) && at>=Date.parse(m.kickoff_at) && at<=photo.modified;
}
