import type { Goal } from "./liga-match-report";
import type { LiveBody } from "./liga-match-body";
import { load } from "cheerio";
import { key, type Fixture, type Report } from "./liga-match-automation";
import { normalizeAgendaTvText as norm } from "./matchday-agenda-tv-sync";

const site="https://www.record.pt";
const local=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Lisbon",year:"numeric",month:"2-digit",
  day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});
const pair=/^\/jogos-em-direto\/(\d+)\/([a-z0-9-]+)-vs-([a-z0-9-]+)$/;
type Player={id:number;name:string};
type Team={id:number;name:string;goals:number;startingEleven:Player[];bench:Player[]};
type Incident={occuredAt?:string;extraTimeMinute?:number|null;eventType:number;eventPeriod:number;minute:number;teamId:number|null;text?:string;
  playerId?:number;goal?:{playerId:number;playerName:string;goalType:number}};
type Game={
  extraTimeMinutes?:number|null;matchId:number;date:string;period:number;currentPeriodStart:string;minutes:number;
  tournament:{name:string};round:{name:string};season:{name:string};
  homeTeam:Team;awayTeam:Team;events:Incident[];
};

// A card locates the match. The card's running clock on its own is never
// sufficient to start a match or report a goal.
function matchPage(html:string,m:Fixture) {
  const $=load(html), links=new Set<string>();
  $("article.liveMatch h2 a[href]").each((_,a)=>{
    const href=$(a).attr("href")!, match=pair.exec(href);
    if (match && key(match[2].replaceAll("-"," "),match[3].replaceAll("-"," "))===key(m.home,m.away))
      links.add(site+href+"/direto");
  });
  return links.size===1?[...links][0]:null;
}

export async function matchSheet(m:Fixture,r:Pick<Report,"home"|"away">,read:(url:string)=>Promise<string>) {
  const kickoff=Date.parse(m.kickoff_at);
  const url=matchPage(await read(site+"/"),m);
  if (!url) return null;
  const html=await read(url);
  const entries=[...html.matchAll(/\bmatchJson:\s*(\{[^\r\n]+\}),\s*menu:\s*'direto'/g)];
  if (entries.length!==1 || load(html)('link[rel="canonical"]').attr("href")!==url) return null;
  const g=JSON.parse(entries[0][1]) as Game;
  if (String(g.matchId)!==url.split("/")[4] || g.tournament.name!=="Liga Portugal Betclic"
    || g.season.name!==m.season.replace(/\/(\d\d)$/,"/20$1") || g.round.name!==String(m.round_no)
    || g.date!==local.format(new Date(kickoff)).replace(" ","T")
    || !g.homeTeam.id || !g.awayTeam.id || g.homeTeam.id===g.awayTeam.id
    || key(g.homeTeam.name,g.awayTeam.name)!==key(m.home,m.away)
    || g.homeTeam.goals!==r.home || g.awayTeam.goals!==r.away
    || !Array.isArray(g.events) || g.events.length>1500) return null;
  return {url,g};
}

function scoringEvent(g:Game,last:Goal,period:number) {
  const team=last.side==="away"?g.awayTeam:g.homeTeam;
  const refs=g.events.filter(e=>e.eventType===1 && e.eventPeriod===period && e.minute===last.minute
    && (e.extraTimeMinute??0)===last.added && e.teamId===team.id);
  const goal=refs[0]?.goal;
  if (refs.length!==1 || !goal?.playerId || goal.goalType!==0 || goal.playerId!==refs[0].playerId) return null;
  // The event can expand a short name while the team sheet still uses
  // the shirt name. Resolve the permanent ID before comparing either name.
  const name=norm(last.player), byline=norm(goal.playerName);
  const squad=[...team.startingEleven,...team.bench];
  const player=squad.filter(p=>p.id===goal.playerId);
  if (player.length!==1) return null;
  const shirt=norm(player[0].name);
  if (!shirt || (byline!==shirt && byline!==name)
    || squad.filter(p=>norm(p.name)===shirt).length!==1
    || (shirt!==name && !(shirt.length>=4 && (" "+name+" ").includes(" "+shirt+" ")))) return null;
  return {...refs[0],shirt};
}

// Only an explicit account of the verified scoring action distinguishes
// a bicycle kick from an ordinary volley. Never scan unrelated headlines.
export async function bicycleGoals(m:Fixture,r:Report,indices:number[],read:(url:string)=>Promise<string>) {
  const results=new Set<number>();
  const goals=r.feed?.goals;
  if (!goals || !indices.length || goals.length!==r.home+r.away ||
      r.feed?.kickoff!==Date.parse(m.kickoff_at)) return results;
  const sheet=await matchSheet(m,r,read);
  if (!sheet) return results;
  for (const index of indices) {
    const goal=goals[index];
    if (!goal || goal.penalty || goal.freeKick) continue;
    const event=scoringEvent(sheet.g,goal,goal.minute<=45?6:7);
    if (!event?.text || !event.goal) continue;
    const copy=" "+norm(event.text)+" ", name=norm(event.goal.playerName);
    if ((copy.includes(" "+name+" ") || copy.includes(" "+event.shirt+" ")) && /\b(?:de bicicleta|pontape de bicicleta)\b/.test(copy)
      && !/\b(?:nao|quase|tentou|falhou|anulado|invalidado|sem|antes|anterior|parecia|eventual)\b/.test(copy))
      results.add(index);
  }
  return results;
}

