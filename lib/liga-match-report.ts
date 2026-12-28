import { createHash } from "node:crypto";
import type { Fixture, Report } from "./liga-match-automation";
import { scorerName } from "./liga-match-names";
import { publicClub } from "./liga-match-copy";

export type ScoringPlay = {
  type?: {id?:string;text?:string};
  scoringPlay?: boolean; scoreValue?: number; shootout?: boolean; ownGoal?: boolean;
  penaltyKick?: boolean; wallclock?: string; clock?: { displayValue?: string }; team?: { id?: string };
  athletesInvolved?: { displayName?: string; jersey?:string; team?:{id?:string} }[];
};
export type Goal = { side:"home"|"away"; scoredAt?:number; player:string; minute:number; added:number; penalty:boolean; shirt?:number; volley?:boolean; freeKick?:boolean };

// The same player can score twice. A correction to the match, player,
// time or score sequence must not inherit evidence from a different goal.
export function bicycleKey(m:Fixture,g:Goal,index:number) {
  return "bike:"+createHash("sha256").update(JSON.stringify([
    m.id,m.kickoff_at,index,g.side,g.player,g.minute,g.added,g.penalty
  ])).digest("hex");
}
export function savedBicycle(m:Fixture,g:Goal,index:number) {
  return !g.penalty && !g.freeKick && g.volley!==false && m.coverage?.techniques?.includes(bicycleKey(m,g,index));
}

