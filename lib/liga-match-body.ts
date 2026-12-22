import {reading, openingShape, missedCrosses, evidenceAt, corroboratedDetail, cancelledHeader, offsideClip, type Action} from "./liga-match-reading";
import type {MatchNotes} from "./liga-match-sources";
import { bicycleKey, savedBicycle, goalTime } from "./liga-match-report";
import { intervalSummary, type BreakGoal, type Cancellation } from "./liga-match-interval";
import type { Fault, GoalEvidence } from "./liga-match-evidence";
import { key, type Fixture, type Report } from "./liga-match-automation";
import { matchBylines, officialVariants } from "./liga-match-names";
import { publicClub } from "./liga-match-copy";
import { normalizeAgendaTvText as norm } from "./matchday-agenda-tv-sync";

// Only facts leave the input parser. The source's sentences are never rendered.
type Team = { id?:string; displayName?:string };
type Side = { homeAway?:string; team?:Team; score?:string };
type Player = { position?:{name?:string}; jersey?:string; starter?:boolean; athlete?:{displayName?:string}; stats?:{name:string;value:number}[] };
type Play = {
  id?:string; type?:{type?:string}; text?:string; team?:Team; participants?:Player[];
  clock?:{displayValue?:string}; period?:{number?:number}; wallclock?:string;
};
type Feed = {
  header?:{ id?:string; season?:{year?:number}; league?:{slug?:string};
    competitions?:{id?:string; date?:string; commentaryAvailable?:boolean; competitors?:Side[];
      status?:{type?:{name?:string;completed?:boolean};displayClock?:string;period?:number}}[] };
  rosters?:{team?:Team;formation?:string;roster?:Player[]}[];
  boxscore?:{teams?:{team?:Team;statistics?:{name?:string;displayValue?:string}[]}[]};
  commentary?:{play?:Play; text?:string; time?:{displayValue?:string}}[];
};
type Fact = { id:string; sort:number; weight:number; text:string; title?:string; cancelled?:Cancellation };
type Chance = {id:string;side:number;sort:number;player:string;kind:string;detail:string;stamp:number;keeper:string|null;index:number};
export type LiveBody = { text:string; cursor:number; sources:string[]; title?:string; subtitle?:string;
  reversal?:{minute:number;added:number;side:number;stamp:number;title:string;subtitle:string};
  fault?: Fault; check?:GoalEvidence; volleys?:number[] };
const numeric = (id?:string) => typeof id==="string" && /^\d{1,15}$/.test(id);
const validName = (s?:string):s is string => !!s && /^[\p{L}][\p{L}\p{M} .’'ʼ-]{0,64}$/u.test(s);
function clock(value?:string) {
  const match=/^(\d{1,2})['’′]?(?:\s*\+\s*(\d{1,2})['’′]?)?$/.exec(value??"");
  if (!match) return null;
  const minute=Number(match[1]), added=Number(match[2]??0);
  if (minute>90 || (added && minute!==45 && minute!==90)) return null;
  return {minute,added,sort:minute*100+added,when:minute===1?"no primeiro minuto"
    :"aos "+minute+(added?"+"+added:"")+" minutos"};
}
const who = (p?:Player) => p?.athlete?.displayName;
const nameKey = (name:string) => norm(name).replace(/\b(da|do|de|dos|das) /g,"");
function shot(text:string) {
  const how = /header/i.test(text) ? "cabeceamento" : /left footed/i.test(text) ? "remate de pé esquerdo"
    : /right footed/i.test(text) ? "remate de pé direito" : "remate";
  const where = /outside the box/i.test(text) ? " de fora da área" : /very close range/i.test(text) ? " à queima-roupa"
    : /left side of the six yard box/i.test(text) ? " do lado esquerdo da pequena área"
    : /right side of the six yard box/i.test(text) ? " do lado direito da pequena área"
    : /difficult angle on the left/i.test(text) ? " de ângulo apertado pela esquerda"
    : /difficult angle on the right/i.test(text) ? " de ângulo apertado pela direita"
    : /centre of the box/i.test(text) ? " no centro da área" : /right side of the box/i.test(text) ? " do lado direito da área"
    : /left side of the box/i.test(text) ? " do lado esquerdo da área" : "";
  return { how,where };
}

// The first edition often pairs a short event label with a detailed account.
// Only reconcile the two formats when player, side, minute and outcome agree.
function playText(p:Play, detail?:string) {
  if (!detail || !p.text || p.text===detail) return p.text===detail ? detail : null;
  const player=who(p.participants?.[0]), team=p.team?.displayName;
  const types:Record<string,[string,string]>={
    "shot-on-target":["Shot On Target","Attempt saved."],
    "shot-off-target":["Shot Off Target","Attempt missed."],
    "shot-blocked":["Shot Blocked","Attempt blocked."],
  };
  const k=p.type?.type, pair=k && Object.hasOwn(types,k) ? types[k] : null;
  if (!validName(player) || !team || !p.clock?.displayValue) return null;
  const subject=player+" ("+team+") ";
  const same=(line:string)=>{
    const actor=/^([^()]+) \(([^()]+)\) /.exec(line);
    return actor && nameKey(actor[1])===nameKey(player) && key(actor[2],"")===key(team,"");
  };
  if (k==="yellow-card" && p.text===subject+"Yellow Card at "+p.clock.displayValue &&
      same(detail) && / is shown the yellow card\b/.test(detail)) return detail;
  if (k==="var---referee-decision-cancelled" && p.text===subject+"VAR - Referee decision cancelled at "+p.clock.displayValue
      && /^VAR Decision: No Goal /.test(detail)) return detail;
  if (k==="goal" && p.text===subject+"Goal at "+p.clock.displayValue && /^Goal! /.test(detail)) return detail;
  if (k==="substitution" && p.text===subject+"Substitution at "+p.clock.displayValue) {
    const swap=/^Substitution, (.+?)\. (.+?) replaces (.+?)( because of an injury)?\.$/i.exec(detail);
    const off=who(p.participants?.[1]);
    if (swap && validName(off) && key(swap[1],"")===key(team,"") && nameKey(swap[2])===nameKey(player)
        && nameKey(swap[3])===nameKey(off)) return detail;
  }
  if (!pair) return null;
  return p.text===subject+pair[0]+" at "+p.clock.displayValue && detail.startsWith(pair[1]+" ") && same(detail.slice(pair[1].length+1))
    ? detail : null;
}