function verifyPeriod(m:Fixture,r:Report,now:Date,sheet:NonNullable<Awaited<ReturnType<typeof matchSheet>>>) {
  const kickoff=Date.parse(m.kickoff_at);
  const interval=r.phase==="halftime";
  const proof=r.feed??r.advance;
  if (!proof || proof.kickoff!==kickoff || (!interval && r.phase!=="live") || r.minute<1
    || (interval && (r.minute!==45 || r.added)) || (r.added && r.minute!==45 && r.minute!==90)
    || now.getTime()<kickoff || now.getTime()-kickoff>5*3600000) return null;
  const {url,g}=sheet, period=r.minute<=45?6:7, first=period===6;
  const extra=g.extraTimeMinutes??0;
  if (g.period!==(interval?31:period) || !Number.isInteger(extra) || extra<0 || extra>25
    || (r.added && !extra) || (extra && ![45,90].includes(g.minutes)) || !Number.isInteger(g.minutes) || Math.abs(g.minutes-r.minute)>1
    || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(g.currentPeriodStart)) return null;
  const signals=g.events.filter(e=>e.eventPeriod===period && e.eventType===(first?0:18)
    && e.minute===(first?1:45) && norm(e.text??"").startsWith(first?"comeco da primeira parte":"comeco da segunda parte"));
  const at=kickoff+Date.parse(g.currentPeriodStart+"Z")-Date.parse(g.date+"Z");
  const elapsed=now.getTime()-at;
  if (signals.length!==1 || !Number.isFinite(elapsed) || elapsed<0 || at<kickoff-60000
    || (!first && at<kickoff+54*60000)) return null;
  if (interval) {
    // The period number alone can also mean a paused feed. Require the
    // whistle for the same two teams and final score of the first half.
    const end=g.events.filter(e=>e.eventPeriod===31 && e.eventType===5 && e.minute===45);
    const line=/^Final (?:da )?primeira parte, (.+?) (\d+), (.+?) (\d+)\.?$/i.exec(end[0]?.text??"");
    if (end.length!==1 || !line || g.minutes!==45 || at<kickoff+43*60000 || elapsed>30*60000 ||
      key(line[1],line[3])!==key(m.home,m.away) || Number(line[2])!==r.home || Number(line[4])!==r.away) return null;
  } else if (Math.abs(Math.floor(elapsed/60000)+(first?1:46)-r.minute-extra)>1) return null;
  // A changed score additionally needs a matching entry for the last
  // goal, its minute, scoring side and player. VAR corrections stay on
  // the regular two-source path.
  const delta=[r.home-(m.home_score??0),r.away-(m.away_score??0)];
  if (delta[0] || delta[1]) {
    const goals=proof.goals, last=goals?.at(-1);
    const side=last?.side==="home"?0:1;
    if (!last || !goals || goals.length!==r.home+r.away || last.minute>r.minute
        || (last.added && (last.minute!==(first?45:90) || last.added>25 || (!interval && last.added>extra)))
        || delta[side]!==1 || delta[1-side]!==0) return null;
    if (!scoringEvent(g,last,period)) return null;
  }
  return {url,at};
}

export async function confirmedPeriod(m:Fixture,r:Report,now:Date,read:(url:string)=>Promise<string>) {
  // A dated zerozero round can carry the first minute before ESPN does.
  // Limit this fallback to a scoreless start and the explicit Record whistle.
  if (!r.feed && m.status==="scheduled" && r.phase==="live" && !r.added &&
      r.minute>=1 && r.minute<=10 && r.home===0 && r.away===0 &&
      r.date===local.format(new Date(m.kickoff_at)).slice(0,10))
    r={...r,advance:{kickoff:Date.parse(m.kickoff_at),goals:[]}};
  else if (!r.feed || r.feed.kickoff!==Date.parse(m.kickoff_at) || !["live","halftime"].includes(r.phase)) return null;
  try {
    const sheet=await matchSheet(m,r,read);
    return sheet && verifyPeriod(m,r,now,sheet);
  } catch { return null; }
}

