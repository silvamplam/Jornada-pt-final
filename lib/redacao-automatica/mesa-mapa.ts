import {
  movePhysicalDeskItemToSlot, movePhysicalDeskItemToDisplaced, movePhysicalDeskRailBlock,
  type PhysicalDeskPlacement, type PhysicalDeskSlotTarget, type PhysicalDeskState
} from "../editorial-matchday-live-layout-desk-state";
import { collapseColumnGroupUnits } from "../editorial-column-groups";
import { validFive } from "../live-opening-picks";

export type Mark={id:string;title:string;fresh:boolean;revised:boolean;picture:boolean};
export type Link={id:string;title:string;time:string};
export type Board={
  day:{id:string;season:string;number:number;profile:string;competition:string};
  path:string;version:string;receipt:string|null;through:string|null;
  desk:PhysicalDeskState;five:Link[];choiceVersion:string|null;hasFive:boolean;
  games:{pair:string;time:string;title:string}[];
  marked:Mark[]; locked:string[]; projected:Record<string,string|null>;
  side:{article:string;title:string|null;related:string[]}|null;
  lastDecision:{at:string;actor:string;moves:string[]}|null;
};
export type Plan={desk:PhysicalDeskState;five:Link[]};
export type Move={kind:"zone";block:string;index:number}|{kind:"place";item:string;target:string}|{kind:"pick";article:string;index:number};
export const key=(p:PhysicalDeskSlotTarget|PhysicalDeskPlacement)=>[p.placementType,p.zoneId??"",p.slotPosition].join("/");
export function rail({desk:{current:c}}:Plan){
  return collapseColumnGroupUnits([...c.blocks].sort((a,b)=>a.sortOrder-b.sortOrder),c.columnGroups??[],
    b=>b.kind==="zone"?b.zoneId:null).filter(([b])=>b.kind!=="latest");
}
export function unitTitle(plan:Plan,unit:ReturnType<typeof rail>[number]){
  const c=plan.desk.current;
  const b=unit[0];
  return b.kind==="zone" ? c.columnGroups?.find(g=>g.zoneIds.includes(b.zoneId))?.publicTitle ||
    c.zones.find(z=>z.id===b.zoneId)?.publicTitle || "Zona sem título" : c.presentation.roundupVideoHeading||"Vídeo";
}
export function cells(plan:Plan){
  const c=plan.desk.current;
  const slots:{target:PhysicalDeskSlotTarget;name:string;key:string;id:string|null}[]=[];
  const placed=new Map(c.placements.map(p=>[key(p),p.bankItemId]));
  function add(target:PhysicalDeskSlotTarget,name:string){
    slots.push({target,name,key:key(target),id:placed.get(key(target))??null});
  }
  ["Manchete","Abertura 1","Abertura 2","Abertura 3","Direita"].forEach((name,i)=>
    add({placementType:"opening",zoneId:null,slotPosition:i+1},name));
  for(let i=1;i<=c.faixaSlotCount;i++) add({placementType:"faixa",zoneId:null,slotPosition:i},(c.presentation.faixaPublicTitle||"Faixa")+" · "+i);
  for(const z of c.zones) for(let i=1;i<=z.capacity;i++)
    add({placementType:"zone",zoneId:z.id,slotPosition:i},(z.publicTitle||"Zona")+" · "+i);
  if(c.presentation.videoModuleActive||c.placements.some(p=>p.placementType==="video_highlight"))
    add({placementType:"video_highlight",zoneId:null,slotPosition:1},c.presentation.videoHighlightSectionTitle||"Vídeo");
  return slots;
}
export function positions(board:Board,plan:Plan){
  return cells(plan).map(c=>({...c,visible:Object.hasOwn(board.projected,c.key)?board.projected[c.key]:c.id,
    fixed:board.locked.includes(c.key)}));
}
export function shownTitle(board:Board,slot:string,source:string,fallback:string){
  return slot==="opening//5"&&board.side?.article===source&&board.side.title || fallback;
}
function reject():never{throw new Error("map-move");}
export function move(board:Board,plan:Plan,cmd:Move):Plan{
  const c=plan.desk.current;
  let desk=plan.desk;
  if(cmd.kind==="zone"){
    const units=rail(plan);
    const from=units.findIndex(([b])=>b.id===cmd.block);
    if(from<0||!Number.isInteger(cmd.index)||cmd.index<0||cmd.index>=units.length)return reject();
    const id=units[from][0].id;
    for(let i=0;i<Math.abs(from-cmd.index);i++)desk=movePhysicalDeskRailBlock(desk,id,from>cmd.index?"up":"down");
    if(rail({...plan,desk})[cmd.index]?.[0].id!==id)return reject();
  }else if(cmd.kind==="place"){
    const slots=cells(plan), src=slots.find(s=>s.id===cmd.item);
    const item=c.bankItems.find(i=>i.id===cmd.item);
    if(!item||item.status!=="active"||item.sourceType!=="editorial_article"||
      (src?board.locked.includes(src.key):!c.displacedBankItemIds.includes(cmd.item))) return reject();
    if(cmd.target==="tray"){
      if(!src) return reject();
      desk=movePhysicalDeskItemToDisplaced(desk,cmd.item);
    }else{
      const dest=slots.find(s=>s.key===cmd.target);
      if(!dest||board.locked.includes(dest.key)) return reject();
      desk=movePhysicalDeskItemToSlot(desk,cmd.item,dest.target);
    }
  }else if(cmd.kind==="pick"){
    if(!board.hasFive||!Number.isInteger(cmd.index)||cmd.index<0||cmd.index>4||!cmd.article)return reject();
    const five=[...plan.five],at=five.findIndex(p=>p.id===cmd.article);
    if(at>=0) [five[cmd.index],five[at]]=[five[at],five[cmd.index]];
    else{
      const item=c.bankItems.find(b=>b.sourceId===cmd.article&&b.sourceType==="editorial_article"&&b.status==="active");
      if(!item||!c.placements.some(p=>p.bankItemId===item.id))return reject();
      five[cmd.index]={id:item.sourceId,title:item.title,time:""};
    }
    return {desk,five};
  }else return reject();
  // Undo replays commands. Do not retain nested copies of the whole desk.
  return {desk:{...desk,history:[]},five:plan.five};
}
export function changedFive(board:Board,plan:Plan){
  return board.five.some((row,i)=>row.id!==plan.five[i]?.id);
}
export function issues(board:Board,plan:Plan){
  const open=cells(board).filter(s=>s.id),slots=cells(plan);
  const errors=open.filter(s=>!slots.some(q=>q.key===s.key&&q.id)).map(s=>"Preenche "+s.name);
  const side=slots.find(q=>q.key==="opening//5");
  if(side?.id&&open.find(q=>q.key==="opening//5")?.id!==side.id){
    const label=plan.desk.current.bankItems.find(i=>i.id===side.id)?.label??"";
    if(/(^|[|])\s*(?:cr[oó]nica|onzes(?: oficiais)?|(?:em )?direto|ao vivo)\s*(?:[|]|$)/i.test(label))
      errors.push("Escolhe uma peça autónoma para a direita. O jogo fica na manchete ou nas três chamadas inferiores.");
  }
  if(board.hasFive){
    const ids=plan.five.map(p=>p.id);
    if(changedFive(board,plan)&&!validFive(ids))errors.push("Escolhe cinco artigos publicados diferentes.");
    for(const slot of positions(board,plan).filter(s=>s.target.placementType==="opening")){
      const article=plan.desk.current.bankItems.find(i=>i.id===slot.visible)?.sourceId;
      if(article && (ids.includes(article) || (slot.key==="opening//5" && board.side?.article===article &&
         board.side.related.some(id=>ids.includes(id)))))errors.push("Substitui a chamada repetida em "+slot.name+".");
    }
  }
  return errors;
}
export function review(board:Board,plan:Plan){
  const before=positions(board,board),after=positions(board,plan),c=plan.desk.current;
  const list:string[]=[];
  const units=rail(board);
  rail(plan).forEach((unit,i)=>{
    const from=units.findIndex(([b])=>b.id===unit[0].id);
    if(from!==i)list.push(unitTitle(plan,unit)+" · "+(from+1)+".ª → "+(i+1)+".ª zona");
  });
  const title=(id:string|null)=>c.bankItems.find(i=>i.id===id)?.title||"Lugar livre";
  after.forEach((s,i)=>{
    if(s.visible!==before[i].visible)list.push(s.name+" · "+title(before[i].visible)+" → "+title(s.visible));
  });
  for(const id of c.displacedBankItemIds)if(!board.desk.current.displacedBankItemIds.includes(id))list.push("Passagem · "+title(id));
  plan.five.forEach((r,i)=>{
    if(board.five[i]?.id!==r.id)list.push("Chamada "+(i+1)+" · "+board.five[i].title+" → "+r.title);
  });
  return list;
}
