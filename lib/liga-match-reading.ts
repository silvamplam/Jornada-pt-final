import type {MatchNotes} from "./liga-match-sources";
import {normalizeAgendaTvText as norm} from "./matchday-agenda-tv-sync";

type Sides={shots:number|null;on:number|null;possession:number;passes?:number|null;accurate?:number|null};
export type Action={sort:number;side:number;player:string;keeper?:string;save?:boolean;goal?:boolean;on?:boolean;entry?:boolean;box?:boolean;outside?:boolean;blocked?:boolean};
const list=(names:string[])=>names.length<2?names.join(""):names.slice(0,-1).join(", ")+" e "+names.at(-1);
const numbers=["nenhum","um","dois","três","quatro","cinco","seis","sete","oito","nove","dez"];
const count=(n:number,s:string)=>n===1?"um "+s:(numbers[n]??n)+" "+s+"s";
const at=(s:number)=>Math.floor(s%10000/100)+(s%100?"+"+s%100:"");

// Quote the percentage once the half is over. While play continues a
// one-point fluctuation alone must not trigger another article write.
export function possessionContrast(clubs:string[],stats:{shots:number|null;on:number|null;possession?:number}[],
  scores:number[],half:boolean) {
  const [a,b]=stats;
  if (a.possession==null || b.possession==null || !(Math.abs(a.possession+b.possession-100)<1)) return "";
  const i=a.possession>b.possession?0:1, focus=stats[i], other=stats[1-i];
  if (stats.some((s,k)=>s.shots===null || s.on===null || !Number.isInteger(s.shots) || !Number.isInteger(s.on) ||
      s.shots<s.on || s.shots>55 || s.on<scores[k]) ||
      focus.possession!<55 || focus.possession!>95 || focus.shots!<3 || focus.on!>=other.on!) return "";
  const possession=half?Math.round(focus.possession!)+"% de posse de bola":"mais bola";
  const theirs=numbers[other.on!]??other.on;
  const ours=focus.on ? "fez "+count(focus.on,"remate")+" à baliza" : "não fez um único remate à baliza";
  return "O "+clubs[i]+" teve "+possession+", mas "+ours+", contra "+theirs+" do "+clubs[1-i]+".";
}