function shotContext(text:string, provider:string|null) {
  const pass=provider && (nameKey(text)+" ").includes("assisted by "+nameKey(provider)+" ") ? provider : null;
  if (pass && /with a cross/i.test(text)) return "Na sequência de um cruzamento de "+pass+", ";
  if (pass && /with a through ball/i.test(text)) return "Após um passe em profundidade de "+pass+", ";
  if (/following a corner/i.test(text)) return "Na sequência de um canto, ";
  if (/following a fast break/i.test(text)) return "Em contra-ataque, ";
  if (/from a free kick/i.test(text)) return "De livre direto, ";
  if (/following a set piece/i.test(text)) return "Na sequência de uma bola parada, ";
  return pass ? "Após um passe de "+pass+", " : "";
}

function selection(facts:Fact[]) {
  // Rebuild every identified action from the complete feed, including
  // corrections. The narrative above it can change without pruning history.
  return facts.sort((a,b)=>b.sort-a.sort || b.weight-a.weight);
}

export function matchBody(m:Fixture,r:Report,raw:string,now:Date,fault=m.coverage?.bodyFault,bicycles?:ReadonlySet<number>,notes:MatchNotes=[]):LiveBody|null {
  if (r.phase==="finished") return null;
  try { return compose(m,r,JSON.parse(raw) as Feed,now,fault,bicycles,notes); }
  catch { return null; }
}

// Rebuild the account from the final edition. A live cache, an incomplete
// scoring sequence or another fixture must never replace the basic report.
export function finalAccount(m:Fixture,r:Report,raw:string,now:Date,notes:MatchNotes=[]) {
  const f=r.finalFeed;
  if (r.phase!=="finished" || !f || !f.goals || f.event!==m.coverage?.bodySource ||
      m.coverage.bodyBlocked || m.coverage.bodyIntroUntil || m.coverage.linked ||
      f.goals.length!==r.home+r.away || f.goals.filter(x=>x.side==="home").length!==r.home) return;
  try { return compose(m,r,JSON.parse(raw) as Feed,now,undefined,undefined,notes)?.text; }
  catch { return; }
}

