"use server";

import { revalidatePath } from "next/cache";
import { readVersionedRpc } from "@/lib/supabase-versioned-read";
import { writeSupabaseAdminReturning } from "@/lib/supabase";
import { buildLiveLayoutWorkspaceStateV22, type MatchdayLiveLayoutWorkspaceReaderRowV22 } from "@/lib/editorial-matchday-live-layout-workspace-v22";
import { createPhysicalDeskState, physicalDeskHasChanges } from "@/lib/editorial-matchday-live-layout-desk-state";
import { buildPhysicalDeskApplyPayload, physicalDeskApplyRpcArguments } from "@/lib/editorial-matchday-live-layout-physical-apply";
import { buildPublicMatchdayPhysicalSnapshot, type PublicMatchdayPhysicalArticleRow } from "@/lib/public-matchday-physical";
import { projectLigaPreviews } from "@/lib/public-liga-preview-relevance";
import { openingMatchForLabel } from "@/lib/public-opening-score";
import { excludeSelectedEditorialItemsFromLatest, publicEditorialLinkKey } from "@/lib/public-four-news-latest-dedup";
import { orderedOpening, type OpeningChoice, type OpeningSelection } from "@/lib/live-opening-picks";
import { publicPath } from "@/lib/redacao-automatica/mesa-edicao";
import { cells, changedFive, issues, move, review, type Board, type Move, type Plan } from "@/lib/redacao-automatica/mesa-mapa";
import { mesaActor } from "../revisao.server";

