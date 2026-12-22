import {load} from "cheerio";
import {key, type Fixture, type Report} from "./liga-match-automation";
import {normalizeAgendaTvText as norm} from "./matchday-agenda-tv-sync";
import {eventPage, photoPages} from "./liga-match-photos";
import {matchSheet} from "./liga-live-confirmation";
import {videoScorerMatches} from "./liga-match-names";

type Read=(url:string)=>Promise<string>;
const zz="https://www.zerozero.pt";
const date=(m:Fixture)=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Lisbon"}).format(new Date(m.kickoff_at));
const season=(m:Fixture)=>m.season.replace(/\/20(\d\d)$/,"/$1");
const round=(m:Fixture)=>zz+"/competicao/liga-portuguesa?jornada_in="+m.round_no;
const signal=/\b(anulado|invalidado|revertido|em analise|autogolo|fora de jogo|por confirmar|em revisao)\b/;
const clean=(s:string)=>s.replace(/\s+/g," ").trim();
const clock=(s:string)=>/^(\d{1,2})['’′]?(?:\+(\d{1,2})['’′]?)?$/.exec(s.trim().replace(/\s/g,""));
type Channel="vsports"|"record"|"abola"|"zerozero";
type Note={source:Channel; minute:number; added:number; text:string};
export type MatchNotes=Note[];

// Cache a verified route, never the scoreboard. Always check date, canonical
// URL, competition, participants and matchday again on the individual page.
const paths=new Map<string,string>();
export function matchPath(m:Fixture,html:string) {
  const $=load(html);
  if (!$("title").first().text().includes("Liga Portugal Betclic "+season(m)) ||
      !$(".round h3").toArray().some(el=>norm($(el).text())==="jornada "+m.round_no)) return;
  const urls=new Set<string>();
  $("td.result_live,td.result").each((_,el)=>{
    const td=$(el), row=td.closest("tr");
    const teams=row.find('td.text a[href*="/equipa/"]').map((_,a)=>$(a).text().trim()).get();
    const href=td.find("a[href]").first().attr("href")??"";
    const route=/^\/live-ao-minuto\/(\d{4}-\d\d-\d\d)-[a-z0-9-]+\/(\d+)\/?$/.exec(href);
    if (route && route[1]===date(m) && td.attr("id")==="tdl_"+route[2] && teams.length===2 &&
        key(teams[0],teams[1])===key(m.home,m.away)) urls.add(zz+href);
  });
  return urls.size===1?[...urls][0]:undefined;
}
async function sheet(m:Fixture,read:Read) {
  const id=[m.id,m.kickoff_at,m.round_no,key(m.home,m.away)].join("/");
  const url=paths.get(id)??matchPath(m,await read(round(m)));
  if (!url) return;
  const html=await read(url);
  if (paths.size>40) paths.clear();
  paths.set(id,url);
  return {url,html};
}
function verified(m:Fixture,r:Report,url:string,html:string) {
  const $=load(html);
  const t=/^(.+?) (\d+)-(\d+) (.+?) ao Vivo :: Liga Portugal Betclic (\d{4}\/\d{2})$/i.exec(clean($("title").first().text()));
  const h=clean($("h1").first().text());
  if (!t || !url.startsWith(zz+"/live-ao-minuto/"+date(m)+"-") || $('link[rel="canonical"]').attr("href")!==url ||
      key(t[1],t[4])!==key(m.home,m.away) || +t[2]!==r.home || +t[3]!==r.away || t[5]!==season(m) ||
      !new RegExp("Jornada\\s+"+m.round_no+"\\b").test($("body").text()) ||
      !h.includes(r.home+"-"+r.away)) return;
  return $;
}
export function agreesGoal(m:Fixture,r:Report,url:string,html:string) {
  const g=r.feed?.goals?.at(-1);
  if (r.phase!=="live" || !g || g.minute>r.minute || r.feed?.kickoff!==Date.parse(m.kickoff_at) ||
      r.home+r.away!==r.feed.goals?.length || m.status!=="live" || !m.is_clock_running ||
      r.home!==(m.home_score??0)+Number(g.side==="home") || r.away!==(m.away_score??0)+Number(g.side==="away")) return false;
  const $=verified(m,r,url,html);
  if (!$) return false;
  const hits=$("td.col_evento b").filter((_,el)=>{
    const td=$(el).closest("tr").children("td.col_minuto");
    if (td.find(".result").text().trim()!==r.home+"-"+r.away) return false;
    const time=clock(td.clone().find(".result").remove().end().text());
    const line=clean($(el).clone().find("br").replaceWith(" ").end().text());
    const a=/^GOLO (.+?)[!:] (.+?) marca(?: de grande penalidade)?!?$/i.exec(line);
    return !!(time && +time[1]===g.minute && Number(time[2]??0)===g.added && a &&
      key(a[1],"")===key(m[g.side],"") && videoScorerMatches(m,g,a[2]) &&
      (!/grande penalidade/i.test(line) || g.penalty));
  });
  if (hits.length!==1) return false;
  const recent=$("td.col_evento").slice(0,8).toArray();
  for (const cell of recent) {
    if ($(cell).find("b").toArray().includes(hits[0])) break;
    if (signal.test(norm($(cell).text()))) return false;
  }
  return true;
}
export async function independentGoal(m:Fixture,r:Report,read:Read) {
  const data=await sheet(m,read);
  if (!data || !agreesGoal(m,r,data.url,data.html)) throw new Error("unconfirmed-goal");
  return {url:data.url};
}

