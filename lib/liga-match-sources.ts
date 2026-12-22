import type {Cause} from "./liga-kickoff";
import {load} from "cheerio";
import {key, type Fixture, type Report} from "./liga-match-automation";
import {normalizeAgendaTvText as norm} from "./matchday-agenda-tv-sync";
import {eventPage, photoPages} from "./liga-match-photos";
import {matchSheet} from "./liga-live-confirmation";
import {reportedShirt,videoScorerMatches} from "./liga-match-names";
import {getPublicLiveMinute} from "./live-match-clock";
import {goalTime,type Goal} from "./liga-match-report";
import {publicClub} from "./liga-match-copy";
import {offsideClip} from "./liga-match-reading";

type Read=(url:string)=>Promise<string>;
const zz="https://www.zerozero.pt";
const date=(m:Fixture)=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Lisbon"}).format(new Date(m.kickoff_at));
const season=(m:Fixture)=>m.season.replace(/\/20(\d\d)$/,"/$1");
const round=(m:Fixture)=>zz+"/competicao/liga-portuguesa?jornada_in="+m.round_no;
const signal=/\b(anula|anulou|anulado|invalidado|revertido|em analise|autogolo|fora de jogo|por confirmar|em revisao|em verificacao|em validacao|aguarda confirmacao)\b/;
const clean=(s:string)=>s.replace(/\s+/g," ").trim();
const clock=(s:string)=>/^(\d{1,2})['’′]?(?:\+(\d{1,2})['’′]?)?$/.exec(s.trim().replace(/\s/g,""));
type Channel="vsports"|"record"|"abola"|"zerozero";
type Note={source:Channel; minute:number; added:number; text:string; opening?:string; cancelledPlay?:string};
export type MatchNotes=Note[];

function withdrawnClip(copy:string) {
  if (copy.length>=1000 || copy.includes("?") || !/\bVAR\b/.test(copy)) return;
  const text=norm(copy).replace(/^(?:primeiro|segundo|terceiro|quarto|quinto|sexto) (?=golo anulado ao )/,"");
  return text.startsWith("golo anulado ao ") ? text : undefined;
}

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
function verified(m:Fixture,r:Pick<Report,"home"|"away">,url:string,html:string) {
  const $=load(html);
  const t=/^(.+?) (\d+)-(\d+) (.+?) ao Vivo :: Liga Portugal Betclic (\d{4}\/\d{2})$/i.exec(clean($("title").first().text()));
  const h=clean($("h1").first().text());
  if (!t || !url.startsWith(zz+"/live-ao-minuto/"+date(m)+"-") || $('link[rel="canonical"]').attr("href")!==url ||
      key(t[1],t[4])!==key(m.home,m.away) || +t[2]!==r.home || +t[3]!==r.away || t[5]!==season(m) ||
      !new RegExp("Jornada\\s+"+m.round_no+"\\b").test($("body").text()) ||
      !h.includes(r.home+"-"+r.away)) return;
  return $;
}
function goalOnSheet(m:Fixture,r:Pick<Report,"home"|"away">,url:string,html:string,
  accept:(minute:number,added:number,club:string,player:string,penalty:boolean)=>boolean) {
  const $=verified(m,r,url,html);
  if (!$) return false;
  const hits=$("td.col_evento b").filter((_,el)=>{
    const td=$(el).closest("tr").children("td.col_minuto");
    if (td.find(".result").text().trim()!==r.home+"-"+r.away) return false;
    const time=clock(td.clone().find(".result").remove().end().text());
    const line=clean($(el).clone().find("br").replaceWith(" ").end().text());
    const a=/^GOLO (.+?)[!:] (.+?) marca(?: de grande penalidade)?!?$/i.exec(line);
    return !!(time && a && accept(+time[1],Number(time[2]??0),a[1],a[2],/grande penalidade/i.test(line)));
  });
  if (hits.length!==1) return false;
  const recent=$("td.col_evento").toArray();
  for (const cell of recent) {
    const text=norm($(cell).text());
    if (signal.test(text) || /\b(var|nao ha golo|revisao|em apreciacao)\b/.test(text)) return false;
    if ($(cell).find("b").toArray().includes(hits[0])) return true;
  }
  return false;
}
export function agreesGoal(m:Fixture,r:Report,url:string,html:string) {
  const g=r.feed?.goals?.at(-1);
  if (r.phase!=="live" || !g || g.minute>r.minute || r.feed?.kickoff!==Date.parse(m.kickoff_at) ||
      r.home+r.away!==r.feed.goals?.length || m.status!=="live" || !m.is_clock_running ||
      r.home!==(m.home_score??0)+Number(g.side==="home") || r.away!==(m.away_score??0)+Number(g.side==="away")) return false;
  return goalOnSheet(m,r,url,html,(minute,added,club,player,penalty)=>
    minute===g.minute && added===g.added && key(club,"")===key(m[g.side],"") &&
    videoScorerMatches(m,g,player) && (!penalty || g.penalty));
}
export async function independentGoal(m:Fixture,r:Report,read:Read) {
  const data=await sheet(m,read);
  if (!data || !agreesGoal(m,r,data.url,data.html)) throw new Error("unconfirmed-goal");
  return {url:data.url};
}