function compose(m:Fixture,r:Report,data:Feed,now:Date,confirmed?:Fault,bicycles?:ReadonlySet<number>,notes:MatchNotes=[]):LiveBody|null {
  const closing=r.phase==="finished";
  const f=closing?r.finalFeed:r.feed, header=data.header, c=header?.competitions?.[0];
  const start=Date.parse(m.kickoff_at), age=(now.getTime()-start)/60000;
  if (!f || !numeric(f.event) || !Number.isFinite(age) || age<0 || age>300 || f.kickoff!==start
    || (m.status!=="live" && m.status!=="halftime") || (!closing && r.phase!==m.status)
    || (m.status==="live" && !m.is_clock_running) || (!closing && (m.home_score!==r.home || m.away_score!==r.away))
    || header?.league?.slug!=="por.1" || header.season?.year!==Number(m.season.slice(0,4))
    || header.id!==f.event || header.competitions?.length!==1 || c?.id!==f.event
    || Date.parse(c.date??"")!==start || c.competitors?.length!==2
    || c.commentaryAvailable!==true || !Array.isArray(data.commentary) || data.commentary.length>1500
    || (m.coverage?.bodySource && m.coverage.bodySource!==f.event)) return null;
  const teams=["home","away"].map(side=>c.competitors!.find(x=>x.homeAway===side));
  const ids=[f.home,f.away], clubs=[publicClub(m.home),publicClub(m.away)];
  if (ids[0]===ids[1] || !teams.every((t,i)=>t?.team?.id===ids[i] && t.team.displayName
    && t.score===String(i?r.away:r.home)) ||
    key(teams[0]!.team!.displayName!,teams[1]!.team!.displayName!)!==key(m.home,m.away)) return null;
  const state=c.status?.type?.name, part=closing?2:c.status?.period;
  const half=!closing && m.status==="halftime", minute=closing?90:half?45:clock(c.status?.displayClock)?.minute;
  if (!minute || minute>age+3 || Math.abs(minute-r.minute)>2
    || (closing ? state!=="STATUS_FULL_TIME" || c.status?.type?.completed!==true
      : half ? !["STATUS_HALFTIME","STATUS_HALF_TIME"].includes(state??"")
      : !((part===1 && minute<=45 && (state==="STATUS_FIRST_HALF" || state==="STATUS_IN_PROGRESS"))
        || (part===2 && minute>=45 && (state==="STATUS_SECOND_HALF" || state==="STATUS_IN_PROGRESS"))))) return null;
  const cursor=half?14599:(part! * 10000 + minute*100);
  if (cursor<(m.coverage?.bodyCursor??0)) return null;

  const sheets=ids.map(id=>data.rosters?.find(t=>t.team?.id===id)?.roster??[]);
  const rosters=sheets.map(roster=>roster.map(who).filter(validName));
  const aliases=officialVariants(m,sheets);
  const member=(i:number,name?:string)=>{
    if (!validName(name)) return null;
    const matches=rosters[i].filter(n=>nameKey(n)===nameKey(name));
    if(matches.length) return matches.length===1 ? matches[0] : null;
    const alias=aliases[i](name);
    return alias && rosters[i].filter(n=>n===alias).length===1 ? alias : null;
  };
  const stats=ids.map(id=>{
    const values=data.boxscore?.teams?.find(t=>t.team?.id===id)?.statistics;
    const get=(k:string)=>{
      const v=values?.find(s=>s.name===k)?.displayValue;
      return v && /^\d{1,2}$/.test(v) ? Number(v) : null;
    };
    const possession=Number(values?.find(s=>s.name==="possessionPct")?.displayValue);
    const passes=(k:string)=>{
      const v=values?.find(s=>s.name===k)?.displayValue;
      return v && /^\d{1,4}$/.test(v)?Number(v):null;
    };
    return {passes:passes("totalPasses"),accurate:passes("accuratePasses"),shots:get("totalShots"),on:get("shotsOnTarget"),reds:get("redCards"),yellows:get("yellowCards"),possession};
  });
  const carryingFirstHalf=!closing && part===2 && !!f.goals?.length && f.goals.every(g=>g.minute<=45);
  const reviewHalf=half || carryingFirstHalf;
  const recap=new Map<number,BreakGoal>();
  const saves=new Map<string,{keeper:string;player:string;where:string;minute:number;side:number}>();
  const facts:Fact[]=[], seen=new Set<string>(), goals=new Set<number>();
  const intro=m.coverage?.bodyIntroUntil??0;
  let fault:Fault|undefined, check:GoalEvidence|undefined;
  const volleys:number[]=[], techniques:string[]=[];
  const actions:Action[]=[];
  const attempts:Chance[]=[], combined=new Map<string,string[]>();
  const penaltyFouls=new Map<string,{sort:number;side:number;offender:string;victim?:string}>();
  let heading:Pick<LiveBody,"title"|"subtitle">={};
  let reversal:LiveBody["reversal"];
  for (const [index,row] of data.commentary.entries()) {
    const p=row.play, kind=p?.type?.type, text=p && playText(p,row.text), id=p?.id;
    if (!p || !kind || !text || !id || !numeric(id) || !p.team?.displayName
        || ![1,2].includes(p.period?.number??0) || row.time?.displayValue!==p.clock?.displayValue) continue;
    const time=clock(p.clock?.displayValue);
    const stamp=Date.parse(p.wallclock??"");
    if (!time?.minute || (p.period?.number===1 ? time.minute>45 : half || part!==2 || time.minute<45)
        || time.minute>minute+1 || time.minute+time.added>age+3
        || (p.wallclock && (!Number.isFinite(stamp) || stamp<start-180000 || stamp>now.getTime()+60000))) continue;
    const team=p.team.displayName;
    const i=clubs.findIndex(club=>key(club,club)===key(team,team));
    if (i<0 || (p.team.id && p.team.id!==ids[i]) || seen.has(id)) continue;
    const club=clubs[i], player=member(i,who(p.participants?.[0]));
    const subject=text.split(/Assisted by| is saved| replaces /i)[0];
    const explicit=/^Attempt (?:blocked|missed|saved)\. ([^()]{1,65}) \(([^()]{1,65})\) /i.exec(text);
    const injury=/^Delay in match because of an injury ([^()]{1,65}) \(([^()]{1,65})\)\.?$/i.exec(text);
    const named=player && ((" "+nameKey(subject)+" ").includes(" "+nameKey(player)+" ") ||
      (explicit && key(explicit[2],"")===key(team,"") && member(i,explicit[1])===player)) ? player :
      !player && kind==="start-delay" && injury && key(injury[2],"")===key(team,"") ? member(i,injury[1]) : null;
    const sort=p.period!.number!*10000+time.sort;
    if (sort<=intro && !reviewHalf) continue;
    const lower=text.toLowerCase(), {when}=time;
    const add=(weight:number,copy:string,title?:string,cancelled?:Cancellation)=>{
      if (sort<=intro || facts.some(x=>x.text===copy)) return;
      seen.add(id);
      facts.push({id,sort,weight,text:copy,title,cancelled});
    };
    const {how,where}=shot(text);
    const second=member(i,who(p.participants?.[1]));
    const notesHere=named?evidenceAt(notes,time.minute,time.added,named):[];
    const attempt={sort,side:i,player:named??"",outside:/outside the box/i.test(text),box:/centre of the box|side of the box|six yard box|very close range/i.test(text)};
    const setup=shotContext(text,second===named?null:second);
    const action=how==="cabeceamento"?"cabeceou":how.replace("remate","rematou");
    const timed=when.charAt(0).toUpperCase()+when.slice(1)+", ";
    const introShot=timed+(setup?setup.charAt(0).toLowerCase()+setup.slice(1):"")+named+" "+action+where;
    if (named && ((kind==="shot-off-target" && /^Attempt missed\./.test(text))
        || (kind==="shot-on-target" && /^Attempt saved\./.test(text)))) {
      const keeper=member(1-i,/\bby ([^()]{1,65}) \([^)]+\)/i.exec(text.split("Assisted by")[0])?.[1]);
      attempts.push({id,side:i,sort,player:named,kind,detail:how,stamp,keeper,index});
    }
    if (kind==="foul" && player) {
      // The offence and the player fouled are separate commentary rows.
      // Both point to the same play, whose text describes the victim.
      const won=/^Penalty ([^.]+)\. (.+) draws a foul in the penalty area\./i.exec(text);
      const victim=member(1-i,who(p.participants?.[1]));
      if (won && victim && nameKey(won[2])===nameKey(victim) && key(won[1],team)===key(clubs[1-i],club)) {
        const offence=data.commentary.find(x=>x.play?.id===id && x.play?.wallclock===p.wallclock
          && x.time?.displayValue===row.time?.displayValue && x.play?.team?.displayName===team
          && x.play?.type?.type==="foul" && who(x.play.participants?.[0])===player
          && /^Penalty conceded by .+ after a foul in the penalty area\./i.test(x.text??"")
          && nameKey(x.text??"").startsWith("penalty conceded by "+nameKey(player)+" "));
        if (offence) penaltyFouls.set(id,{sort,side:i,offender:player,victim});
      }
    }
    const volley=kind==="goal---volley";
    const openGoal=/^goal(?:-+[a-z]+)*$/.test(kind)
      && !/(cancel|disallow|overturn|offside|annul|denied|own|miss|review|penalty|no-goal)/.test(kind);
    if (openGoal || kind==="penalty---scored") {
      // A ball in the net or a VAR check is insufficient. Reconstruct the
      // confirmed score from the daily feed, then match this specific goal.
      const idx=f.goals?.findIndex(g=>g.side===(i?"away":"home") && g.minute===time.minute
        && g.added===time.added && g.penalty===(kind==="penalty---scored")
        && named && nameKey(g.player)===nameKey(named))??-1;
      if (idx<0 || !f.goals || !named || goals.has(idx) || !/^Goal!/i.test(text)
        || /disallowed|overturned|cancelled/i.test(text)) continue;
      const home=f.goals.slice(0,idx+1).filter(g=>g.side==="home").length, away=idx+1-home;
      // In the abbreviated edition the competition uses e.g. FC Famalicao
      // in one field and Famalicão in the other. Check the score at this
      // event, in home/away order, before accepting any descriptive detail.
      if (p.text!==text || closing) {
        const claim=/^Goal! (.{1,60}?) (\d{1,2}), (.{1,60}?) (\d{1,2})\. ([^()]{1,70}) \(([^()]{1,60})\) /.exec(text);
        if (!claim || key(claim[1],claim[3])!==key(m.home,m.away) || Number(claim[2])!==home || Number(claim[4])!==away ||
          nameKey(claim[5])!==nameKey(named) || key(claim[6],club)!==key(club,club) ||
          /own goal|no goal|not awarded|ruled out|offside/i.test(text) ||
          (kind!=="penalty---scored" && /penalty/i.test(text))) continue;
      }
      goals.add(idx);
      actions.push({...attempt,goal:true,on:true,box:attempt.box || kind==="penalty---scored"});
      // The provider sometimes downgrades a volley to a generic footed goal.
      // A cross is a reason to check the match sheet, never proof of technique.
      const directKick=!f.goals[idx].penalty && /from a free kick/i.test(text)
        && (kind==="goal---free-kick" || f.goals[idx].freeKick===true || kind==="goal");
      const footed=!directKick && kind==="goal" && /footed shot/i.test(text) && !/header/i.test(text);
      const candidate=volley || (footed && /with a cross\b/i.test(text));
      const bicycle=!!((candidate && bicycles?.has(idx)) ||
        ((volley || footed) && savedBicycle(m,f.goals[idx],idx)));
      if (bicycle) techniques.push(bicycleKey(m,f.goals[idx],idx));
      else if (candidate && (volley || reviewHalf || minute-time.minute<=5)) volleys.push(idx);
      const personal=f.goals.slice(0,idx+1).filter(g=>g.side===f.goals![idx].side && nameKey(g.player)===nameKey(named) &&
        (!g.shirt || !f.goals![idx].shirt || g.shirt===f.goals![idx].shirt));
      const count=personal.length;
      const latest=idx===f.goals.length-1, level=home===away;
      const fromPenalty=kind==="penalty---scored";
      const fouls=fromPenalty?[...penaltyFouls].filter(([,v])=>v.side===1-i && v.victim &&
        v.sort<=sort && v.sort>=sort-600):[];
      const incident=fouls.length===1 ? fouls[0][1] : null;
      if (incident) combined.set(id,[fouls[0][0]]);
      const backInFront=idx>=2 && (i?away-home:home-away)===1 &&
        f.goals.slice(0,idx).some((_,n)=>{
          const previous=f.goals!.slice(0,n+1);
          return previous.filter(g=>g.side===(i?"home":"away")).length*2>previous.length;
        });
      const lead=(i?away-home:home-away);
      const action=idx===0?"abriu o marcador":level?"fez o empate ("+home+"-"+away+")"
        :lead<0?"reduziu para "+home+"-"+away:"fez o "+home+"-"+away;
      const start=directKick?"":/following a corner/i.test(text)?"na sequência de um canto"
        :/following a fast break/i.test(text)?"num contra-ataque"
        :/from a free kick/i.test(text)?"de livre direto"
        :/following a set piece/i.test(text)?"na sequência de uma bola parada":"";
      const finish=fromPenalty?"de penálti":directKick?"de livre direto":bicycle?"com um pontapé de bicicleta"+where:
        volley?"com um remate de primeira"+where:/header|footed shot/i.test(text)?"com um "+how+where:"";
      const detail=[finish,start].filter(Boolean).join(", ");
      const assistant=member(i,who(p.participants?.[1]));
      // Provisional assists change. Require the play, the individual statistic
      // and a settling period. Re-evaluate the attribution on later editions.
      const credited=assistant && assistant!==named && (minute-time.minute>=4 || half || closing)
        && sheets[i].find(x=>who(x)===assistant)?.stats?.some(s=>s.name==="goalAssists" && s.value>0)
        && (nameKey(text)+" ").includes("assisted by "+nameKey(assistant)+" ")
        ? assistant.replace(/ (Da|De|Do|Dos|Das) /g,s=>s.toLowerCase()) : null;
      const cross=credited && /with a cross\b/i.test(text) ? credited : null;
      const assist=cross?" "+cross+" fez o cruzamento.":credited?" "+credited+" fez a assistência.":"";
      const mistake=confirmed?.id===id && member(1-i,confirmed.name);
      const previous=attempts.filter(x=>x.side===i && x.sort===sort);
      const save=previous.at(-1);
      const rebound=!fromPenalty && !mistake && !bicycle && save && save.kind==="shot-on-target"
        && save.index+1===index && stamp>save.stamp && stamp-save.stamp<=6000
        && /very close range/.test(lower) && !/assisted by/i.test(text);
      const follow=rebound ? timed+named+" fez o "+home+"-"+away+" na recarga, depois de "+
        (save.keeper??"o guarda-redes do "+clubs[1-i])+" defender "+(save.player===named?"o primeiro remate":"o remate de "+save.player)+"." : "";
      if (reviewHalf) {
        const way=directKick?"de livre direto":rebound?"na recarga":bicycle?"de bicicleta":volley?"de primeira":fromPenalty?"de penálti":mistake?"após erro de "+mistake.split(" ").at(-1):
          cross && how==="cabeceamento"?"de cabeça":
          start?start.replace("na sequência de um canto","após um canto"):how==="cabeceamento"?"de cabeça":
          where?where.trim():how.includes("pé")?how.slice(7):"";
        const provider=credited && !mistake && !rebound && !directKick && !fromPenalty ? credited : undefined;
        recap.set(idx,{...f.goals[idx],way,assist:provider,cross:!!cross});
        if (sort<=intro) continue;
      }
      if (mistake) fault={id,name:mistake};
      else if (latest && !fault && !time.added && minute-time.minute<=5)
        check={id,minute:time.minute,player:named,opponents:rosters[1-i]};
      const setup=mistake?"Após um erro de "+mistake+", ":"";
      let line=setup+named+" "+action+" para o "+club+" "+when+(detail?", "+detail:"")+"."+assist;
      const corner=/bottom right corner/i.test(text)?"junto ao poste direito":/bottom left corner/i.test(text)?"junto ao poste esquerdo":
        /top right corner/i.test(text)?"ao ângulo superior direito":/top left corner/i.test(text)?"ao ângulo superior esquerdo":"";
      const longShot=footed && where===" de fora da área" && corner.startsWith("ao ângulo")
        && !mistake && !incident && !rebound && !bicycle && !start;
      if (longShot) {
        line=timed+named+(credited?" recebeu de "+credited+" e":"")+" fez o "+home+"-"+away+
          " com um remate de fora da área "+corner+".";
      }
      if (directKick) {
        const foot=/right footed/i.test(text)?" de pé direito":/left footed/i.test(text)?" de pé esquerdo":"";
        line=timed+named+" fez o "+home+"-"+away+" de livre direto"+(foot || corner ? ", com um remate"+foot+(corner?" "+corner:""):"")+".";
      }
      if (bicycle && cross && !mistake) {
        line=timed+cross+" cruzou e "+named+" marcou de bicicleta"+where+". Foi o "+home+"-"+away+" para o "+club+".";
      }
      if (incident) {
        line=incident.offender+" fez falta sobre "+incident.victim+" na área. "+timed+named+
          " converteu o penálti"+(how.includes("pé")?" "+how.slice(7):"")+
          (backInFront?" e completou a reviravolta do "+club+" ("+home+"-"+away+")":" e fez o "+home+"-"+away)+".";
      }
      if (rebound) {
        line=follow;
        combined.set(id,[save.id]);
      }
      // A late assist is official only after the statistical check above.
      // A confirmed pass or direction of play is useful before then.
      const linked=assistant && assistant!==named && (nameKey(text)+" ").includes("assisted by "+nameKey(assistant)+" ") &&
        notesHere.some(x=>(" "+x.text+" ").includes(" "+norm(assistant)+" ") && /\b(passe|lanca|lancou|desmarca|assistencia|cruzamento)\b/.test(x.text));
      const fromRight=start==="num contra-ataque" && notesHere.some(x=>/\b(na|pela|da) direita\b/.test(x.text) && /\b(desmarcar|desmarca|arranca|flanco)\b/.test(x.text));
      let move="";
      if (!rebound && !bicycle && !mistake && !incident && !fromPenalty && !directKick && !longShot) {
        if (linked && assistant && !cross && !start) {
          const short=norm(named).split(" ").at(-1)!;
          const unique=short.length>=4 && rosters[i].filter(p=>norm(p).split(" ").at(-1)===short).length===1;
          const run=unique && notes.some(n=>n.minute===time.minute && n.added===time.added &&
            ["aparece","apareceu","entrou"].some(verb=>["antes de servir","e serviu"].some(pass=>
              (" "+n.text+" ").includes(" "+norm(assistant)+" "+verb+" nas costas da defesa "+pass+" "+short+" "))));
          const crossed=notesHere.some(n=>n.source==="vsports" && n.text.includes(norm(assistant)+
            " que cruza para a area onde surge "+norm(named)+" a rematar "));
          move=timed+assistant+(run?" apareceu nas costas da defesa e serviu ":crossed?" cruzou para ":" passou a ")+named+
            ", que fez o "+home+"-"+away+(detail?" "+detail:"")+".";
        }
        // A generic shooting zone can span both sides of the box. Prefer
        // the confirmed pass and finish when both accounts describe a break.
        if (linked && assistant && footed && start==="num contra-ataque" &&
            notesHere.some(n=>n.source==="vsports" && [""," em zona frontal"," pela direita"," pela esquerda"].some(path=>
              (" "+n.text+" ").includes(" "+norm(assistant)+" conduz o contra ataque"+path+" e assiste "+norm(named)+" ")))) {
          move=timed+assistant+" conduziu o contra-ataque e serviu "+named+", que fez o "+home+"-"+away+" com um "+how+".";
        }
        if (linked && !credited && !move) line+=" O passe foi de "+assistant+".";
        if (move) line=move;
        if (fromRight && /bottom (left|right) corner/i.test(text))
          line+=" O ataque passou pela direita e a bola entrou rasteira, "+corner+".";
        else if (corner && !cross) line+=" A bola entrou "+corner+".";
      }
      if (incident && /bottom (left|right) corner/i.test(text) && notesHere.some(x=>/bola para um lado|enganou|engana/.test(x.text)))
        line+=" A bola entrou rasteira, "+corner+", com o guarda-redes batido para o outro lado.";
      const past=count===3 ? " Já tinha marcado "+goalTime(personal[0]).replace(" minutos","")+" e "+
        goalTime(personal[1])+(personal[1].freeKick?", de livre direto.":".") : "";
      if (past) line+=past;
      add(5,line);
      if (latest && !half) {
        const verb=level?"empata para o "+club:lead===1?(idx>0 && !backInFront?"volta a pôr":"põe")+" o "+club+" em vantagem":
          lead>1?"amplia a vantagem do "+club:"reduz a desvantagem do "+club;
        const title=longShot ? named+" acerta no ângulo e "+(backInFront?"completa a reviravolta do "+club:verb):
          directKick ? named+(count===2?" bisa":count===3?" faz o terceiro golo":" marca")+" de livre direto"+
          (level?" e empata o jogo":lead<0?" e reduz para "+home+"-"+away:lead===1?" e adianta o "+club:""):
          bicycle ? named+(count===2?" bisa":count===3?" faz o terceiro golo":" marca")+" de bicicleta":
          count===3 ? named+" marca pela terceira vez e "+verb :
          count===2 && lead===1 && !backInFront && !mistake ? named+" bisa e volta a pôr o "+club+" em vantagem":
          backInFront ? named+" completa a reviravolta do "+club : named+(mistake?" aproveita erro de "+mistake+" e ":" ")+verb;
        const sub=bicycle && cross ? timed+"após cruzamento de "+cross+", "+named+" fez o "+home+"-"+away+
          " com um pontapé de bicicleta"+where+"." : timed+named+" fez o "+home+"-"+away+
          (detail?", "+detail:"")+"."+assist;
        heading={title,subtitle:(directKick || longShot)?line:follow || move || (incident?incident.offender+" fez falta sobre "+incident.victim+" na área. "+
          named+" converteu o penálti "+when+" e fez o "+home+"-"+away+".":sub)+past};
      }
    } else if (kind==="shot-hit-woodwork" && /hits (?:the )?(?:(?:left|right) post|bar|crossbar)/i.test(text)) {
      const target=/post/i.test(text)?"no poste":"na barra";
      if (named) actions.push(attempt);
      add(3,named ? named+" acertou "+target+" "+when+", num "+how+where+"."
        : "O "+club+" acertou "+target+" "+when+".",(named??club)+" acerta "+target+" frente ao "+clubs[1-i]);
    } else if ((kind==="shot-on-target" || kind==="shot-blocked") && /^Attempt saved\./i.test(text) && named) {
      const keeper=member(1-i,/\bby ([^()]{1,65}) \([^)]+\)/i.exec(text.split("Assisted by")[0])?.[1]);
      if (kind==="shot-blocked" && !(keeper && / is saved\b/i.test(text))) continue;
      actions.push({...attempt,save:true,on:true,keeper:keeper??undefined});
      if (keeper && !time.added && !setup && how==="remate") saves.set(id,{keeper,player:named,where,minute:time.minute,side:i});
      const finish=/bottom (?:left|right) corner/i.test(text)?" junto ao poste":/top (?:left|right) corner/i.test(text)?" no ângulo":"";
      const title=keeper?keeper+" trava "+(how==="cabeceamento"?"cabeceamento":"remate")+" de "+named
        :named+" obriga o guarda-redes do "+clubs[1-i]+" a defender";
      const cornerSave=notesHere.some(x=>/desviou para canto|desviou a bola para canto|defendeu para canto/.test(x.text));
      const quality=corroboratedDetail(notesHere,/grande defesa|defesa (espetacular|estrondosa)|defendeu com qualidade|excelente defesa/);
      const stop=quality?" fez uma grande defesa":" defendeu";
      add(2,introShot+", mas "+(keeper??"o guarda-redes do "+clubs[1-i])+stop+finish+
        (cornerSave?" e desviou a bola para canto.":"."),title);
    } else if (kind==="shot-off-target" && named && /^Attempt missed\./i.test(text)) {
      actions.push(attempt);
      const close=/very close range|just a bit too high|close, but misses|just wide/i.test(text);
      const result=/high and wide/i.test(text)?"alta e ao lado":/too high|over the bar/i.test(text)?"por cima da barra"
        :/to the (?:left|right)/i.test(text) && close?"junto ao poste":"ao lado";
      add(close?2:1,introShot+". A bola saiu "+result+".",
        close?named+" fica perto de marcar para o "+club:undefined);
    } else if (kind==="shot-blocked" && named && /^Attempt blocked\./i.test(text)) {
      actions.push({...attempt,blocked:true});
      add(1,introShot+", mas a bola foi intercetada.");
    } else if (kind==="start-delay" && named && /because of an injury/i.test(text)) {
      add(2,"O jogo foi interrompido "+when+" para prestar assistência a "+named+", do "+club+".");
    } else if (kind==="yellow-card" && named && (stats[i].yellows??0)>0 && /shown the yellow card/i.test(text)) {
      const fouls=data.commentary.filter(x=>{
        const q=x.play, delay=stamp-Date.parse(q?.wallclock??"");
        return q?.type?.type==="foul" && q.team?.displayName===team && q.period?.number===p.period?.number &&
          q.clock?.displayValue===p.clock?.displayValue && delay>=0 && delay<=45000 &&
          member(i,who(q.participants?.[0]))===named && / wins a free kick\b/.test(x.text??"") &&
          (x.text===q.text || nameKey(q.text??"").startsWith("foul by "+nameKey(named)+" "));
      });
      const victim=fouls.length===1 && member(1-i,who(fouls[0].play?.participants?.[1]));
      const target=victim && nameKey(fouls[0].text??"").startsWith(nameKey(victim)+" ")? " sobre "+victim:"";
      add(1,named+" viu o cartão amarelo "+when+(/for a bad foul/i.test(text)?", por falta"+target:"")+".");
    } else if (/^(red-card|second-yellow-card|yellow-red-card|second-yellow|yellow---red-card)$/.test(kind)
        && (stats[i].reds??0)>0 && /red card|second yellow/i.test(text)) {
      add(4,named ? named+" foi expulso "+when+(/second yellow/i.test(text)?", por acumulação de amarelos":"")+"."
        : "O "+club+" teve um jogador expulso "+when+".",named?named+" é expulso frente ao "+clubs[1-i]:undefined);
    } else if (/^penalty-+(saved|missed|hit-woodwork|off-target)$/.test(kind)
        && /penalty (?:saved|missed)|fails to capitalise|misses (?:a |the )?penalty/i.test(text)) {
      add(4,(named??"O "+club)+" falhou um penálti "+when+(/saved/i.test(text)?". O guarda-redes do "+clubs[1-i]+" defendeu.":"."),(named??club)+" falha penálti frente ao "+clubs[1-i]);
    } else if (kind==="substitution" && /^Substitution,/i.test(text)) {
      const off=member(i,who(p.participants?.[1]));
      const change=/^Substitution, (.+?)\. (.+?) replaces (.+?)(?: because of an injury)?\.$/i.exec(text);
      if (named && off && named!==off && change && key(change[1],"")===key(team,"") &&
          member(i,change[2])===named && member(i,change[3])===off) {
        actions.push({sort,side:i,player:named,entry:true});
        if (/because of an injury/i.test(text))
          add(3,off+" saiu lesionado "+when+". "+named+" entrou para o seu lugar no "+club+".");
        else add(1,"O "+club+" trocou "+off+" por "+named+" "+when+".");
      }
    } else if (kind.startsWith("var-") && /^VAR Decision:/i.test(text)) {
      if (/\b(no goal|goal disallowed)\b/.test(lower)) {
        const score=/^VAR Decision: No Goal (.+?) (\d+)-(\d+) (.+?)\.?$/.exec(text);
        const samePlay=(x:NonNullable<Feed["commentary"]>[number],type:string)=>{
          const q=x.play;
          return !!player && q?.type?.type===type && q.team?.displayName===team && q.period?.number===p.period?.number &&
            x.time?.displayValue===q.clock?.displayValue && member(i,who(q.participants?.[0]))===player;
        };
        const past=data.commentary.filter(x=>{
          const delta=stamp-Date.parse(x.play?.wallclock??"");
          return samePlay(x,"deleted-after-review") && delta>=0 && delta<12*60000 &&
            nameKey(x.text??"").startsWith("goal overturned by var "+nameKey(player!)+" ");
        });
        const goal=past.length===1?past[0].play:null;
        const moment=clock(goal?.clock?.displayValue);
        const at=Date.parse(goal?.wallclock??"");
        const scorer=moment && moment.sort<=time.sort ? player:null;
        // A historical review has to reproduce the score at that point,
        // which need not be the score now. Exclude ambiguous same-minute goals.
        const before=f.goals?.filter(g=>g.minute*100+g.added<time.sort)??[];
        const sameResult=score && key(score[1],score[4])===key(m.home,m.away) &&
          before.length===Number(score[2])+Number(score[3]) && before.filter(g=>g.side==="home").length===Number(score[2]) &&
          !f.goals?.some(g=>g.minute*100+g.added===time.sort);
        if (closing && (!scorer || !sameResult || kind!=="var---referee-decision-cancelled")) continue;
        const hand=scorer && data.commentary.some(x=>{
          const delta=at-Date.parse(x.play?.wallclock??"");
          return samePlay(x,"handball") && x.time?.displayValue===goal?.clock?.displayValue &&
            delta>=0 && delta<=5000 && nameKey(x.text??"").startsWith("handball by "+nameKey(scorer)+" ");
        });
        const shots=attempts.filter(x=>x.side===i && x.kind==="shot-on-target" && x.keeper && x.player!==scorer &&
          moment && x.sort===p.period!.number!*10000+moment.sort && at>x.stamp && at-x.stamp<=6000);
        const stop=shots.length===1?shots[0]:null;
        // A withdrawn scorer is not a reliable byline. A save seconds
        // before the handball alone does not establish a rebound.
        let title="Golo do "+club+" anulado"+(hand?" por mão de "+scorer:" após intervenção do VAR");
        let finish=stop && moment ? stop.keeper+" defendeu o remate de "+stop.player+" "+moment.when+". ":"";
        let reason=hand?"A bola tocou na mão de "+scorer+" antes de entrar"+(!stop && moment?", "+moment.when:"")+". ":"";
        const clips=moment ? notes.filter(x=>x.source==="vsports" && x.minute===moment.minute && x.added===moment.added && x.cancelledPlay)
          .map(x=>x.cancelledPlay!) : [];
        if (hand && scorer && moment && stop?.keeper) {
          const detail=clips.length===1?clips[0]:"";
          const surname=(s:string)=>norm(s).split(" ").at(-1)!;
          const unique=(side:number,last:string)=>rosters[side].filter(n=>surname(n)===last && last.length>=4);
          const play=/\ba bola sobra na (direita|esquerda) para ([a-z]+) que cruza para a pequena area e ([a-z]+) acaba por desviar /.exec(detail);
          if (play && detail.startsWith("golo anulado ao "+norm(club)+" livre direto de "+surname(stop.player)+" ") &&
              detail.includes(" "+surname(stop.keeper)+" ") && detail.endsWith(" mao de "+norm(scorer)) &&
              unique(i,surname(stop.player)).length===1 && unique(i,play[2]).length===1 && unique(1-i,play[3]).length===1) {
            const cross=unique(i,play[2])[0], rival=unique(1-i,play[3])[0];
            finish=moment.when.charAt(0).toUpperCase()+moment.when.slice(1)+", "+stop.keeper+" defendeu um livre de "+stop.player+". "+
              cross+" recolheu a bola na "+play[1]+" e cruzou para a pequena área. ";
            reason="Na disputa com "+rival+", a bola tocou na mão de "+scorer+" antes de entrar. ";
          }
        }
        const provider=member(i,who(goal?.participants?.[1]));
        const foul=!hand && scorer && moment && cancelledHeader(notes,moment.minute,moment.added,club,scorer,
          rosters[i],rosters[1-i],provider);
        let subtitle=finish+reason+timed+"após intervenção do VAR, o árbitro anulou o golo do "+club+".";
        if (foul && moment) {
          title="Golo de "+scorer+" anulado por falta de "+foul.offender;
          subtitle=moment.when.charAt(0).toUpperCase()+moment.when.slice(1)+", "+scorer+
            " cabeceou para a baliza na sequência de um livre"+(foul.provider?" de "+foul.provider:"")+
            ". Após a revisão do VAR, o árbitro anulou o golo do "+club+" por falta de "+foul.offender+" sobre "+foul.victim+".";
        } else if (!hand && scorer && moment && goal && sameResult) {
          // The participant on an offside can be the passer. The full
          // description must name the receiver who had the goal withdrawn.
          const flags=data.commentary.filter(x=>{
            const q=x.play, delta=at-Date.parse(q?.wallclock??"");
            return q?.type?.type==="offside" && q.team?.displayName===team &&
              q.period?.number===p.period?.number && q.clock?.displayValue===goal.clock?.displayValue &&
              delta>=0 && delta<=5000;
          });
          const flag=flags[0], q=flag?.play;
          const actor=member(i,who(q?.participants?.[0]));
          const detail=/^Offside, (.+?)\. (.+?) is caught offside\.?$/i.exec(flag?.text??"");
          const confirmed=flags.length===1 && q && q.text===flag.text && flag.time?.displayValue===q.clock?.displayValue &&
            (!q.team?.id || q.team.id===ids[i]) && actor && (actor===scorer || actor===provider) &&
            detail && key(detail[1],"")===key(team,"") && member(i,detail[2])===scorer;
          const clip=offsideClip(clips,club,scorer);
          if (confirmed || (!flags.length && clip)) {
            title="Golo de "+scorer+" anulado por fora de jogo";
            const header=clip?.indexOf(" "+norm(scorer)+" cabeceia ")??-1;
            const wing=provider && provider!==scorer && clip && header>0 &&
              (["direita","esquerda"] as const).find(side=>clip.slice(0,header+1).includes(" "+norm(provider)+" cruza na "+side+" "));
            const atGoal=moment.when[0].toUpperCase()+moment.when.slice(1)+", ";
            const move=wing ? atGoal+provider+" cruzou da "+wing+" e "+scorer+" cabeceou para a baliza. " : "";
            const decision=move && time.sort===moment.sort ? "Após intervenção do VAR, " : timed+"após intervenção do VAR, ";
            subtitle=move+decision+"o árbitro anulou o golo "+(move?"do "+club:"de "+scorer)+" por fora de jogo.";
          }
        }
        add(4,subtitle,title,scorer && moment ? {side:i,minute:moment.minute,added:moment.added}:undefined);
        if (stop && scorer) combined.set(id,[stop.id]);
        if (scorer && kind==="var---referee-decision-cancelled" && score && key(score[1],score[4])===key(m.home,m.away) &&
            +score[2]===r.home && +score[3]===r.away && (!reversal || stamp>reversal.stamp))
          reversal={minute:time.minute,added:time.added,side:i,stamp,title,subtitle};
      }
      else if (/^VAR Decision: No Penalty\b/i.test(text)) add(3,"Após a revisão do lance "+when+", o árbitro decidiu que não havia penálti.");
      else if (/^VAR Decision: Penalty /i.test(text) && key(text.slice("VAR Decision: Penalty ".length),team)===key(club,club))
        add(3,"O árbitro assinalou penálti a favor do "+club+" "+when+", após intervenção do VAR.");
    }
  }

  // Do not replace an account with an incomplete revision of its goals.
  if (r.home+r.away>0 && (!f.goals || f.goals.length!==r.home+r.away
    || goals.size!==(reviewHalf?f.goals.length:f.goals.filter(g=>((g.minute>45?20000:10000)+g.minute*100+g.added)>intro).length))) return null;
  if (closing) {
    const plays=facts.filter(x=>x.weight===5 || x.cancelled).sort((a,b)=>a.sort-b.sort);
    if (!plays.length || plays.filter(x=>x.weight===5).length!==r.home+r.away) return null;
    const text=matchBylines(m,sheets)(plays.map(x=>x.text).join("\n\n"));
    return text.length<=5400 && !/[<>]/.test(text) ? {text,cursor,sources:plays.map(x=>x.id)} : null;
  }
  const used=new Set([...combined.values()].flat());
  const selected=selection(facts.filter(x=>!used.has(x.id)));
  const additions=missedCrosses(notes,sheets.map(s=>s.filter(x=>x.starter).map(who).filter(validName)),minute,actions)
    .filter(x=>x.sort>intro && !actions.some(a=>a.sort===x.sort && a.goal));
  const lines:string[]=[], sources=selected.flatMap(x=>[x.id,...(combined.get(x.id)??[])]);
  if (additions.length && (sources.length || m.coverage?.ready)) {
    for(const a of additions) selected.push({...a,id:"",weight:1});
    selected.sort((a,b)=>b.sort-a.sort || b.weight-a.weight);
    if (!sources.length) sources.push("shape");
  }
  for (let n=0;n<selected.length;n++) {
    const current=saves.get(selected[n].id), prior=saves.get(selected[n+1]?.id);
    if (current && prior && prior.keeper===current.keeper && prior.side===current.side
      && current.minute===prior.minute+1 && current.player!==prior.player) {
      lines.push(prior.keeper+" defendeu o remate de "+prior.player+prior.where+", aos "+prior.minute+
        " minutos. Um minuto depois, travou um remate de "+current.player+current.where+".");
      n++;
    } else lines.push(selected[n].text);
  }
  if (fault && !sources.includes(fault.id)) fault=undefined;
  const decisive=selected.find(x=>x.title && x.weight>=3) ?? selected.find(x=>x.title);
  if (!half && !r.home && !r.away && decisive) heading={title:decisive.title,subtitle:decisive.text};
  // Compare attempts, not just possession. Never emit a new version for a clock tick.
  if (!half) for (const i of [0,1]) {
    const {shots,on,possession}=stats[i], other=stats[1-i];
    if (shots===null || on===null || other.shots===null || other.on===null
      || shots<on || other.shots<other.on || on<(i?r.away:r.home) || other.on<(i?r.home:r.away)
      || shots>55 || other.shots>55 || minute<10 || (shots-other.shots<4 && other.shots>0)
      || on-other.on<2 || (intro && !lines.length && minute<20)) continue;
    const response=other.shots===0?"não rematou":other.on===0?"não acertou na baliza"
      : "fez "+other.shots+(other.shots===1?" remate":" remates")+", "+other.on+" à baliza";
    const more=other.possession>=55 && other.possession<=95 && Math.abs(possession+other.possession-100)<1;
    const attempts=shots===on ? "os "+shots+" remates do "+clubs[i]+" foram todos à baliza" :
      "o "+clubs[i]+" acertou na baliza em "+on+" dos "+shots+" remates";
    const balance=attempts.charAt(0).toUpperCase()+attempts.slice(1)+". O "+clubs[1-i]+(more?" teve mais bola, mas ":" ")+response+".";
    lines.push(balance);
    sources.push("shots");
  }
  // Once a previously one-sided game evens out there may be no qualifying
  // shot left. Keep the report accurate rather than leaving "no shots" up.
  if (!half && !lines.length && m.coverage?.hadShotBalance && !r.home && !r.away && stats.every(s=>s.shots!==null
    && s.on!==null && s.on<=s.shots && s.shots<=55) && stats.some(s=>(s.shots??0)>0)) {
    const compare=(i:number)=>clubs[i]+" fez "+stats[i].shots+(stats[i].shots===1?" remate":" remates")+
      ", "+(stats[i].on===0?"nenhum":stats[i].on)+" à baliza";
    lines.push("O "+compare(0)+". O "+compare(1)+".");
    sources.push("shots");
  }
  if (reviewHalf) {
    const goals=[...recap.entries()].sort(([i],[j])=>i-j).map(([,entry])=>entry);
    const summary=intervalSummary(clubs,[r.home,r.away],goals,stats,selected,!half);
    if (summary) {
      heading={title:summary.title,subtitle:summary.subtitle};
      if (half && summary.balance) {
        lines.unshift(summary.balance);
        sources.push("shots");
      }
    }
    if (half && lines.length) lines.unshift(r.home===r.away
      ? (r.home===0?"O intervalo chegou sem golos.":clubs[0]+" e "+clubs[1]+" chegaram ao intervalo empatados "+r.home+"-"+r.away+".")
      : "O "+clubs[r.home>r.away?0:1]+" chegou ao intervalo a vencer por "+Math.max(r.home,r.away)+"-"+Math.min(r.home,r.away)+".");
  }
  // An equal score is not a quiet game. After a goal, refresh the lead for
  // a new decisive incident. Keep the score, phase and the confirmed account.
  if (!half && (r.home || r.away)) {
    const goal=f.goals?.at(-1);
    const after=goal ? (goal.minute>45?20000:10000)+100*goal.minute+goal.added : 0;
    const play=selected.find(x=>x.title && x.sort>after && x.weight>=2 && x.weight<5 &&
      (!carryingFirstHalf || x.sort>=20000) && (x.weight>=3 || (x.sort-after>=500 && x.text.includes("defendeu"))));
    if (play && (play.weight>=3 || carryingFirstHalf)) {
      const current=r.home===r.away ? "O "+clubs[0]+" e o "+clubs[1]+" estão empatados "+r.home+"-"+r.away+"."
        : "O "+clubs[r.home>r.away?0:1]+" vence por "+Math.max(r.home,r.away)+"-"+Math.min(r.home,r.away)+".";
      heading={title:play.title,subtitle:play.text+" "+current};
    } else if (play && heading.subtitle && !heading.subtitle.includes(play.text) && heading.subtitle.length+play.text.length<220) {
      heading={...heading,subtitle:heading.subtitle+" "+play.text};
    }
  }
  if ((heading.title?.length??0)>145 || (heading.subtitle?.length??0)>320) heading={};
  if (!intro) {
    const overview=reading(clubs,stats,actions,[r.home,r.away],half,minute);
    if (overview) { lines.splice(half?1:0,0,overview); if (!sources.length) sources.push("shots"); }
    const start=notes.find(x=>x.opening)?.opening;
    if (start && (sources.length || m.coverage?.ready)) {
      lines.push(start);
      if(!sources.length) sources.push("shape");
    }
    const shape=openingShape(clubs,ids.map(id=>data.rosters?.find(t=>t.team?.id===id)));
    if (shape && (sources.length || m.coverage?.ready)) {
      lines.push(shape);
      if (!sources.length) sources.push("shape");
    }
  }
  const matchNames=matchBylines(m,sheets);
  return lines.length ? {text:matchNames(lines.join("\n\n")),cursor,sources:[...new Set([...techniques,...sources])],...(reversal?{reversal}:{}),
    ...(heading.title && heading.subtitle?{title:matchNames(heading.title),subtitle:matchNames(heading.subtitle)}:{}),
    ...(volleys.length?{volleys}:{}),...(fault?{fault}:{}),...(check?{check}:{})} : null;
}