// Separate what the numbers prove from tactical interpretation. No inferred
// control from possession alone or inference of a formation from a change.
export function reading(clubs:string[],stats:Sides[],actions:Action[],score:number[],half:boolean,minute=0) {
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
    const ours=shots.filter(e=>e.side===side), inside=ours.filter(e=>e.box).length;
    if (minute>=4 && minute<=7 && !recent && shots.length===0 && focus.possession>=60 && focus.possession<100 &&
        focus.passes && rival.passes && focus.passes>=25 && focus.passes>rival.passes && focus.accurate && focus.accurate<=focus.passes) {
      lines.push("O "+clubs[side]+" teve "+Math.round(focus.possession)+"% de posse de bola e acertou "+focus.accurate+
        " dos "+focus.passes+" passes, mas ainda não rematou. O "+clubs[1-side]+" também não chegou ao remate.");
    } else if (ours.length===focus.shots && ours.length>=3 && ours.every(e=>e.outside) && focus.on===0) {
      const blocks=ours.filter(e=>e.blocked).length;
      lines.push("O "+clubs[side]+" só rematou de fora da área. "+(blocks>=2?"A defesa do "+clubs[1-side]+
        " bloqueou "+(blocks===ours.length?"todos os remates":(numbers[blocks]??blocks)+" dos "+ours.length+" remates")+".":"Nenhuma das tentativas foi à baliza."));
    } else if (ours.length===focus.shots && shots.length>=3 && !recent && shots.slice(-3).every(e=>e.side===side && e.box) &&
        focus.possession<55 && shots.at(-3)!.sort<shots.at(-1)!.sort) {
      lines.push("O "+clubs[side]+" fez os últimos três remates do jogo, todos dentro da área, entre os "+
        at(shots.at(-3)!.sort)+" e os "+at(shots.at(-1)!.sort)+" minutos.");
    }
    if (focus.possession>=55 && focus.possession<=95 && focus.shots!>=3 && ours.length===focus.shots &&
        stats.every((s,i)=>shots.filter(e=>e.side===i && e.on).length===s.on)) {
      const contrast=possessionContrast(clubs,stats,score,false);
      if (contrast && !(ours.every(e=>e.outside) && !focus.on) &&
          !(rival.shots!-focus.shots!>=4 && rival.on!-focus.on!>=2)) lines.push(contrast);
      else if (!contrast && inside>=3) lines.push("O "+clubs[side]+" teve "+Math.round(focus.possession)+
        "% de posse de bola e rematou "+(inside===3?"três":inside)+" vezes dentro da área.");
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

// Only use a description of this disallowed goal, never a nearby offside
// or a speculative check. The player and team come from the withdrawn play.
export function offsideClip(clips:string[],club:string,player:string) {
  if (clips.length!==1) return;
  const text=clips[0];
  if (!text.startsWith("golo anulado ao "+norm(club)+" ") ||
      /\b(nao|possivel|duvida|eventual|alegado|pode|parece|analise|falta|mao)\b/.test(text)) return;
  const decision=/\bvar\b.{0,65} (?:anula|anular|invalida|invalidar) (?:o lance|o golo) por fora de jogo\b/.exec(text);
  if (!decision) return;
  const action=text.slice(0,decision.index);
  const finish=action.split(" "+norm(player)+" ");
  if (finish.length===2 && /^(?:cabeceia|remata|marca|finaliza|desvia|encosta|a cabecear|a rematar|a marcar)\b/.test(finish[1]))
    return action;
}

// An offensive foul is reported only when both the cancelled header and
// the foul refer to the same players on the same play. The VAR may issue
// its decision several minutes after the contact.
export function cancelledHeader(notes:MatchNotes,minute:number,added:number,club:string,player:string,
  team:string[],opponents:string[],provider:string|null) {
  const rows=notes.filter(x=>x.minute===minute && x.added===added && x.cancelledPlay);
  const names=(people:string[],who:string)=>people.filter(p=>norm(p)===who ||
    (who.length>=4 && norm(p).endsWith(" "+who)));
  const facts=rows.filter(x=>x.source==="zerozero").map(x=>x.cancelledPlay!);
  // The event feed has already withdrawn this exact header. If the third
  // report is missing, require the clip to match both players on the feed,
  // the team and the minute, with a specific VAR decision and foul.
  if (!facts.length && provider && provider!==player) {
    const clips=rows.filter(x=>x.source==="vsports");
    const taker=norm(provider).split(" ").at(-1)!, takers=names(team,taker);
    if (clips.length!==1 || takers.length!==1 || takers[0]!==provider) return;
    const text=clips[0].cancelledPlay!;
    const kick=text.indexOf(" batido por "+taker+" "), header=text.indexOf(" "+norm(player)+" a cabecear ");
    if (!text.startsWith("golo anulado ao "+norm(club)+" livre ") || kick<0 || header<=kick ||
        /\b(?:nao|duvida|possivel|alegada|eventual)\b/.test(text)) return;
    const foul=/\bvar\b.{0,65} (?:invalidar|invalida|anula|anular) (?:o lance|o golo) por falta ofensiva de ([a-z ]+) sobre ([a-z ]+)$/.exec(text.slice(header));
    if (!foul) return;
    const attackers=names(team,foul[1]), defenders=names(opponents,foul[2]);
    if (attackers.length!==1 || attackers[0]===player || attackers[0]===provider || defenders.length!==1) return;
    return {offender:attackers[0],victim:defenders[0],provider};
  }
  const starts="golo invalidado "+norm(club)+" no seguimento de um livre ";
  const ends=" antes de "+norm(player)+" cabecear para o fundo das redes";
  const incidents=facts.filter(x=>x.startsWith(starts) && x.endsWith(ends));
  if (incidents.length!==1) return;
  const pair=incidents[0].slice(starts.length,-ends.length).split(" derruba ");
  if (pair.length!==2) return;
  const attackers=names(team,pair[0]), defenders=names(opponents,pair[1]);
  if (attackers.length!==1 || attackers[0]===player || defenders.length!==1) return;
  const clip=rows.find(x=>x.source==="vsports" && x.cancelledPlay!.startsWith("golo anulado ao "+norm(club)+" ") &&
    x.cancelledPlay!.includes(" "+norm(player)+" a cabecear ") &&
    x.cancelledPlay!.endsWith(" falta ofensiva de "+pair[0]+" sobre "+pair[1]));
  const reviewed=notes.some(n=>n.source==="zerozero" && n.minute*100+n.added>=minute*100+added &&
    (n.minute-minute)*60+n.added-added<=600 && n.cancelledPlay==="var analisou a jogada golo invalidado por falta ofensiva de "+pair[0]);
  if (!clip && !reviewed) return;
  const freeKick=provider && clip && clip.cancelledPlay!.includes(" batido por "+norm(provider).split(" ").at(-1)+" ");
  return {offender:attackers[0],victim:defenders[0],provider:freeKick?provider:null};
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
    const front=strikers.length===1 && attacking.length===1 && row.formation.endsWith("-1")?attacking[0]+" jogou nas costas de "+strikers[0]+"."
      :strikers.length===2 && row.formation.endsWith("-2")?list(strikers)+" formaram a dupla de ataque.":"";
    const left=backs.length===1?backs[0]+" ocupou o lado esquerdo da defesa.":"";
    lines.push(["O "+clubs[side]+" começou em "+row.formation+".",front,left].filter(Boolean).join(" "));
  }
  return lines.join(" ");
}

// A dangerous cross can beat the defence without registering as a shot.
// Require two different, unambiguous starters on the same side and an
// explicit missed connection. This never contributes to shot or goal totals.
export function missedCrosses(notes:MatchNotes,starters:string[][],minute:number,actions:Action[]=[]) {
  const players=starters.flatMap((team,side)=>team.map(name=>({name,side,key:norm(name)})));
  const find=(s:string)=>{
    const matches=players.filter(x=>x.key===s || (s.length>=4 && x.key.endsWith(" "+s)));
    return matches.length===1 ? matches[0] : null;
  };
  const crosses=new Map<string,{sort:number;text:string}>();
  const kicks=new Map<string,Set<string>>();
  for (const note of notes) {
    if (note.minute<1 || note.minute>minute || note.minute>=45 || note.added) continue;
    const sort=10000+note.minute*100;
    const shot=/^([a-z ]{3,33}?) marca o livre\b.*?defesa a ([a-z]{3,30})\b/.exec(note.text);
    const saved=/^grande defesa de ([a-z]{3,30}) livre .{0,55}batido por ([a-z]{3,30}) a obrigar \1 a /.exec(note.text);
    const direct=/^na conversao de um livre direto ([a-z ]{3,33}?) remata para defesa apertada de ([a-z]{3,30})\b/.exec(note.text);
    const taker=find(saved?.[2]??direct?.[1]??shot?.[1]??""),keeper=find(saved?.[1]??direct?.[2]??shot?.[2]??"");
    if (taker && keeper && keeper.side!==taker.side && !actions.some(a=>a.sort===sort && a.player===taker.name)) {
      const id=[sort,taker.name,keeper.name].join("/");
      const sources=kicks.get(id)??new Set<string>();
      kicks.set(id,sources.add(note.source));
      if (sources.size>=2) crosses.set(id,{sort,text:"Aos "+note.minute+" minutos, "+keeper.name+
        " defendeu um livre direto de "+taker.name+"."});
    }
    const punch=/^([a-z ]{3,32}?) cruza com perigo na (esquerda|direita) para a area ([a-z ]{3,36}?) nao chega por muito pouco e ([a-z]{3,30}) afasta com os punhos$/.exec(note.text);
    if (punch) {
      const from=find(punch[1]),to=find(punch[3]),opponent=find(punch[4]);
      if (from && to && opponent && from!==to && from.side===to.side && opponent.side!==to.side) {
        crosses.set([note.minute,to.name,from.name].join("/"),{sort,text:"Aos "+note.minute+" minutos, "+from.name+
          " cruzou da "+punch[2]+". "+to.name+" não chegou à bola e "+opponent.name+" afastou com os punhos."});
      }
    }
    const line=/^([a-z ]{3,42}?) (?:muito perto de chegar|por pouco nao chegou|nao chegou|nao conseguiu chegar) ao cruzamento (?:[a-z]+ )?de ([a-z]{3,30})(?: (?:o primeiro|a primeira|na area|e a bola|mas|com|para)\b|$)/.exec(note.text);
    if (!line) continue;
    const target=find(line[1]),pass=find(line[2]);
    if (!target || !pass || pass===target || target.side!==pass.side) continue;
    if ([-1,0,1].some(n=>crosses.has([note.minute+n,target.name,pass.name].join("/")))) continue;
    const when=note.minute===1?"No primeiro minuto":"Aos "+note.minute+" minutos";
    crosses.set([note.minute,target.name,pass.name].join("/"),{sort:10000+note.minute*100,
      text:when+", "+pass.name+" cruzou, mas "+target.name+" não chegou à bola."});
  }
  return [...crosses.values()];
}
