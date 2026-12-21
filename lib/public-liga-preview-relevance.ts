import { materializeEditorialVisualFamilySlots } from "./editorial-visual-families";
import { publicEditorialLinkKey } from "./public-four-news-latest-dedup";
import { openingMatchForLabel } from "./public-opening-score";
import type {
  PublicMatchdayPhysicalItem as Item, PublicMatchdayPhysicalSnapshot as Layout,
  PublicMatchdayPhysicalZone as Zone,
} from "./public-matchday-physical";
import type { PublicSeasonMatch } from "./public-matchday";

type Match = Pick<PublicSeasonMatch,"id"|"status"|"homeTeam"|"awayTeam">;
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
function smaller(zone:Zone,order:Item[]):Zone {
  const layoutId=order.length===5?"five_news_balanced":"four_news";
  const slots=materializeEditorialVisualFamilySlots(layoutId,order.map((item,i)=>({
    position:i+1,item:{...item,sortOrder:i+1},
  })));
  return slots.ok ? {...zone,layoutId,slots:slots.slots} : zone;
}

// Recompose only the public edition. The desk's placements, article URLs,
// historical edition, live game, replays and other fixtures stay intact.
export function projectLigaPreviews(layout:Layout,matches:readonly Match[]) {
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
  if (!out.size) return {layout,keepLatest};
  const demote=(list:Item[])=>[...list.filter(i=>!out.has(i)),...list.filter(i=>out.has(i))];
  const fixed=(zone:Zone)=>!!zone.columnGroup || zone.layoutId==="five_news_column"
    || (layout.latest.destination.kind==="zone" && layout.latest.destination.zoneId===zone.zoneId);
  let zones=layout.zones.map(z=>{
    const list=items(z.slots);
    if (!list.some(i=>out.has(i))) return z;
    const fresh=list.filter(i=>!out.has(i));
    if (!fixed(z) && fresh.length>=4 && fresh.length<z.slots.length) return smaller(z,fresh);
    return {...z,slots:distribute(z.slots,demote(list))};
  });
  const central=items(opening.slice(0,4)), side=opening[4]?.item;
  const rest=central.filter(i=>!out.has(i));
  const displaced=central.filter(i=>out.has(i));
  let context=side;
  // Only draw from Atualidade when a complete smaller layout can be formed.
  // No duplicate cards, arbitrary cross-club swaps or empty columns.
  const current=zones.filter(z=>plain(z.publicTitle)==="atualidade" && !fixed(z));
  if (current.length===1 && (displaced.length || (side && out.has(side)))) {
    const zone=current[0], list=items(zone.slots);
    const take=()=>{
      if (list.length<=4) return null;
      const i=list.findIndex(a=>!out.has(a) && !openingMatchForLabel(a.label,matches)
        && !/\b(?:antevisao|conferencia de imprensa|pre[- ]jogo)\b/.test(plain(a.label))
        && !/\d+\s*[-–]\s*\d+/.test(a.label??""));
      return i<0?null:list.splice(i,1)[0];
    };
    if (side && out.has(side)) context=take()??side;
    while(displaced.length) {
      const replacement=take();
      if (!replacement) break;
      rest.push(replacement);
      displaced.shift();
    }
    if (list.length!==items(zone.slots).length) zones=zones.map(z=>z===zone?smaller(zone,list):z);
  }
  const slots=displaced.length || central.some(i=>out.has(i))
    ? distribute(opening.slice(0,4),[...rest,...displaced]) : opening.slice(0,4);
  if (opening[4]) slots.push(context===side ? opening[4] : {...opening[4],item:context?{...context,sortOrder:5}:null});
  const strip=items(layout.faixa.slots);
  const faixa=strip.some(i=>out.has(i)) ? {...layout.faixa,slots:distribute(layout.faixa.slots,demote(strip))} : layout.faixa;
  return {layout:{...layout,opening:{slots},faixa,zones},keepLatest};
}
