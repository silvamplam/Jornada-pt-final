import { load, type CheerioAPI } from "cheerio";
import { clubKey } from "./league-live-club";
import { liveReports, type Report } from "./liga-match-automation";
import type { Goal } from "./liga-match-report";
import { normalizeAgendaTvText as norm } from "./matchday-agenda-tv-sync";
import type { PremierFixture, PremierReport } from "./premier-feed";

type Read = (url:string, navigation?:boolean) => Promise<string>;
const vs = "https://vsports.pt";
const club = (name:string) => clubKey("liga-portugal-2",name);
const pair = (home:string,away:string) => club(home)+"|"+club(away);
const lisbon = new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Lisbon"});
const day = new Intl.DateTimeFormat("pt-PT",{timeZone:"Europe/Lisbon",weekday:"long",day:"numeric",month:"long"});

// Only navigation pages may be cached. Round identifiers are opaque:
// in particular an outstanding match need not belong to the current round.
function path(raw:string) {
  const u = URL.parse(raw,vs);
  if (!u || (u.origin!==vs && u.origin!=="https://www.vsports.pt") ||
      u.username || u.password || u.search || u.hash) return "";
  return u.pathname.replace(/^\/vsports\//,"/liga/").replace(/\/$/,"");
}

function seasonOf(value:string) {
  const season = /^(?:Época\s+)?(20\d\d)\/(?:20)?(\d\d)(?:\s*[-–]\s*Liga (?:Portugal (?:2 )?)?Meu Super)?$/i.exec(value.trim());
  if (season && (+season[1]+1)%100===+season[2]) return season[1]+"/"+season[2];
}

function roundLinks($:CheerioAPI, base:string) {
  const rounds = new Map<number,string>();
  $('a[href*="/jornadas/"]').each((_,a)=>{
    const n = /^(\d{1,2})(?:\s*\.?ª\s+Jornada)?$/i.exec($(a).text().trim());
    const href = path($(a).attr("href")!);
    if (!n || !href.startsWith(base+"/jornadas/") || !/\/jornadas\/\d+$/.test(href)) return;
    const old = rounds.get(+n[1]);
    rounds.set(+n[1],old===undefined || old===href ? href : "");
  });
  return rounds;
}

async function catalogue(read:Read, matches:readonly PremierFixture[]) {
  const home = load(await read(vs+"/",true));
  const links = new Set(home('a[href*="/competicao/ii-liga/"]').map((_,a)=>path(home(a).attr("href")!))
    .get().filter(href=>/^\/liga\/competicao\/ii-liga\/\d+$/.test(href)));
  if (links.size!==1) return;
  const [base] = links;
  const $ = load(await read(vs+base+"/",true));
  const title = $("head > title").first().text().trim();
  const options = new Set($("select option[value]").filter((_,e)=>path($(e).attr("value")!)===base+"/jornadas")
    .map((_,e)=>seasonOf($(e).text())).get());
  const season = title ? seasonOf(title) : options.size===1 ? [...options][0] : undefined;
  if (!season || (options.size && (!options.has(season) || options.size!==1))) return;
  let rounds = roundLinks($,base);
  if (options.has(season) && matches.some(m=>seasonOf(m.season)===season && !rounds.has(m.round_no))) {
    const list = load(await read(vs+base+"/jornadas",true));
    rounds = roundLinks(list,base);
  }
  return {season,rounds};
}

// VSPORTS may have no video for a valid result. Only use an unambiguous,
// complete sequence of goal clips, never a partial list or an inferred scorer.
function scorers($:CheerioAPI, key:string, r:Report) {
  if (!r.home && !r.away) return;
  const [home,away] = key.split("|");
  const entries: {goal:Goal; home:number; away:number}[] = [];
  const titles = new Set($("a.video-btn[data-title]").map((_,a)=>$(a).attr("data-title")!.trim()).get());
  for (const title of titles) {
    if (title.length>320) continue;
    const g = /^GOLO! (.+?), ([\p{L}][\p{L}\p{M} .’'ʼ-]{0,69}) aos ([1-9]\d?)(?:\+(\d{1,2}))?['’′], (.+?) (\d{1,2})-(\d{1,2}) (.+)$/u.exec(title);
    if (!g || pair(g[5],g[8])!==key) continue;
    const side = club(g[1])===home ? "home" : club(g[1])===away ? "away" : null;
    const minute = +g[3], added = Number(g[4] ?? 0);
    const index = Number(g[6])+Number(g[7])-1;
    if (!side || minute>90 || minute>r.minute+1 || (added && minute!==45 && minute!==90) ||
        index<0 || index>=r.home+r.away || entries[index] || /\b(auto ?golo|anulado|var)\b/.test(norm(g[2]))) return;
    entries[index] = {home:+g[6],away:+g[7],goal:{side,minute,added,player:g[2].trim(),penalty:false}};
  }
  if (entries.length!==r.home+r.away) return;
  let prev=0, hosts=0, visitors=0;
  for (const e of entries) {
    if (!e) return;
    const g=e.goal;
    if (g.minute*100+g.added<=prev) return;
    prev = g.minute*100+g.added;
    if (g.side==="home") hosts++; else visitors++;
    if (e.home!==hosts || e.away!==visitors) return;
  }
  return hosts===r.home && visitors===r.away ? entries.map(e=>e.goal) : undefined;
}

export async function segundaReports(matches:readonly PremierFixture[], now:Date, read:Read):Promise<Map<string,PremierReport>> {
  const result = new Map<string,PremierReport>();
  if (!matches.length) return result;
  const index = await catalogue(read,matches).catch(()=>undefined);
  if (!index) return result;
  const groups = new Map<number,PremierFixture[]>();
  for (const m of matches) {
    if (seasonOf(m.season)!==index.season || !index.rounds.get(m.round_no)) continue;
    const group = groups.get(m.round_no) ?? [];
    group.push(m);
    groups.set(m.round_no,group);
  }
  await Promise.all([...groups].map(async ([round,group])=>{
    const route = index.rounds.get(round)!;
    const [zz,html] = await Promise.all([
      read("https://www.zerozero.pt/competicao/segunda-liga-portuguesa?jornada_in="+round),
      read(vs+route),
    ]).catch(()=>["",""]);
    const title = /<title[^>]*>\s*Liga Portugal (?:2(?: Meu Super)?|Meu Super)\s+(20\d\d\/(?:20)?\d\d)\b/i.exec(zz);
    if (!title || seasonOf(title[1])!==index.season || !html) return;
    const reports = liveReports(zz,round,title[1],pair);
    const $ = load(html);
    const heading = $("head > title").first().text().trim();
    if (!/Meu Super$/i.test(heading) || seasonOf(heading)!==index.season ||
        path($('meta[property="og:url"]').attr("content") ?? "")!==route) return;
    for (const m of group) {
      const key = pair(m.home_slug || m.home,m.away_slug || m.away);
      const r = reports.get(key);
      const start = Date.parse(m.kickoff_at);
      if (!r || !Number.isFinite(start) || start>now.getTime() || r.date!==lisbon.format(start)) continue;
      const card = $(".gameDay a[href] .gameMatch").filter((_,el)=>
        pair($(el).find(".homeTeam p").text(),$(el).find(".awayTeam p").text())===key);
      if (card.length!==1 || norm(card.closest(".gameDay").children("h4").text())!==norm(day.format(start))) continue;
      const href = card.closest("a").attr("href");
      const score = /^(\d{1,2})\s*[-–]\s*(\d{1,2})$/.exec(card.find(".gameTime h4").text().trim());
      const live = /\bLIVE\b/i.test(card.find(".gameInfo").text());
      if (!score || +score[1]!==r.home || +score[2]!==r.away || live!==(r.phase!=="finished")) continue;
      if (!(href==="" && live) && !/^\/liga\/jogo\/ii-liga\/[^/]+\/\d+$/.test(path(href ?? ""))) continue;
      result.set(m.id,{...r,goals:scorers($,key,r),confirmation:"vsports"});
    }
  }));
  return result;
}
