import { materializeEditorialVisualFamilySlots } from "./editorial-visual-families";
import { publicEditorialLinkKey } from "./public-four-news-latest-dedup";
import { openingMatchForLabel } from "./public-opening-score";
import {
  projectedHeadlineSettings,
  type PublicMatchdayPhysicalItem as Item, type PublicMatchdayPhysicalSnapshot as Layout,
  type PublicMatchdayPhysicalZone as Zone,
} from "./public-matchday-physical";
import type { PublicSeasonMatch } from "./public-matchday";

type Match = Pick<PublicSeasonMatch,"id"|"status"|"homeTeam"|"awayTeam">
  & Partial<Pick<PublicSeasonMatch,"home_score"|"away_score">>;
type Story = {label?:string|null; title?:string|null; subtitle?:string|null};
const plain = (s?:string|null) => (s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();

// Identify the fixture, never just a shared club, player, publication time or
// link slug. Only a strictly pre-match angle has a known expiry.
export function previewMatch(story:Story, matches:readonly Match[]) {
  const label = plain(story.label).replace(/^\d{1,2}[:h]\d{2}\s*[·|]\s*/,"");
  const parts = label.split("|").map(s=>s.trim());
  if (parts.length !== 2) return null;
  const [kind,pair] = parts;
  const title = plain(story.title);
  const scope = title+" "+plain(story.subtitle);
  if (!title || /\b(taca|liga dos campeoes|champions|liga europa|feminino|sub[- ]?\d+|liga 2|ii liga)\b/.test(label)) return null;
  if (!/^(antevisao|pre[- ]jogo|onzes? provave(?:l|is)|conferencia de imprensa|1[.ªaº ]+liga(?: portugal)?)$/.test(kind)) return null;
  if (kind==="conferencia de imprensa" && !/^antevisao d[oa] /.test(pair)) return null;
  const teams=pair.replace(/^antevisao d[oa]\s+/,"");
  const fixture=openingMatchForLabel("ONZES | "+teams,matches);
  if (!fixture) return null;

  // Longer consequences, transfer business and independent stories survive.
  // A press-conference label by itself says nothing about the lead subject.
  if (/\b(mercado|transferencia|emprestimo|contrato|renov\w*|rescisao|multa|castigo|suspensao|operad[oa]|cirurgia|operacao|meses|semanas|paragem prolongada|resto da epoca|proxim[oa]s (?:jogos|jornadas)|derbi|recorde|ultima epoca|ultima liga|despedida|carreira|direitos televisivos)\b/.test(scope)
    || /\b(compara|contrata|negocia|assina|demite|despede|eleicoes|investigacao|milhoes)\b/.test(title)) return null;
  const tactical = /\b(onzes? provave(?:l|is)|deve ser titular|titularidade|convocados|opcoes para|vai jogar|antes do jogo|quer (?:atacar|ganhar|bater|vencer|travar|surpreender)|frente (?:a|ao)|na visita|para a visita|para o jogo|para a rececao|fora do jogo|para travar|em duvida|nao joga|falha (?:o jogo|a visita|a rececao)|maior assistencia)\b/.test(scope);
  return tactical || /^(antevisao|pre[- ]jogo|onzes? provave(?:l|is))$/.test(kind) ? fixture.id : null;
}

type Slot = {item:Item|null;position:number};
const items = (slots:readonly Slot[]) => slots.flatMap(s=>s.item?[s.item]:[]);
function distribute<T extends Slot>(slots:readonly T[],order:Item[]) {
  return slots.map((s,i)=>{
    const item=order[i];
    return s.item===(item??null) ? s : {...s,item:item?{...item,sortOrder:s.position}:null};
  });
}
const fiveLayouts = ["five_news_balanced","five_news_secondary"] as const;
const maxPerDesign = 3;
function countDesign(zones:readonly Zone[],id:Zone["layoutId"]) {
  return zones.filter(z=>!z.columnGroup && z.layoutId===id).length;
}

function changeLayout(zone:Zone, layoutId:Zone["layoutId"], order:Item[]):Zone {
  const slots=materializeEditorialVisualFamilySlots(layoutId,order.map((item,i)=>({
    position:i+1,item:{...item,sortOrder:i+1},
  })));
  return slots.ok ? {...zone,layoutId,slots:slots.slots} : zone;
}

// The two five-story designs have independent limits. A column in
// "Do que se fala" uses neither. Only change a layout when all its places
// can be filled and there is room for that exact design in the edition.
function compact(zone:Zone, list:Item[], expired:Set<Item>, zones:readonly Zone[]):Zone {
  const fresh=list.filter(i=>!expired.has(i));
  const order=[...fresh,...list.filter(i=>expired.has(i))];
  for (const layoutId of ["four_news",...fiveLayouts] as const) {
    const count=layoutId==="four_news"?4:5;
    if (count>=zone.slots.length || count<fresh.length || count>list.length) continue;
    if (countDesign(zones,layoutId)>=maxPerDesign) continue;
    return changeLayout(zone,layoutId,order.slice(0,count));
  }
  return {...zone,slots:distribute(zone.slots,order)};
}

// Older editions may already use one design four times. Rebalance only
// excess instances, in place, without changing titles or moving a story.
function balanceFives(zones:Zone[], fixed:(z:Zone)=>boolean) {
  for (const layoutId of fiveLayouts) {
    const alternative=layoutId==="five_news_balanced"?"five_news_secondary":"five_news_balanced";
    let remaining=Math.min(countDesign(zones,layoutId)-maxPerDesign,
      maxPerDesign-countDesign(zones,alternative));
    for (let i=zones.length-1;i>=0 && remaining>0;i--) {
      const z=zones[i];
      if (z.layoutId!==layoutId || fixed(z)) continue;
      const list=items(z.slots);
      if (list.length!==5) continue;
      zones[i]=changeLayout(z,alternative,list);
      remaining--;
    }
  }
}

// A live lead has priority over the previous game's follow-up. Match the
// complete score and both clubs of a finished game before swapping articles.
// This is a permutation of the five opening items, never a desk write.
function arrangePostMatch(layout:Layout,matches:readonly Match[]):Layout {
  const opening=layout.opening.slots;
  const lead=opening[0]?.item;
  const focus=openingMatchForLabel(lead?.label,matches);
  if (!lead || !focus || opening.length!==5 || !matches.some(m=>m.id===focus.id &&
    (m.status==="live" || m.status==="halftime" || (m.status==="scheduled" && focus.lineups)))) return layout;
  const rest=items(opening.slice(1));
  const results=rest.flatMap(story=>{
    const row=/^(?:(cronica|reacoes|arbitragem)\s*\|\s*)?([^|]+?)\s+(\d{1,2})\s*[-–—]\s*(\d{1,2})\s+([^|]+)$/.exec(plain(story.label));
    if (!row) return [];
    const fixture=openingMatchForLabel("ONZES | "+row[2]+"-"+row[5],matches);
    const game=fixture && matches.find(m=>m.id===fixture.id && m.status==="finished");
    if (!game || game.home_score!==Number(row[3]) || game.away_score!==Number(row[4])) return [];
    return [{story,game,kind:row[1]??"cronica"}];
  });
  const packages=results.filter(r=>r.kind==="cronica" && results.some(t=>t.game===r.game && t.kind!=="cronica"));
  if (packages.length!==1) return layout;
  const {story:report,game}=packages[0];
  const follow=results.filter(t=>t.game===game && t.kind!=="cronica")
    .sort((a,b)=>Number(a.kind==="arbitragem")-Number(b.kind==="arbitragem")).map(t=>t.story);
  const others=rest.filter(i=>i!==report && !follow.includes(i));
  const active=others.filter(i=>openingMatchForLabel(i.label,matches));
  const central=[lead,...active,...follow,...others.filter(i=>!active.includes(i))];
  const slots=[...distribute(opening.slice(0,4),central),...distribute(opening.slice(4),[report])];
  return slots.every((s,i)=>s===opening[i])?layout:{...layout,opening:{slots}};
}

// Recompose only the public edition. The desk's placements, article URLs,
// historical edition, live game, replays and other fixtures stay intact.
export function projectLigaPreviews(layout:Layout,matches:readonly Match[]) {
  layout=arrangePostMatch(layout,matches);
  const opening=layout.opening.slots;
  const all=[...items(opening),...items(layout.faixa.slots),...layout.zones.flatMap(z=>items(z.slots))];
  const confirmed=new Set(matches.filter(m=>["live","halftime","finished"].includes(m.status??"")).map(m=>m.id));
  for (const article of all) {
    const active=openingMatchForLabel(article.label,matches);
    if (active) confirmed.add(active.id);
  }
  const expired=(story:Story)=>{
    const id=previewMatch(story,matches);
    return !!id && confirmed.has(id);
  };
  const out=new Set(all.filter(expired));
  const links=new Set([...out].map(i=>publicEditorialLinkKey(i.linkUrl)).filter(Boolean));
  const keepLatest=(row:{time_label?:string|null;title?:string|null;subtitle?:string|null;link_url?:string|null})=>{
    const link=publicEditorialLinkKey(row.link_url);
    return !(link && links.has(link)) && !expired({...row,label:row.time_label});
  };
  const demote=(list:Item[])=>[...list.filter(i=>!out.has(i)),...list.filter(i=>out.has(i))];
  const fixed=(zone:Zone)=>!!zone.columnGroup || zone.layoutId==="five_news_column"
    || (layout.latest.destination.kind==="zone" && layout.latest.destination.zoneId===zone.zoneId);
  const zones=[...layout.zones];
  if (!out.size) {
    balanceFives(zones,fixed);
    const changed=zones.some((z,i)=>z!==layout.zones[i]);
    return {layout:changed?{...layout,zones}:layout,keepLatest};
  }
  const central=items(opening.slice(0,4)), side=opening[4]?.item;
  const rest=central.filter(i=>!out.has(i));
  const displaced=central.filter(i=>out.has(i));
  let context=side;
  const current=zones.filter(z=>plain(z.publicTitle)==="atualidade" && !fixed(z));
  // Process existing fives first. A five becoming four frees exactly one
  // instance of its design for a six becoming five, even farther up the page.
  const indexes=zones.map((_,i)=>i).sort((a,b)=>zones[a].slots.length-zones[b].slots.length);
  for (const index of indexes) {
    const zone=zones[index], list=items(zone.slots);
    if (fixed(zone)) {
      if (list.some(i=>out.has(i))) zones[index]={...zone,slots:distribute(zone.slots,demote(list))};
      continue;
    }
    if (current.length===1 && zone===current[0] && list.length===zone.slots.length) {
      // Exchange within the opening and Atualidade only. If every smaller
      // design is full, the displaced story can still move to the end.
      const exchange=(old:Item)=>{
        if (list.filter(a=>!out.has(a)).length<=4) return null;
        const i=list.findIndex(a=>!out.has(a) && !openingMatchForLabel(a.label,matches)
          && !/\b(?:antevisao|conferencia de imprensa|pre[- ]jogo)\b/.test(plain(a.label))
          && !/\d+\s*[-–]\s*\d+/.test(a.label??""));
        if (i<0) return null;
        const [replacement]=list.splice(i,1);
        list.push(old);
        return replacement;
      };
      if (side && out.has(side)) context=exchange(side)??side;
      while (displaced.length) {
        const replacement=exchange(displaced[0]);
        if (!replacement) break;
        rest.push(replacement);
        displaced.shift();
      }
    }
    if (list.some(i=>out.has(i))) zones[index]=compact(zone,list,out,zones);
  }
  balanceFives(zones,fixed);
  const slots=central.some(i=>out.has(i))
    ? distribute(opening.slice(0,4),[...rest,...displaced]) : opening.slice(0,4);
  if (opening[4]) slots.push(context===side ? opening[4] : {...opening[4],item:context?{...context,sortOrder:5}:null});
  const strip=items(layout.faixa.slots);
  const faixa=strip.some(i=>out.has(i)) ? {...layout.faixa,slots:distribute(layout.faixa.slots,demote(strip))} : layout.faixa;
  const settings = projectedHeadlineSettings(layout.settings, opening, slots);
  return {layout:{...layout,opening:{slots},settings,faixa,zones},keepLatest};
}