type Fixture=Parameters<typeof projectLigaPreviews>[1][number]&{kickoff:string|null};
type Raw=Pick<Board,"day"|"receipt"|"through"|"marked"|"lastDecision">&{
  workspace:MatchdayLiveLayoutWorkspaceReaderRowV22; fixtures:Fixture[];
  articles:PublicMatchdayPhysicalArticleRow[];right:Board["side"];picks:OpeningSelection|null;latest:OpeningChoice[];
};
type Response={data:Board;saved?:string;note?:string}|{error:string};
const time=new Intl.DateTimeFormat("pt-PT",{timeZone:"Europe/Lisbon",hour:"2-digit",minute:"2-digit"});
async function current():Promise<Board>{
  const row=await readVersionedRpc<Raw>("rpc/newsroom_viva_map_v1?p_format=1");
  if(!row?.payload?.workspace)throw new Error("map-data");
  const {day,receipt,through,workspace,articles,latest,fixtures,picks,marked,right,lastDecision}=row.payload;
  const w=buildLiveLayoutWorkspaceStateV22(day.id,workspace);
  const state=createPhysicalDeskState(w);
  const pub=buildPublicMatchdayPhysicalSnapshot(w,articles);
  const {layout,keepLatest}=projectLigaPreviews(pub,fixtures);
  const bySource=new Map(articles.map(a=>[a.id,a]));
  const show=new Set([...state.current.placements.map(p=>p.bankItemId),...state.current.displacedBankItemIds]);
  // The client needs only placed items and the shared tray. Rebuild the
  // complete authoritative workspace on the server for every commit.
  const bank=state.current.bankItems.map(b=>{
    const a=bySource.get(b.sourceId);
    return a?{...b,title:a.title||b.title,imageUrl:a.image_url,label:a.label,linkUrl:"/noticias/"+a.slug}:b;
  });
  const snapshot={...state.current,bankItems:bank};
  const desk={...state,current:snapshot,baseline:snapshot};
  const projected:Board["projected"]={},locked:string[]=[];
  for(const s of cells({desk,five:[]})){
    const p=s.target;
    const slot=(p.placementType==="opening"?layout.opening.slots:p.placementType==="faixa"?layout.faixa.slots:
      p.placementType==="zone"?layout.zones.find(z=>z.zoneId===p.zoneId)?.slots:null)?.find(x=>x.position===p.slotPosition);
    if(!slot)continue;
    const item=slot.item;
    const visible=item?bank.find(b=>show.has(b.id)&&b.sourceId===item.sourceId)?.id??null:null;
    if(visible!==s.id){projected[s.key]=visible;locked.push(s.key);}
    else if(item&&openingMatchForLabel(item.label,fixtures))locked.push(s.key);
  }
  const dest=layout.latest.destination;
  const hasFive=dest.kind==="headline";
  const adjacent=hasFive ? layout.opening.slots:dest.kind==="zone"?layout.zones.find(z=>z.zoneId===dest.zoneId)?.slots??[]:[];
  const adjacentItems=adjacent.flatMap(s=>s.item?[s.item]:[]);
  const list=hasFive&&picks?orderedOpening(picks.items,latest,picks.unavailable):latest;
  const five=dest.kind==="hidden"?[]:excludeSelectedEditorialItemsFromLatest(list.filter(n=>keepLatest({
    link_url:n.linkUrl,title:n.title,time_label:n.time
  })),adjacentItems).slice(0,5).map(n=>({
    id:n.id||bank.find(b=>b.linkUrl&&publicEditorialLinkKey(b.linkUrl)===publicEditorialLinkKey(n.linkUrl))?.sourceId||"",
    title:n.title,time:n.time??""
  }));
  const games=fixtures.map(g=>{
    const team=(t:Fixture["homeTeam"])=>t?.code||t?.short_name||t?.name||"–";
    return {pair:team(g.homeTeam)+" "+team(g.awayTeam),title:(g.homeTeam?.name||"")+" – "+(g.awayTeam?.name||""),
      time:g.home_score!=null&&g.away_score!=null&&["live","finished","halftime"].includes(g.status??"")
        ?g.home_score+"–"+g.away_score:g.kickoff?time.format(new Date(g.kickoff)):"–"};
  });
  return {day,receipt,through,marked,lastDecision,version:row.revision,path:publicPath(day),desk,
    games,projected,locked,side:right,hasFive:hasFive&&five.length===5,five,choiceVersion:picks?.revision??null};
}
function view(board:Board):Board{
  const c=board.desk.current;
  const keep=new Set([...c.placements.map(p=>p.bankItemId),...c.displacedBankItemIds]);
  const lean={...c,
    workedBankItemIds:c.workedBankItemIds.filter(id=>keep.has(id)),
    explicitBankItemIds:c.explicitBankItemIds.filter(id=>keep.has(id)),
    memory:c.memory.filter(m=>keep.has(m.bankItemId)),bankItems:c.bankItems.filter(b=>keep.has(b.id)).map(b=>({...b,subtitle:null}))};
  return {...board,desk:{...board.desk,current:lean,baseline:lean}};
}
export async function getMap():Promise<Response>{
  try{await mesaActor();return {data:view(await current())};}
  catch{return {error:"Não foi possível ler a composição da jornada viva. Confere a sessão e a Mesa."};}
}
export async function applyMap(version:string,commands:Move[]):Promise<Response>{
  let saved="";
  try{
    const actor=await mesaActor();
    if(!Array.isArray(commands)||commands.length<1||commands.length>120||!/^[a-f0-9]{32}$/.test(version))
      throw new Error("map-move");
    const board=await current();
    if(board.version!==version)throw new Error("map-stale");
    const plan=commands.reduce<Plan>((p,cmd)=>move(board,p,cmd),board);
    const changes=review(board,plan);
    if(!changes.length||issues(board,plan).length)throw new Error("map-move");
    const payload=physicalDeskHasChanges(plan.desk)?physicalDeskApplyRpcArguments(board.day.id,
      buildPhysicalDeskApplyPayload(board.day.profile,plan.desk)):null;
    const rows=await writeSupabaseAdminReturning<{saved:string}>("rpc/newsroom_apply_viva_map_v1",{
      method:"POST",body:JSON.stringify({p_day:board.day.id,p_version:version,p_physical:payload,
        p_five:changedFive(board,plan)?plan.five.map(r=>r.id):null,p_expected:board.choiceVersion,
        p_actor:actor,p_movements:changes})
    });
    saved=rows[0]?.saved;
    if(!saved)throw new Error("map-response");
    revalidatePath(board.path);
    const actual=await current();
    if(actual.day.id!==board.day.id)throw new Error("map-stale");
    const mismatch=review(actual,plan).length>0;
    return {data:view(actual),saved,note:mismatch?
      "Gravado. Há diferenças na composição atual. Confere os lugares automáticos antes de voltar a editar.":"Distribuição publicada e relida."};
  }catch(e){
    const reason=e instanceof Error?e.message:"";
    return {error:saved?"Gravado. Não foi possível confirmar a composição seguinte. Relê o mapa sem repetir a publicação.":
      /map-stale|picks-stale|picks-day/.test(reason)?"A página mudou. Relê o mapa antes de decidir. As alterações deste separador não foram aplicadas.":
      /map-move|picks-conflict|picks-invalid/.test(reason)?"Movimento incompatível com a distribuição atual. Revê os lugares e as cinco chamadas.":
      "Sem confirmação. Consulta a composição atual e o recibo antes de tentar outra vez."};
  }
}
