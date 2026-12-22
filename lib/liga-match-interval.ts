import { matchNames } from "./liga-match-copy";
import { goalTime, type Goal } from "./liga-match-report";
import { possessionContrast } from "./liga-match-reading";

export type BreakGoal = Pick<Goal,"side"|"player"|"minute"|"added"> & { way:string; assist?:string; cross?:boolean };
type Totals = {shots:number|null;on:number|null;possession?:number};
export type Cancellation = {side:number;minute:number;added:number};
type Moment = {text:string;weight:number;sort:number;cancelled?:Cancellation};
type Summary = {title:string;subtitle:string;balance:string};

const count=(n:number)=>["zero","um","dois","três","quatro","cinco","seis","sete","oito","nove","dez"][n]??String(n);
const attempts=(n:number)=>n===1?"um remate":count(n)+" remates";

function pressure(clubs:string[],scores:number[],stats:Totals[]) {
  const [a,b]=stats;
  if (a.on==null || b.on==null || a.shots==null || b.shots==null ||
    stats.some((s,i)=>s.on!<scores[i] || s.shots!<s.on! || s.shots!>55)) return "";
  if (!a.on && !b.on) return !a.shots && !b.shots ? "Nenhuma das equipas rematou na primeira parte."
    : a.shots+b.shots===1?"O único remate da primeira parte não levou a direção da baliza." : "Nenhum dos "+(a.shots+b.shots)+" remates da primeira parte levou a direção da baliza.";
  if (a.on===b.on) return "Cada equipa fez "+attempts(a.on)+" à baliza.";
  const contrast=possessionContrast(clubs,stats,scores,true);
  if (contrast) return contrast;
  const i=a.on>b.on?0:1, first=stats[i].on!, second=stats[1-i].on!;
  const times=(n:number)=>n===1?"uma":n===2?"duas":count(n);
  return second ? "O "+clubs[i]+" acertou "+times(first)+" vezes na baliza e o "+clubs[1-i]+" "+times(second)+"."
    : "O "+clubs[i]+" fez "+attempts(first)+" à baliza e o "+clubs[1-i]+" nenhum.";
}

// The interval is a recap of the whole half. Never select a lead by the
// order of the feed. Keep the chronology and the cause of the goals.
export function intervalSummary(clubs:string[],scores:number[],goals:BreakGoal[],stats:Totals[],moments:Moment[],resumed=false):Summary|null {
  const [h,a]=scores, winner=h===a?-1:h>a?0:1;
  const balance=resumed?"":pressure(clubs,scores,stats);
  const names=goals.map(g=>matchNames(g.player));
  const ordered=goals.every((g,i)=>!i || g.minute*100+g.added>goals[i-1].minute*100+goals[i-1].added);
  if (!ordered || goals.length!==h+a || goals.filter(g=>g.side==="home").length!==h) return null;
  let home=0,away=0,comeback=false;
  const clauses=goals.map((g,i)=>{
    const side=g.side==="home"?0:1;
    if (side===0) home++; else away++;
    if ((winner===0 && home<away) || (winner===1 && away<home)) comeback=true;
    const omitLocation=(goals.length<=2 && g.assist || goals.length>=4 && !i) && /^(no centro|do lado|de pé)/.test(g.way);
    const player=names[i], how=g.way && !omitLocation?" "+g.way:"";
    const count=goals.slice(0,i+1).filter(t=>t.player===g.player && t.side===g.side).length;
    if (count===2 && home!==away) return player+" bisou"+how;
    if (count===3 && home!==away) return player+" marcou pela terceira vez"+how;
    if (!i) return player+" adiantou o "+clubs[side]+how;
    if (home===away) return player+" empatou"+how;
    return player+" fez o "+home+"-"+away+how;
  });
  const title=resumed
    ? (winner===-1 ? clubs[0]+" e "+clubs[1]+" estão empatados"
      : clubs[winner]+(comeback?" dá a volta frente ao ":" vence o ")+clubs[1-winner])
    :winner===-1?clubs[0]+" e "+clubs[1]+(h?" chegam empatados ao intervalo":" chegam ao intervalo sem golos")
    :clubs[winner]+(comeback?" dá a volta antes do intervalo":" chega ao intervalo a vencer o "+clubs[1-winner]);
  const decision=moments.filter(x=>x.weight>=3 && x.weight<5)
    .sort((x,y)=>y.weight-x.weight || x.sort-y.sort)[0]?.text;
  const timed=(g:BreakGoal,i:number)=>{
    const when=goalTime(g);
    if (!g.assist) return clauses[i]+" "+when+".";
    if (g.cross) return when[0].toUpperCase()+when.slice(1)+", "+matchNames(g.assist)+" cruzou e "+clauses[i]+".";
    return clauses[i]+" "+when+", após passe de "+matchNames(g.assist)+".";
  };
  if (!resumed && goals.length===1 && winner>=0) {
    const cancelled=moments.flatMap(x=>x.cancelled?.side===1-winner?[x.cancelled]:[])
      .sort((a,b)=>a.minute-b.minute || a.added-b.added);
    const at=(x:{minute:number;added:number})=>x.minute+(x.added?"+"+x.added:"");
    if (cancelled.length===2 && at(cancelled[0])!==at(cancelled[1])) {
      const subtitle=timed(goals[0],0)+" O "+clubs[1-winner]+
        " teve dois golos anulados, aos "+at(cancelled[0])+" e aos "+at(cancelled[1])+" minutos.";
      return {title,subtitle,balance};
    }
  }
  if (!h && !a) {
    const focus=decision || (!balance ? moments.find(m=>m.weight===2)?.text : "");
    const subtitle=[balance,focus].filter(Boolean).join(" ");
    return subtitle?{title,subtitle,balance}:null;
  }
  const two=(left:string,right:string)=>left+" e "+right+".";
  let account=clauses.length<=2?goals.map(timed).join(" ")
    :clauses.length===4?two(clauses[0],clauses[1])+" "+two(clauses[2],clauses[3])
    :clauses.slice(0,-2).map(l=>l+". ").join("")+two(clauses.at(-2)!,clauses.at(-1)!);
  if (clauses.length<=2 && account.length>213) {
    account=clauses.map((clause,i)=>clause+" "+goalTime(goals[i])+".").join(" ");
  } else if (account.length>213 || clauses.length>4) {
    const last=goals.at(-1)!;
    const highlight=goals.findIndex((g,i)=>i<goals.length-1 && g.way==="de bicicleta");
    const focus=highlight>=0?highlight:0;
    account=clauses[focus]+". "+names.at(-1)+" fez o "+h+"-"+a+(last.way?" "+last.way:"")+".";
  }
  const context=decision && decision.includes("expulso")?decision:balance;
  const subtitle=context && goals.length<4 && account.length+context.length<200 ? account+" "+context : account;
  const star=goals.find((g,i)=>g.side===(winner===0?"home":"away") && g.way==="de bicicleta" &&
    goals.slice(0,i+1).filter(t=>t.player===g.player && t.side===g.side).length===2 &&
    goals.filter(t=>t.player===g.player && t.side===g.side).length===2);
  const headline=winner>=0 && star ? matchNames(star.player)+" bisa de bicicleta e o "+clubs[winner]+
    " vence por "+Math.max(h,a)+"-"+Math.min(h,a)+(resumed?"":" ao intervalo") : title;
  return {title:headline,subtitle,balance};
}