// A negative match report is different from a late scoreboard. Only
// defer this exact goal. A subsequent validation at the new score wins.
export async function disputedGoal(m:Fixture,r:Report,read:Read) {
  const g=r.feed?.goals?.at(-1);
  if (!g || m.status!=="live" || !m.is_clock_running || !["live","halftime"].includes(r.phase) ||
      m.home_score==null || m.away_score==null || r.feed?.kickoff!==Date.parse(m.kickoff_at) ||
      r.home!==m.home_score+Number(g.side==="home") || r.away!==m.away_score+Number(g.side==="away")) return false;
  return cancelledOnSheet(m,g,m.home_score,m.away_score,read);
}

async function cancelledOnSheet(m:Fixture,g:Goal,home:number,away:number,read:Read) {
  const data=await sheet(m,read);
  if (!data) return false;
  const $=verified(m,{home,away},data.url,data.html);
  if (!$) return false;
  return $("td.col_evento").toArray().some(el=>{
    const time=clock($(el).siblings(".col_minuto").clone().find(".result").remove().end().text());
    if (!time || +time[1]!==g.minute || Number(time[2]??0)!==g.added) return false;
    const entry=/^GOLO (?:INVALIDADO|ANULADO) (.+?)\s*:\s*(.+)$/i.exec(clean($(el).text()));
    return !!entry && key(entry[1],"")===key(m[g.side],"") && (" "+norm(entry[2])+" ").includes(" "+norm(g.player)+" ");
  });
}