// The result has already been checked against VSPORTS. Include names only
// when the complete chronological sequence reproduces both goal totals.
export function confirmedGoals(events: ScoringPlay[] | undefined, homeId: string | undefined,
  awayId: string | undefined, home: number, away: number) {
  if (!Array.isArray(events) || !homeId || !awayId || homeId === awayId) return undefined;
  const goals: Goal[] = [];
  let previous = 0;
  let hosts = 0;
  for (const e of events) {
    if (e?.scoringPlay !== true) continue;
    const player = e.athletesInvolved?.[0]?.displayName;
    const clock = /^([1-9]\d?)['’′]?(?:\s*\+\s*(\d{1,2})['’′]?)?$/.exec(e.clock?.displayValue ?? "");
    const side = e.team?.id === homeId ? "home" : e.team?.id === awayId ? "away" : null;
    if (!side || e.scoreValue !== 1 || e.shootout || e.ownGoal || !clock || typeof player !== "string"
      || !/^[\p{L}][\p{L}\p{M} .’'ʼ-]{0,69}$/u.test(player.trim())) return undefined;
    const minute = Number(clock[1]), added = Number(clock[2] ?? 0);
    const order = minute*100 + added;
    if (minute > 90 || (added && minute !== 45 && minute !== 90) || order <= previous) return undefined;
    previous = order;
    if (side === "home") hosts++;
    const participant=e.athletesInvolved?.[0];
    const shirt=participant?.team?.id===e.team?.id && /^[1-9]\d?$/.test(participant?.jersey??"") ? Number(participant?.jersey) : null;
    const scoredAt=Date.parse(e.wallclock??"");
    goals.push({ side,minute,added,...(Number.isFinite(scoredAt)?{scoredAt}:{}),...(shirt?{shirt}:{}),player:player.trim(),penalty:e.penaltyKick === true,
      ...(e.type?.id==="138" && e.type.text==="Goal - Free-kick" && !e.penaltyKick ? {freeKick:true} : {}),
      ...(e.type?.id==="173" && e.type.text==="Goal - Volley" && !e.penaltyKick ? {volley:true} : {}) });
  }
  return hosts === home && goals.length - hosts === away ? goals : undefined;
}

export const goalTime = (g:Pick<Goal,"minute"|"added">) => g.minute===1 ? "no primeiro minuto"
  : "aos "+g.minute+(g.added?"+"+g.added:"")+" minutos";

function sequence(m:Fixture,h:number,a:number,goals?:Goal[]) {
  if (!goals?.length || goals.length!==h+a || goals.filter(g=>g.side==="home").length!==h ||
    goals.some((g,i)=>i && g.minute*100+g.added<=goals[i-1].minute*100+goals[i-1].added)) return [];
  let x=0,y=0;
  return goals.map((g,i)=>{
    const home=g.side==="home";
    if (home) x++; else y++;
    const same=(o:Goal)=>o.side===g.side && g.player===o.player && (!g.shirt || !o.shirt || g.shirt===o.shirt);
    const way=g.penalty?"de penálti":g.freeKick?"de livre direto":savedBicycle(m,g,i)?"de bicicleta":"";
    return {...g,name:scorerName(m,g),club:publicClub(home?m.home:m.away),way,score:x+"-"+y,
      margin:home?x-y:y-x, count:goals.slice(0,i+1).filter(same).length};
  });
}

// Use the validated scoreboard immediately. Detail from the play-by-play
// can arrive later. A restart, a correction or a clock tick is not a goal.
export function firstGoalCopy(m:Fixture,r:Report) {
  const verified=r.feed??r.advance;
  if (r.phase!=="live" || verified?.kickoff!==Date.parse(m.kickoff_at)) return null;
  const h=m.home_score??0, a=m.away_score??0;
  const goals=sequence(m,r.home,r.away,verified.goals);
  const last=goals.at(-1);
  if (!last || h+Number(last.side==="home")!==r.home || a+Number(last.side==="away")!==r.away) return null;
  const {name,club,score,margin,count,way}=last;
  const behind=goals.some(g=>g.side!==last.side && g.margin>0);
  const action=!margin ? "empata para o "+club : margin<0 ? "reduz para "+score
    : margin>1 ? "amplia a vantagem do "+club
    : behind ? "completa a reviravolta do "+club : (goals.length>1?"volta a pôr":"põe")+" o "+club+" em vantagem";
  const feat=count===2?"bisa":count===3?"marca pela terceira vez":way?"marca":"";
  const title=name+" "+(feat?feat+(way?" "+way:"")+" e ":"")+action;
  return {title:title.length<=94?title:undefined,
    subtitle:name+" fez o "+score+" para o "+club+" "+goalTime(last)+(way?", "+way:"")+"."};
}

// At full time use the last change of lead, including any comeback,
// and the closing goal. A list truncated after the first two goals
// can leave a reader at 1-1 when the match has finished 2-5.
function turningPoint(goals:ReturnType<typeof sequence>,win:string,draw:boolean) {
  const first=goals[0], last=goals.at(-1)!;
  const decisive=draw?last:goals.findLast(g=>g.margin===1)!;
  const comeback=!draw && goals.some(g=>g.side!==decisive.side && g.margin>0);
  const way=(g:typeof first)=>g.way?" "+g.way:"";
  const bicycle=goals.find(g=>g.way==="de bicicleta" && g.side===decisive.side);
  const star=goals.filter(g=>g.side===decisive.side).sort((a,b)=>b.count-a.count)[0];
  const feat=star.count===2?"bisa":star.count===3?"marca três vezes":"marca "+star.count+" golos";
  const title=draw?last.name+(last.count===3?" marca três vezes e garante":" garante")+" o empate ao "+last.club+way(last)
    :bicycle?bicycle.name+" marca de bicicleta na vitória do "+win
    :star.count>1?star.name+" "+feat+" na "+(comeback?"reviravolta":"vitória")+" do "+win
    :comeback?decisive.name+" completa a reviravolta do "+win
    :goals.length===1?last.name+" dá a vitória ao "+win+way(last):undefined;
  const close=last.name+(draw?" fez o ":" fixou o resultado em ")+last.score+way(last)+".";
  const opening=first.name+" adiantou o "+first.club+way(first)+" "+goalTime(first)+".";
  let subtitle=opening;
  if (goals.length===1) subtitle=first.name+" marcou o único golo do encontro "+goalTime(first)+way(first)+".";
  else if (draw) {
    const previous=goals.at(-2)!;
    const before=previous.margin<0?previous.name+" reduziu para "+previous.score+way(previous)+"."
      :previous.name+" pôs o "+previous.club+" em vantagem ("+previous.score+")"+way(previous)+".";
    const tie=last.name+" fez o "+last.score+way(last)+" "+goalTime(last)+".";
    if (previous.margin<0 && previous.player===last.player && previous.side===last.side) {
      const earlier=goals.slice(0,-2).findLast(g=>g.side!==last.side)!;
      subtitle=earlier.name+" fez o "+earlier.score+way(earlier)+". "+last.name+
        " reduziu para "+previous.score+way(previous)+" e empatou "+goalTime(last)+" ("+last.score+").";
    } else subtitle=(goals.length===2?opening:before)+" "+tie;
  } else if (goals.length===2) subtitle=opening+" "+last.name+(last.count===2?" bisou e":"")+" fez o "+last.score+way(last)+" "+goalTime(last)+".";
  else {
    const equalizer=goals[goals.indexOf(decisive)-1];
    const focus=bicycle ?? decisive;
    const twoPenalties=star.count===2 && star!==last && star.penalty && decisive.penalty &&
      decisive.count===1 && star.player===decisive.player;
    const swing=twoPenalties?star.name+" converteu dois penáltis e fez o "+star.score
      :focus.name+(focus===decisive && equalizer?" desfez o empate":" fez o "+focus.score)+way(focus);
    if (decisive===last) {
      subtitle=equalizer.name+" empatou para o "+equalizer.club+way(equalizer)+(equalizer.side===last.side?" e ":", mas ")+last.name+
        " decidiu o jogo"+way(last)+" "+goalTime(last)+" ("+last.score+").";
    } else if (comeback && focus===decisive && equalizer) {
      subtitle=opening+" "+equalizer.name+" empatou. "+swing+". "+close;
    } else {
      const previous=goals.at(-2)!;
      const intro=focus===first?opening:swing+".";
      const finish=last.name+(last.margin<0?" reduziu para ":" fixou o resultado em ")+last.score+way(last)+".";
      subtitle=focus===last?opening+" "+close:intro+" "+
        (focus===previous ? finish : previous.name+" fez o "+previous.score+way(previous)+" e "+finish);
    }
  }
  return {title:title && title.length<=90?title:undefined,subtitle:subtitle.length<=240?subtitle:close};
}

export function provisionalReport(m:Fixture,h:number,a:number,report?:Report|null,finalPlays?:string) {
  const home=publicClub(m.home),away=publicClub(m.away);
  const win=h>a?home:away,lose=h>a?away:home;
  const result=Math.max(h,a)+"-"+Math.min(h,a);
  const goals=sequence(m,h,a,report?.phase==="finished" && report.home===h && report.away===a ? report.goals : undefined);
  const lead=(h===a ? "O "+home+" e o "+away+(h?" empataram "+result:" empataram sem golos")
    :"O "+win+(a>h?" venceu em casa do ":" recebeu e venceu o ")+lose+" por "+result)
    +(h===a?" e repartiram os pontos":" e somou três pontos")+" na "+m.round_no+".ª jornada da Liga.";
  const summary=goals.length?turningPoint(goals,win,h===a):{title:undefined,subtitle:lead};
  const paragraphs:string[]=[];
  for (const half of [true,false]) {
    const period=goals.filter(g=>(g.minute<=45)===half);
    const sentences:string[]=[];
    for (const g of period) {
      const verb=g===goals[0]?"adiantou o "+g.club:g.margin===0?"empatou para o "+g.club+" ("+g.score+")":
        g.margin<0?"reduziu para "+g.score:g.margin===1?"pôs o "+g.club+" em vantagem ("+g.score+")":
        g===goals.at(-1)?"fixou o resultado em "+g.score:g.count===2?"bisou e fez o "+g.score:"fez o "+g.score;
      const at=goalTime(g);
      const how=g.way?", "+g.way:"";
      if (sentences.length%2===1) sentences.push(at[0].toUpperCase()+at.slice(1)+", "+g.name+" "+verb+how+".");
      else sentences.push(g.name+" "+verb+" "+at+how+".");
    }
    for (let i=0;i<sentences.length;i+=4) paragraphs.push(sentences.slice(i,i+4).join(" "));
  }
  const account=paragraphs.join("\n\n");
  const detailed=finalPlays && finalPlays.length<=5400 && report?.phase==="finished" && report.home===h &&
    report.away===a && goals.length===h+a && !/[<>]/.test(finalPlays) ? [finalPlays] : null;
  return {...summary,body:[lead,...(detailed??(account.length<5500?paragraphs:[])),"Crónica provisória em atualização."].join("\n\n")};
}
