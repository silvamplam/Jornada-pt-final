import { load } from "cheerio";
import { key, type Fixture } from "./liga-match-automation";
import { eventPage, photoPages } from "./liga-match-photos";
import { normalizeAgendaTvText as norm } from "./matchday-agenda-tv-sync";

export type GoalEvidence = { id:string; minute:number; player:string; opponents:string[] };
export type Fault = { id:string; name:string };

// Only a positive attribution to one specific opponent counts. Neither a shot
// location nor the distance between shots identifies a defensive mistake.
function attributed(text:string, g:GoalEvidence) {
  const full = " "+norm(text)+" ";
  if (!full.includes(" "+norm(g.player)+" ") || /\b(sem|nao|nenhum|possivel|alegad[oa])\b/.test(full)
      || text.includes("?")) return null;
  const refs = full.split(/\b(?:erro|falha|prenda|deslize)(?: colossal| grave| enorme)? (?:de|do) /);
  if (refs.length!==2) return null;
  const found=g.opponents.filter(n=>{
    const name=norm(n), last=name.split(" ").at(-1)!;
    return refs[1].startsWith(name+" ") || (last.length>=4 && refs[1].startsWith(last+" "));
  });
  return found.length===1 ? found[0] : null;
}

export function confirmedFault(match:Fixture,g:GoalEvidence,page:string,html:string,cover:string,now:Date):Fault|null {
  const $=load(html);
  if (!eventPage(match,page,$,now)) return null;
  const posts=$('[wire\\:key^="post-"]').toArray().map(el=>$(el).text().trim().replace(/\s+/g," "))
    .filter(text=>new RegExp("^"+g.minute+"['’′] Golo\\b","i").test(text));
  if (posts.length!==1) return null;
  const name=attributed(posts[0],g);
  if (!name) return null;
  const other=load(cover), pair=key(match.home,match.away);
  const links=new Set<string>();
  other('h2 a[href^="/jogos-em-direto/"]').each((_,el)=>{
    const anchor=other(el), href=anchor.attr("href")??"";
    const route=/^\/jogos-em-direto\/\d+\/([a-z0-9-]+)-vs-([a-z0-9-]+)\/?$/.exec(href);
    if (!route || key(route[1].replaceAll("-"," "),route[2].replaceAll("-"," "))!==pair) return;
    const context=norm(anchor.parent().parent().text());
    if (new RegExp("\\b"+match.round_no+" (?:a )?jornada da liga betclic\\b").test(context)
      && attributed(anchor.text(),g)===name) links.add(href);
  });
  return links.size===1 ? {id:g.id,name} : null;
}

export async function checkFault(m:Fixture,g:GoalEvidence,read:(url:string)=>Promise<string>,now:Date) {
  const front="https://www.abola.pt/";
  const saved=photoPages("",[m]).get(m.id);
  const card=saved??photoPages(await read(front),[m]).get(m.id);
  if (!card) return null;
  const [html,cover]=await Promise.all([read(card.page),read("https://www.record.pt/")]);
  return confirmedFault(m,g,card.page,html,cover,now);
}