// A VAR decision and the cancelled action can appear in the two reports
// while both scoreboards still include the goal. The decision alone is
// insufficient. Require the exact action and the corrected score on both.
export async function reportedCancellation(m:Fixture,r:Report,board:Board,now:Date,read:Read) {
  const url=board.url, running=getPublicLiveMinute(m,now);
  if (!url || !/^https:\/\/vsports\.pt\/(?:vsports|liga)\/jogo\/i-liga\/[a-z0-9-]+\/\d+\/?$/.test(url) ||
      m.status!=="live" || !m.is_clock_running || !m.coverage?.ready || running===null || r.phase!=="live" ||
      !board.live || !r.feed || r.feed.kickoff!==Date.parse(m.kickoff_at) || !r.home && !r.away ||
      m.home_score===null || m.away_score===null || ![r.home+r.away,r.home+r.away-1].includes(m.home_score+m.away_score)) return;
  const html=await read(url);
  if (!/GOLO CANCELADO PELO VAR/i.test(html)) return;
  const $=load(html), head=/^(.+?) (\d+)-(\d+) (.+)$/.exec(clean($("title").first().text()));
  if (!head || key(head[1],head[4])!==key(m.home,m.away)) return;
  const rows=$(".game-report").slice(0,12).toArray().map(el=>({
    at:clock($(el).find(".game-report__time").text()),text:clean($(el).find(".game-report__title").text()),
    scored:/^Golo!/i.test(clean($(el).find(".game-report__subtitle").text()))
  }));
  const idx=rows.findIndex(x=>/^Decisão do VAR:/i.test(x.text));
  if (idx<0 || rows.slice(0,idx).some(x=>x.scored || /golo validado/i.test(x.text))) return;
  const decision=/^Decisão do VAR:\s*Não Há Golo (.+?) (\d+)-(\d+) (.+?)\.?$/i.exec(rows[idx].text);
  const at=rows[idx].at;
  if (!at || !decision || key(decision[1],decision[4])!==key(m.home,m.away)) return;
  const home=+decision[2], away=+decision[3], minute=+at[1], added=Number(at[2]??0);
  const supported=(h:number,a:number)=>h===r.home && a===r.away || h===home && a===away;
  if (home>r.home || away>r.away || home+away+1!==r.home+r.away ||
      !supported(m.home_score,m.away_score) || !supported(board.home,board.away) || !supported(+head[2],+head[3]) ||
      minute<1 || minute>90 || (added && minute!==45 && minute!==90) || (minute<=45)!==(r.minute<=45) ||
      minute+added>running+1 || minute+added<running-8) return;
  const sameMinute=rows.filter(x=>x.at && +x.at[1]===minute && Number(x.at[2]??0)===added);
  const withdrawn=sameMinute
    .map(x=>/^GOLO CANCELADO PELO VAR: ([\p{L}][\p{L}\p{M} .’'ʼ-]{1,69}) marcou mas o golo é invalidado após revisão do VAR\.?$/iu.exec(x.text))
    .filter(x=>x!==null);
  if (withdrawn.length!==1) return;
  const g:Goal={player:withdrawn[0][1],side:home<r.home?"home":"away",minute,added,penalty:false};
  const last=r.feed.goals?.at(-1);
  if (!reportedShirt(m,g,g.player) || (last && (last.side!==g.side || last.minute!==minute ||
      last.added!==added || norm(last.player)!==norm(g.player)))) return;
  if (!await cancelledOnSheet(m,g,home,away,read)) return;
  const winner=publicClub(home>away?m.home:m.away), club=publicClub(m[g.side]);
  const score=home+"-"+away;
  const clips=sameMinute.map(x=>withdrawnClip(x.text)).filter((x):x is string=>!!x);
  const reason=offsideClip(clips,club,g.player)?" por fora de jogo":"";
  const title="Golo de "+g.player+" anulado"+(reason || (home===away?"":", "+winner+" mantém a vantagem"));
  const subtitle="Após intervenção do VAR, o árbitro anulou o golo do "+club+reason+" "+goalTime(g)+
    ". O marcador voltou a "+score+".";
  return {home,away,title,subtitle};
}

// On Sporting–Estoril both scoreboards still showed 0-0 after the two
// match reports identified Begraoui and the 0-1. Read the actual scoring
// action, not the page title. Never count the round card as another vote.
type Board={home:number;away:number;live:boolean;url:string|null};
async function vsportsAction(m:Fixture,r:Report,board:Board,
  now:Date,read:Read):Promise<Report|null> {
  const f=r.feed, prior=f?.goals, running=getPublicLiveMinute(m,now);
  if (!board.live || !board.url || !/^https:\/\/vsports\.pt\/(?:vsports|liga)\/jogo\/i-liga\/[a-z0-9-]+\/\d+\/?$/.test(board.url)
    || !f || !prior || f.kickoff!==Date.parse(m.kickoff_at) || !m.is_clock_running || m.status!=="live" || r.phase!=="live"
    || running===null || Math.abs(running-r.minute)>2 || prior.length!==r.home+r.away ||
    prior.filter(g=>g.side==="home").length!==r.home || m.home_score!==r.home || m.away_score!==r.away) return null;
  const $=load(await read(board.url));
  const title=/^(.+?) (\d+)-(\d+) (.+)$/.exec(clean($("title").first().text()));
  if (!title || key(title[1],title[4])!==key(m.home,m.away)) return null;
  const line=$(".game-report__subtitle").filter((_,el)=>/^Golo!/.test(clean($(el).text()))).first();
  const row=line.closest(".game-report"), stamp=clock(row.find(".game-report__time").text());
  const action=/^Golo!+ (.+?) (\d+), (.+?) (\d+)\. ([\p{L}][\p{L}\p{M} .’'ʼ-]{1,69}?) (?:remate|cabeceamento)\b/u.exec(clean(line.text()));
  if (!action || !stamp || stamp[2] || key(action[1],action[3])!==key(m.home,m.away)) return null;
  const home=+action[2], away=+action[4], minute=+stamp[1];
  const matches=(a:number,b:number)=>a===r.home && b===r.away || a===home && b===away;
  if (!matches(+title[2],+title[3]) || !matches(board.home,board.away) ||
      home<r.home || away<r.away || home+away!==prior.length+1 || minute<1 || minute>90 ||
      (minute<=45)!==(r.minute<=45) || minute<r.minute-2 || minute>r.minute+1 || minute>running+1 ||
      (prior.at(-1)?.minute??0)>=minute) return null;
  const g:Goal={player:action[5],minute,added:0,penalty:false,side:home>r.home?"home":"away"};
  const byline=row.find(".game-report__title");
  g.shirt=reportedShirt(m,g,clean(byline.text()));
  if (byline.length!==1 || !g.shirt) return null;
  const events=$(".game-report").toArray(), index=events.findIndex(el=>el===row[0]);
  if (index<0 || index>6 || events.slice(0,index+1).some(el=>{
    const text=norm($(el).text());
    return signal.test(text) || /\b(var|penalti|grande penalidade|nao ha golo|revisao|autogolo)\b/.test(text)
      || (el!==row[0] && /\bgolo\b/.test(text));
  })) return null;
  return {home,away,minute:Math.max(minute,r.minute),phase:r.phase,date:r.date,added:false,
    advance:{kickoff:f.kickoff,goals:[...prior,g]}};
}

export async function reportedGoal(m:Fixture,r:Report,board:Board,now:Date,read:Read):Promise<Report|null> {
  const action=await vsportsAction(m,r,board,now,read);
  if (!action || !r.feed) return null;
  const data=await sheet(m,read);
  if (!data || !agreesGoal(m,{...action,feed:{...r.feed,goals:action.advance?.goals}},data.url,data.html)) return null;
  return action;
}

// Two reports are needed to add a goal. One current report still showing
// that goal is enough to dispute a rollback from lagging scoreboards.
// This guard never publishes a score or overrides a confirmed VAR decision.
export async function goalStillReported(m:Fixture,r:Report,board:Board,now:Date,read:Read) {
  const home=m.home_score, away=m.away_score;
  if (home===null || away===null || home<r.home || away<r.away || home+away!==r.home+r.away+1 ||
      m.status!=="live" || !m.is_clock_running || r.phase!=="live" || !board.live ||
      board.home!==r.home || board.away!==r.away || r.feed?.kickoff!==Date.parse(m.kickoff_at)) return false;
  const previous={...m,home_score:r.home,away_score:r.away};
  const action=await vsportsAction(previous,r,board,now,read).catch(()=>null);
  if (action?.home===home && action.away===away) return true;
  const data=await sheet(m,read).catch(()=>null);
  const side=home>r.home?m.home:m.away;
  return !!data && goalOnSheet(m,{home,away},data.url,data.html,(minute,added,club)=>
    !added && minute>=r.minute-2 && minute<=r.minute+1 && key(club,"")===key(side,""));
}

// These notes can supply details of an already identified action. No imported
// prose is rendered, and a note cannot start the clock or change the score.
export async function matchNotes(m:Fixture,r:Report,now:Date,read:Read,gameUrl?:string|null):Promise<MatchNotes> {
  const out:MatchNotes=[];
  let start="",ceremony="";
  const pregame:string[]=[];
  function add(source:Channel,stamp:string,copy:string) {
    const time=clock(stamp);
    if (!time || +time[1]<1 || +time[1]>r.minute+1 || copy.length>1200) return;
    const text=norm(copy);
    if (!text || signal.test(text) || copy.includes("?")) return;
    out.push({source,minute:+time[1],added:Number(time[2]??0),text});
  }
  async function vsportsNotes() {
    if (!gameUrl || !/^https:\/\/vsports\.pt\/(?:vsports|liga)\/jogo\/i-liga\/[a-z0-9-]+\/\d+\/?$/.test(gameUrl)) return;
    const $=load(await read(gameUrl)), title=/^(.+?) (\d+)-(\d+) (.+)$/.exec(clean($("title").first().text()));
    if (!title || key(title[1],title[4])!==key(m.home,m.away)) return;
    const current=+title[2]===r.home && +title[3]===r.away;
    $(".game-report").each((_,el)=>{
      const row=$(el);
      const stamp=row.find(".game-report__time").text(),copy=clean(row.find(".game-report__content").text());
      // A cancelled play can explain a confirmed reversal. Never use
      // it as ordinary goal, shot or assist evidence.
      const at=clock(stamp);
      const cancelledPlay=withdrawnClip(copy);
      if (at && +at[1]>0 && +at[1]<=r.minute && cancelledPlay)
        out.push({source:"vsports",minute:+at[1],added:Number(at[2]??0),text:"",cancelledPlay});
      if (!current) return;
      if (clock(stamp)?.[1]==="0") {
        const tribute=/^([\p{Lu}][\p{L}’-]+ [\p{Lu}][\p{L}’-]+), [^,]+, é homenageado no /u.exec(copy);
        if (tribute) ceremony=tribute[1];
      }
      add("vsports",stamp,copy);
    });
  }
  // At the whistle we only need the matching clips. Do not fetch the
  // other live blogs again, or let a stale live page erase the final score.
  if (r.phase==="finished") {
    await vsportsNotes();
    return out;
  }
  await Promise.allSettled([
    vsportsNotes(),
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
        if (!td.text().trim()) {
          const line=clean($(el).text());
          const tribute=/^([\p{Lu}][\p{L}’-]+ [\p{Lu}][\p{L}’-]+) homenageado em /u.exec(line);
          if (tribute) ceremony=tribute[1];
        }
        const copy=clean($(el).text()), at=clock(td.text());
        if (at && +at[1]>0 && +at[1]<=r.minute && copy.length<1000 && !copy.includes("?") &&
            /^(?:GOLO (?:INVALIDADO|ANULADO)|VAR analisou a jogada: golo invalidado)/i.test(copy))
          out.push({source:"zerozero",minute:+at[1],added:Number(at[2]??0),text:"",cancelledPlay:norm(copy)});
        add("zerozero",td.text(),copy);
      });
    })(),
    (async()=>{
      const data=await matchSheet(m,r,read);
      const g=data?.g;
      if (g) {
        const events=g.events.filter(e=>e.eventPeriod===6 && e.eventType===0 && e.minute===1 &&
          norm(e.text??"").startsWith("comeco da primeira parte"));
        const whistle=events[0]?.occuredAt;
        if(events.length===1 && whistle && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(whistle) &&
            (g.period!==6 || g.currentPeriodStart===whistle)) {
          const delay=Date.parse(whistle+"Z")-Date.parse(g.date+"Z");
          if(delay>=120000 && delay<10800000 && Date.parse(m.kickoff_at)+delay<=now.getTime())
            start="O jogo começou às "+whistle.slice(11,16).replace(":","h")+", com "+Math.floor(delay/60000)+" minutos de atraso.";
        }
        for(const e of g.events) if (e.minute===0 && e.eventPeriod===0 && e.text) pregame.push(norm(e.text));
      }
      for(const row of data?.g.events??[]) if (row.text && [6,7].includes(row.eventPeriod))
        add("record",String(row.minute)+(row.extraTimeMinute?"+"+row.extraTimeMinute:""),row.text);
    })(),
  ]);
  if(start && out.some(n=>n.source!=="record" && n.minute===1 && /^(?:comecou (?:o jogo|a partida)|inicio da primeira parte|inicio da partida|pontape de saida)\b/.test(n.text))) {
    const name=norm(ceremony);
    if(name && pregame.some(t=>(" "+t+" ").includes(" apos a homenagem a "+name+" ")))
      start+=" Antes do apito inicial, "+ceremony+" foi homenageado no relvado.";
    out.push({source:"record",minute:0,added:0,text:"",opening:start});
  }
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

const reasons:[Cause,RegExp][]=[
  ["tribute",/\bhomenagem\b/],["fog",/\bnevoeiro\b/],
  ["rain",/\b(?:chuva intensa|forte chuva|chuva forte)\b/],
  ["light",/\b(?:falha|avaria|problema) (?:na|de|da) iluminacao\b/],
  ["pitch",/\b(?:estado do relvado|relvado encharcado)\b/],
  ["fans",/\bentrada dos adeptos\b/],["emergency",/\bemergencia medica\b/],
  ["video",/\b(?:falha|avaria|problema) (?:no|do) (?:var|videoarbitro)\b/]
];
// Identify an explicit causal statement, never mere proximity in a live blog.
// Match each publisher separately. Two mentions by one publisher are one vote.
export function reasonForDelay(...groups:string[][]):Cause|"waiting" {
  const votes=new Map<Cause,number>();
  for (const lines of groups) {
    const found=new Set<Cause>();
    for (const line of lines) for (const part of line.split(/[.!;\n]+/)) {
      const phrase=norm(part);
      if (part.includes("?") || /\b(nao|talvez|parece|podera|pode|podia|seria|suspeita|provavelmente|ontem|segunda parte|recomeco|outro jogo|previsto)\b/.test(phrase)) continue;
      const after=/\b(?:inicio|apito inicial|pontape de saida|jogo|partida)\b.{0,45}\b(?:atras\w*|retard\w*|mais tarde)\b.{0,35}\b(?:devido|por causa|por motivo|em virtude|por|para) (.+)/.exec(phrase);
      const before=/^(.{1,100})\b(?:atrasou|atrasa|retardou|esta a atrasar) (?:o )?(?:inicio|apito inicial|pontape de saida|jogo)\b/.exec(phrase);
      const subject=after?.[1]??before?.[1];
      if (subject) for (const [cause,pattern] of reasons) if(pattern.test(subject)) found.add(cause);
    }
    if(found.size>1) return "waiting";
    for(const c of found) votes.set(c,(votes.get(c)??0)+1);
  }
  for(const [cause,v] of votes) if (votes.size===1 && v>=2) return cause;
  return "waiting";
}

export async function waitingForKickoff(m:Fixture,now:Date,read:Read) {
  const age=now.getTime()-Date.parse(m.kickoff_at);
  if (m.status!=="scheduled" || !m.coverage?.ready || !m.coverage.article || !(age>=30000 && age<10800000)) return null;
  const [rec,zzPage]=await Promise.all([matchSheet(m,{home:0,away:0},read),sheet(m,read)]);
  const g=rec?.g;
  if(!g || g.period!==0 || g.currentPeriodStart || g.minutes!==0 || g.events.some(e=>e.minute>0 || e.eventPeriod>0) || !zzPage) return null;
  const $=load(zzPage.html);
  const title=/^(.+?) vs (.+?) ao Vivo :: Liga Portugal Betclic (\d{4}\/\d{2})$/i.exec(clean($("title").first().text()));
  if (!title || key(title[1],title[2])!==key(m.home,m.away) || title[3]!==season(m) ||
    $('link[rel="canonical"]').attr("href")!==zzPage.url || !new RegExp("Jornada\\s+"+m.round_no+"\\b").test($("body").text()) ||
    $("td.col_minuto").toArray().some(el=>/[1-9]/.test($(el).text()))) return null;
  const lines=$("td.col_evento").slice(0,12).toArray().map(el=>clean($(el).text()));
  const notes=g.events.slice(0,15).map(e=>e.text??"");
  if(!lines.length || !notes.length || [...lines,...notes].some(t=>/\b((?:jogo|encontro|partida) (?:foi |esta )?(?:adiad[oa]|cancelad[oa]|suspens[oa])|comecou (?:o jogo|a partida)|ja rola a bola)\b/.test(norm(t)))) return null;
  return reasonForDelay(lines,notes);
}
