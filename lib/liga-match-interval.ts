import type { Goal } from "./liga-match-report";

export type BreakGoal = Pick<Goal,"side"|"player"|"minute"|"added"> & { way:string };
type Totals = {shots:number|null;on:number|null};
type Moment = {text:string;weight:number;sort:number};
type Summary = {title:string;subtitle:string;balance:string};

function shortName(full:string,names:string[]) {
  const last=full.split(/\s+/).at(-1)!;
  return last.length>=3 && !names.some(n=>n!==full && n.endsWith(" "+last)) ? last : full;
}
const count=(n:number)=>["zero","um","dois","três","quatro","cinco","seis","sete","oito","nove","dez"][n]??String(n);
const attempts=(n:number)=>n===1?"um remate":count(n)+" remates";

function pressure(clubs:string[],scores:number[],stats:Totals[]) {
  const [a,b]=stats;
  if (a.on==null || b.on==null || a.shots==null || b.shots==null ||
    stats.some((s,i)=>s.on!<scores[i] || s.shots!<s.on! || s.shots!>55)) return "";
  if (!a.on && !b.on) return !a.shots && !b.shots ? "Nenhuma das equipas rematou na primeira parte."
    : a.shots+b.shots===1?"O único remate da primeira parte não levou a direção da baliza." : "Nenhum dos "+(a.shots+b.shots)+" remates da primeira parte levou a direção da baliza.";
  if (a.on===b.on) return "Cada equipa fez "+attempts(a.on)+" à baliza.";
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
  const names=goals.map(g=>g.player);
  const ordered=goals.every((g,i)=>!i || g.minute*100+g.added>goals[i-1].minute*100+goals[i-1].added);
  if (!ordered || goals.length!==h+a || goals.filter(g=>g.side==="home").length!==h) return null;
  let home=0,away=0,comeback=false;
  const clauses=goals.map((g,i)=>{
    const side=g.side==="home"?0:1;
    if (side===0) home++; else away++;
    if ((winner===0 && home<away) || (winner===1 && away<home)) comeback=true;
    const player=shortName(g.player,names), how=g.way?" "+g.way:"";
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
  if (!h && !a) {
    const focus=decision || (!balance ? moments.find(m=>m.weight===2)?.text : "");
    const subtitle=[balance,focus].filter(Boolean).join(" ");
    return subtitle?{title,subtitle,balance}:null;
  }
  const combine=(c:string[])=>c.length<2?c[0]+".":c.slice(0,-2).map(l=>l+". ").join("")+c.slice(-2).join(" e ")+".";
  let account=combine(clauses);
  // A high-scoring half still needs a short, intelligible lead. Group repeat
  // scorers before considering the two decisive goals.
  if (clauses.length>3 || account.length>177) {
    const byTeam=clubs.map((club,i)=>{
      const list=goals.filter(g=>g.side===(i?"away":"home")).map(g=>shortName(g.player,names));
      const who=[...new Set(list)].map(n=>{
        const times=list.filter(x=>x===n).length;
        return times===1?n:n+" ("+times+")";
      });
      return who.length?who.join(", ")+(who.length>1?" marcaram":" marcou")+" pelo "+club+".":"";
    });
    const last=goals.at(-1)!;
    account=byTeam.filter(Boolean).join(" ");
    if (last.way && account.length<130) account+=" "+shortName(last.player,names)+" fez o "+h+"-"+a+" "+last.way+".";
    if (account.length>180) account=clauses[0]+". "+shortName(last.player,names)+" fez o "+h+"-"+a+(last.way?" "+last.way:"")+".";
  }
  const context=decision && decision.includes("expulso")?decision:balance;
  const subtitle=context && account.length+context.length<200 ? account+" "+context : account;
  return {title,subtitle,balance};
}
