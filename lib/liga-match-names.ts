import { key, type Fixture } from "./liga-match-automation";
import { matchNames } from "./liga-match-copy";
import type { Goal } from "./liga-match-report";

type Shirt={number:number;name:string;starter:boolean};
type RecordPlayer={athlete?:{displayName?:string};jersey?:string;starter?:boolean};
const plain=(s:string)=>s.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"").replace(/[^a-z0-9]+/g," ").trim();
const includes=(a:string,b:string)=>(" "+plain(a)+" ").includes(" "+plain(b)+" ");

// The two competitions use unrelated player identifiers. Bind to the official
// published XI by club, shirt, role and compatible name. Never infer an alias
// from a number alone. Parse only the two known starting and substitute lists.
function squad(m:Fixture) {
  const parts=m.coverage?.squad?.trim().split(/\r?\n\r?\n/);
  if (!parts || parts.length!==9 || parts[8]!=="Onzes confirmados pela Liga Portugal." ||
    parts[2]!=="Suplentes" || parts[6]!=="Suplentes" || key(parts[0],parts[4])!==key(m.home,m.away)) return [];
  return [0,4].map(i=>{
    const people:Shirt[]=[];
    for (const section of [1,3]) {
      const row=parts[i+section];
      if (section===3 && row==="Por confirmar.") continue;
      for (const item of row.replace(/\.$/,"").split(", ")) {
        const entry=/^([1-9]\d?)\. ([\p{L}][\p{L}\p{M} .’'ʼ-]{0,69}?)(?: \(cap\.\))?$/u.exec(item);
        if (!entry || people.some(p=>p.number===Number(entry[1]))) return [];
        people.push({number:Number(entry[1]),name:entry[2],starter:section===1});
      }
    }
    return people.filter(p=>p.starter).length===11?people:[];
  });
}
function resolve(side:Shirt[]|undefined,name:string,number:number,starter?:boolean) {
  const player=side?.find(p=>p.number===number);
  if (!player || (starter!==undefined && player.starter!==starter)) return null;
  const known=player.name;
  if (plain(name)===plain(known)) return known;
  if (Math.min(plain(known).length,plain(name).length)<3 || (!includes(name,known) && !includes(known,name))) return null;
  if (side?.some(other=>other!==player && (includes(other.name,known) || includes(other.name,name)))) return null;
  return known;
}
export function scorerName(m:Fixture,g:Goal) {
  const chosen=g.shirt && resolve(squad(m)[g.side==="home"?0:1],g.player,g.shirt);
  return matchNames(chosen || g.player);
}

// For an early match report there is no provider shirt yet. Resolve the
// full credit and the displayed name against one entry on this team.
export function reportedShirt(m:Fixture,g:Goal,byline:string) {
  const team=squad(m)[g.side==="home"?0:1]??[];
  const hits=team.filter(p=>[plain(g.player),plain(byline)].includes(plain(p.name))
    && !!resolve(team,g.player,p.number) && videoScorerMatches(m,{...g,shirt:p.number},byline));
  return hits.length===1 ? hits[0].number : undefined;
}

// A short VSPORTS byline must identify the scorer on this side of the
// fixture. For transliterations compare the confirmed shirt and surname
// against the Liga line-up. An initial never overrides a conflicting name.
export function videoScorerMatches(m:Fixture,g:Goal,byline:string) {
  const given=plain(matchNames(byline));
  const feed=plain(matchNames(g.player));
  if (!given || !feed) return false;
  if (given===feed) return true;
  const team=squad(m)[g.side==="home"?0:1] ?? [];
  const sameName=team.filter(p=>plain(matchNames(p.name))===feed);
  const shirt=g.shirt ? team.find(p=>p.number===g.shirt) : sameName.length===1 ? sameName[0] : undefined;
  const known=shirt && plain(matchNames(shirt.name));
  const surname=feed.split(" ").at(-1)!;
  const sameShirt=!!known && (known===feed || (surname.length>=3 && known.split(" ").at(-1)===surname)
    || (known.length>=4 && includes(feed,known)));
  const initial=/^([a-z]) (.+)$/.exec(given);
  const short=(full:string)=>initial
    ? full.startsWith(initial[1]) && full.endsWith(" "+initial[2])
    : !given.includes(" ") && given.length>=3 && full.endsWith(" "+given);
  const compatible=(full:string)=>given===full || short(full) ||
    (!initial && !full.includes(" ") && full.length>=4 && given.startsWith(full+" "));
  if (!short(feed) && !(sameShirt && known && compatible(known))) return false;
  if (shirt && !sameShirt) return false;
  return !team.some(p=>p!==shirt && compatible(plain(matchNames(p.name))));
}

// A shortened forename or reversed order in live commentary must also
// match a unique official shirt and the same starter/substitute role.
export function officialVariants(m:Fixture,rosters:RecordPlayer[][]) {
  const squads=squad(m);
  return rosters.map((players,i)=>{
    const aliases=new Map<string,string>();
    for (const p of players) {
      const name=p.athlete?.displayName;
      if (!name || !p.jersey || typeof p.starter!=="boolean" ||
          players.filter(x=>x.jersey===p.jersey).length!==1) continue;
      const strip=squads[i]?.find(x=>x.number===Number(p.jersey) && x.starter===p.starter);
      if (!strip || squads[i].some(x=>x!==strip && plain(x.name)===plain(strip.name))) continue;
      const full=plain(strip.name).split(" "), feed=plain(name).split(" ");
      const compatible=feed.length===1 && feed[0].length>=4 && full.includes(feed[0]) ||
        feed.length===2 && full.length===2 && full[1]===feed[1] && feed[0].length>=2 && full[0].startsWith(feed[0]);
      if (compatible && full.length>=2) {
        aliases.set(plain(strip.name),name);
        if(feed.length===1 && full[0]===feed[0]) aliases.set([...full.slice(1),full[0]].join(" "),name);
      }
    }
    return (s:string)=>aliases.get(plain(s));
  });
}

// Substitute names only in the generated copy, after all evidence checks.
export function matchBylines(m:Fixture,rosters:RecordPlayer[][]) {
  const lists=squad(m);
  const names=rosters.flat().map(p=>p.athlete?.displayName??"");
  const aliases=new Map<string,string>();
  for (const [i,players] of rosters.entries()) for (const p of players) {
    const n=p.athlete?.displayName;
    if (!n || !/^[1-9]\d?$/.test(p.jersey??"") || typeof p.starter!=="boolean" ||
      !/^[\p{L}][\p{L}\p{M} .’'ʼ-]{0,69}$/u.test(n) || players.filter(a=>a.jersey===p.jersey).length!==1) continue;
    const known=resolve(lists[i],n,Number(p.jersey),p.starter);
    if (!known || known===n || names.filter(other=>includes(other,n) || includes(other,known)).length!==1) continue;
    aliases.set(n,known);
  }
  if (!aliases.size) return matchNames;
  const pattern=new RegExp("(?<![\\p{L}\\p{M}])(?:"+[...aliases.keys()].sort((a,b)=>b.length-a.length)
    .map(n=>n.replaceAll(".","\\.")).join("|")+")(?![\\p{L}\\p{M}])","gu");
  return (copy:string)=>matchNames(copy.replace(pattern,name=>aliases.get(name)??name));
}
