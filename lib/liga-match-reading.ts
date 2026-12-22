import type {MatchNotes} from "./liga-match-sources";
import {normalizeAgendaTvText as norm} from "./matchday-agenda-tv-sync";

type Sides={shots:number|null;on:number|null;possession:number};
export type Action={sort:number;side:number;player:string;keeper?:string;save?:boolean;goal?:boolean;on?:boolean;entry?:boolean;box?:boolean};
const list=(names:string[])=>names.length<2?names.join(""):names.slice(0,-1).join(", ")+" e "+names.at(-1);
const numbers=["nenhum","um","dois","três","quatro","cinco","seis","sete","oito","nove","dez"];
const count=(n:number,s:string)=>n===1?"um "+s:(numbers[n]??n)+" "+s+"s";
const at=(s:number)=>Math.floor(s%10000/100)+(s%100?"+"+s%100:"");

// Separate what the numbers prove from tactical interpretation. No inferred
// control from possession alone or inference of a formation from a change.
export function reading(clubs:string[],stats:Sides[],actions:Action[],score:number[],half:boolean) {
  const events=[...actions].sort((a,b)=>a.sort-b.sort);
  const recent=events.filter(x=>x.goal).at(-1);
  const lines:string[]=[];
  if (recent) {
    const prev=events.filter(x=>x.goal && x.sort<recent.sort).at(-1);
    const minutes=(recent.sort-(prev?.sort??0))/100;
    const entry=events.find(x=>x.entry && x.side===recent.side && x.player===recent.player && x.sort<recent.sort);
    if (entry) {
      lines.push(recent.player+" entrou aos "+at(entry.sort)+" minutos e marcou aos "+at(recent.sort)+".");
    } else if (prev && prev.side!==recent.side && minutes>=1 && minutes<=12 && Number.isInteger(minutes)) {
      const elapsed=minutes===1?"um minuto":(numbers[minutes]??minutes)+" minutos";
      const outcome=score[0]===score[1]?"empatar":score[recent.side]-score[prev.side]===1?"recuperar a vantagem":"responder";
      lines.push("O "+clubs[recent.side]+" precisou de "+elapsed+" para "+outcome+" depois do golo de "+prev.player+".");
    }
    const since=events.filter(e=>e.sort>recent.sort && !e.entry);
    const chasing=1-recent.side, reply=since.filter(e=>e.side===chasing);
    if (reply.length>=2 && reply.length===since.length && !reply.some(e=>e.on))
      lines.push("Depois do golo de "+recent.player+", os "+count(reply.length,"remate")+" foram do "+clubs[chasing]+". Nenhum foi à baliza.");
  }
  const best=[0,1].map(side=>events.filter(e=>e.side===side && e.save && e.keeper && (!recent || e.sort<recent.sort)))
    .sort((a,b)=>b.length-a.length)[0];
  if (best.length>=2 && best.every(e=>e.keeper===best[0].keeper)) {
    const attempts=best.slice(-3), keeper=best[0].keeper!;
    const grouped=attempts.map(e=>e.player+" ("+at(e.sort)+"′)");
    const when=recent && best[0].side===recent.side && events.filter(e=>e.goal).length===1
      ?"Antes de sofrer o golo, ":"";
    lines.push(when+keeper+(when?" já tinha travado ":" travou ")+list(grouped)+".");
  }
  const [a,b]=stats;
  const shots=events.filter(e=>!e.entry);
  if (!half && a.shots!==null && b.shots!==null && a.shots+b.shots===shots.length &&
      a.shots>=0 && b.shots>=0 && a.on!==null && b.on!==null && a.on<=a.shots && b.on<=b.shots &&
      a.on>=score[0] && b.on>=score[1] && Math.abs(a.possession+b.possession-100)<1) {
    const side=a.possession>b.possession?0:1, focus=stats[side], rival=stats[1-side];
    const inside=shots.filter(e=>e.side===side && e.box).length;
    if (focus.possession>=55 && focus.possession<=95 && focus.shots!>=3 &&
        shots.filter(e=>e.side===side).length===focus.shots) {
      const contrast=focus.on!<rival.on!?", mas o "+clubs[1-side]+" fez mais remates à baliza ("+rival.on+" contra "+focus.on+")":
        inside>=3?" e rematou "+(inside===3?"três":inside)+" vezes dentro da área":"";
      if (contrast) lines.push("O "+clubs[side]+" teve "+Math.round(focus.possession)+"% de posse de bola"+contrast+".");
    }
  }
  return lines.slice(0,3).join(" ");
}

export function evidenceAt(notes:MatchNotes,minute:number,added:number,player:string) {
  const name=" "+norm(player)+" ";
  return notes.filter(x=>x.minute===minute && x.added===added && (" "+x.text+" ").includes(name));
}
export function corroboratedDetail(notes:MatchNotes,pattern:RegExp) {
  return new Set(notes.filter(x=>pattern.test(x.text)).map(x=>x.source)).size>=2;
}

export type Lineup={formation?:string;roster?:{starter?:boolean;athlete?:{displayName?:string};position?:{name?:string}}[]};
export function openingShape(clubs:string[],rows:(Lineup|undefined)[]) {
  const lines:string[]=[];
  for(const [side,row] of rows.entries()){
    if (!row?.formation || !/^[3-5](?:-[1-5]){2,4}$/.test(row.formation) ||
        row.formation.split("-").reduce((n,k)=>n+Number(k),0)!==10) continue;
    const starters=row.roster?.filter(p=>p.starter)??[];
    const names=starters.map(p=>p.athlete?.displayName??"");
    if (new Set(names).size!==11 || names.length!==11 || !names.every(n=>/^[\p{L}][\p{L}\p{M} .’'ʼ-]{0,64}$/u.test(n))) continue;
    const group=(pattern:RegExp)=>starters.filter(p=>pattern.test(p.position?.name??"")).map(p=>p.athlete!.displayName!);
    const strikers=group(/^(?:Center Left |Center Right |Center )?Forward$/);
    const attacking=group(/^Attacking Midfielder$/);
    const backs=group(/^Left Back$/);
    const front=strikers.length===1 && attacking.length===1?attacking[0]+" jogou nas costas de "+strikers[0]+"."
      :strikers.length===2?list(strikers)+" formaram a dupla de ataque.":"";
    const left=backs.length===1?backs[0]+" ocupou o lado esquerdo da defesa.":"";
    lines.push(["O "+clubs[side]+" começou em "+row.formation+".",front,left].filter(Boolean).join(" "));
  }
  return lines.join(" ");
}