// These notes can supply details of an already identified action. No imported
// prose is rendered, and a note cannot start the clock or change the score.
export async function matchNotes(m:Fixture,r:Report,now:Date,read:Read,gameUrl?:string|null):Promise<MatchNotes> {
  const out:MatchNotes=[];
  function add(source:Channel,stamp:string,copy:string) {
    const time=clock(stamp);
    if (!time || +time[1]<1 || +time[1]>r.minute+1 || copy.length>1200) return;
    const text=norm(copy);
    if (!text || signal.test(text) || copy.includes("?")) return;
    out.push({source,minute:+time[1],added:Number(time[2]??0),text});
  }
  await Promise.allSettled([
    (async()=>{
      if (!gameUrl || !/^https:\/\/vsports\.pt\/(?:vsports|liga)\/jogo\/i-liga\/[a-z0-9-]+\/\d+\/?$/.test(gameUrl)) return;
      const $=load(await read(gameUrl)), title=/^(.+?) (\d+)-(\d+) (.+)$/.exec(clean($("title").first().text()));
      if (!title || key(title[1],title[4])!==key(m.home,m.away) || +title[2]!==r.home || +title[3]!==r.away) return;
      $(".game-report").each((_,el)=>{
        const row=$(el);
        add("vsports",row.find(".game-report__time").text(),clean(row.find(".game-report__content").text()));
      });
    })(),
    (async()=>{
      const card=photoPages("",[m]).get(m.id)??photoPages(await read("https://www.abola.pt/"),[m]).get(m.id);
      if (!card) return;
      const $=load(await read(card.page));
      if (!eventPage(m,card.page,$,now)) return;
      $('[wire\\:key^="post-"]').each((_,el)=>{
        const line=/^(\d{1,2}['’′](?:\+\d{1,2}['’′]?)?)\s+(.+)$/.exec(clean($(el).text()));
        if (line) add("abola",line[1],line[2]);
      });
    })(),
    (async()=>{
      const data=await sheet(m,read);
      const $=data && verified(m,r,data.url,data.html);
      if (!$) return;
      $("td.col_evento").each((_,el)=>{
        const td=$(el).siblings(".col_minuto").clone();
        td.find(".result").remove();
        add("zerozero",td.text(),clean($(el).text()));
      });
    })(),
    (async()=>{
      const data=await matchSheet(m,r,read);
      for(const row of data?.g.events??[]) if (row.text && [6,7].includes(row.eventPeriod))
        add("record",String(row.minute)+(row.extraTimeMinute?"+"+row.extraTimeMinute:""),row.text);
    })(),
  ]);
  return out.sort((a,b)=>a.minute-b.minute || a.source.localeCompare(b.source));
}

// A second pass inside the same clock job can reuse the factual annotations.
// A goal, a new incident or a phase change invalidates the batch immediately.
const editions=new Map<string,{key:string;at:number;notes:MatchNotes}>();
export async function publishedNotes(m:Fixture,r:Report,now:Date,read:Read,url:string|undefined|null,signature:string) {
  const prior=editions.get(m.id), stamp=now.getTime();
  const version=[m.kickoff_at,r.phase,r.home,r.away,signature].join("/");
  if (prior?.key===version && stamp>=prior.at && stamp-prior.at<60000) return prior.notes;
  const notes=await matchNotes(m,r,now,read,url);
  if (!notes.length && prior?.key===version && stamp-prior.at<120000) return prior.notes;
  if (editions.size>32) editions.clear();
  editions.set(m.id,{key:version,at:stamp,notes});
  return notes;
}