// The list of fixtures and even the game heading may trail a VAR decision.
// Only an explicit no-goal decision with the new score can override them.
export async function confirmedReversal(m:Fixture,r:Report,now:Date,decision:LiveBody["reversal"],
  url:string|null,read:(url:string)=>Promise<string>) {
  if (!decision || !m.is_clock_running || m.status!=="live" || !["live","halftime"].includes(r.phase)
      || r.feed?.kickoff!==Date.parse(m.kickoff_at) || r.feed.goals?.length!==r.home+r.away ||
      m.home_score==null || m.away_score==null || decision.stamp>now.getTime()+15000 ||
      now.getTime()-decision.stamp>8*60000 || decision.minute>r.minute+1 ||
      m.home_score-r.home!==(decision.side===0?1:0) || m.away_score-r.away!==(decision.side===1?1:0)) return null;
  const agrees=(s:string)=>{
    const line=/^Decisão do VAR:\s*Não Há Golo (.+?) (\d+)-(\d+) (.+?)\.?$/i.exec(s.trim());
    return !!line && key(line[1],line[4])===key(m.home,m.away) && +line[2]===r.home && +line[3]===r.away;
  };
  const checks=[matchSheet(m,r,read).then(sheet=>{
    if (sheet && verifyPeriod({...m,home_score:r.home,away_score:r.away},r,now,sheet) &&
      sheet.g.events.some(e=>e.eventPeriod===(decision.minute<=45?6:7) && e.eventType===52 &&
        e.minute===decision.minute && (e.extraTimeMinute??0)===decision.added &&
        (agrees(e.text??"") || e.teamId===(decision.side?sheet.g.awayTeam:sheet.g.homeTeam).id &&
          norm(e.text??"")==="o lance e revisto pelo var que anula o golo ao "+norm(decision.side?m.away:m.home))))
      return decision;
    throw Error("unconfirmed-review");
  })];
  if (url && /^https:\/\/vsports\.pt\/(?:vsports|liga)\/jogo\/i-liga\/[a-z0-9-]+\/\d+\/?$/.test(url))
    checks.push(read(url).then(html=>{
      const $=load(html), head=/^(.+?) (\d+)-(\d+) (.+)$/.exec($("title").first().text().trim());
      const stamp=decision.minute+(decision.added?"+"+decision.added:"")+"'";
      if (head && key(head[1],head[4])===key(m.home,m.away) &&
          $(".game-report").toArray().some(el=>$(el).find(".game-report__time").text()
            .replace(/\s/g,"").replace(/[’′]/g,"'").replace(/'\+/,"+")===stamp &&
            agrees($(el).find(".game-report__title").text()))) return decision;
      throw Error("unconfirmed-review");
    }));
  return Promise.any(checks).catch(()=>null);
}

// An explicit live score on VSPORTS can precede the daily scoreboard.
// Only advance one goal on a running clock, and only if a second match
// sheet reproduces every previous goal and identifies the new scorer.
// Do not attach the stale feed ID to a new result or reuse it for commentary.
export async function confirmedAdvance(m:Fixture,r:Report,board:{home:number;away:number;live:boolean},
  now:Date,read:(url:string)=>Promise<string>):Promise<Report|null> {
  const prior=r.feed?.goals;
  if (!board.live || m.status!=="live" || !m.is_clock_running || !r.feed || !prior || r.phase!=="live" ||
    r.feed.kickoff!==Date.parse(m.kickoff_at) || r.home!==m.home_score || r.away!==m.away_score ||
    prior.length!==r.home+r.away || board.home<r.home || board.away<r.away ||
    board.home+board.away!==prior.length+1) return null;
  try {
    const sheet=await matchSheet(m,board,read);
    if (!sheet) return null;
    const {g}=sheet;
    const first=r.minute<=45, period=first?6:7;
    const events=g.events.filter(e=>e.eventType===1);
    const previousEvents=prior.map(p=>scoringEvent(g,p,p.minute<=45?6:7));
    if (events.length!==prior.length+1 || previousEvents.some(e=>!e)) return null;
    const order=(x:Incident)=>x.minute*100+(x.extraTimeMinute??0);
    const last=events.sort((a,b)=>order(b)-order(a))[0];
    const previous=prior.at(-1), player=last?.goal?.playerName;
    if (!last || !player || !/^[\p{L}][\p{L}\p{M} .’'ʼ-]{0,69}$/u.test(player)
      || last.eventPeriod!==period || !Number.isInteger(last.minute) || last.minute<(first?1:46)
      || last.minute>(first?45:90) || last.minute<r.minute-2
      || (last.extraTimeMinute && (last.minute!==(first?45:90) || !Number.isInteger(last.extraTimeMinute) || last.extraTimeMinute<0))
      || previous && previous.minute*100+previous.added>=order(last)) return null;
    if (g.events.some(e=>e.eventPeriod===period && order(e)>=order(last) &&
      /\b(var|analise|revisao|fora de jogo|anulado|invalidado|penalti|autogolo)\b/.test(norm(e.text??"")))) return null;
    const same=previousEvents.findIndex(e=>e?.teamId===last.teamId && e?.playerId===last.playerId);
    const goal:Goal={player:prior[same]?.player??player,shirt:prior[same]?.shirt,
      side:board.home>r.home?"home":"away",minute:last.minute,added:last.extraTimeMinute??0,penalty:false};
    const updated:Report={home:board.home,away:board.away,phase:"live",date:r.date,minute:g.minutes,
      added:!!g.extraTimeMinutes,advance:{kickoff:r.feed.kickoff,goals:[...prior,goal]}};
    if (Math.abs(r.minute-g.minutes)>1 || !verifyPeriod(m,updated,now,sheet)) return null;
    return updated;
  } catch { return null; }
}
