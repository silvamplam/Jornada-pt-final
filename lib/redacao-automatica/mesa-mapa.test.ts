import assert from "node:assert/strict";
import test from "node:test";
import { createPhysicalDeskState } from "../editorial-matchday-live-layout-desk-state";
import { parseLiveLayoutZoneId,parseLiveLayoutBlockId } from "../editorial-matchday-live-layout-physical";
import { buildPhysicalDeskApplyPayload } from "../editorial-matchday-live-layout-physical-apply";
import { cells, issues, move, rail, review, unitTitle, type Board } from "./mesa-mapa";

const uuid=(i:number)=>"00000000-0000-4000-8000-"+String(i).padStart(12,"0");
function fixture():Board{
  const day={id:uuid(999),number:1,profile:"liga_portugal_v1",season:"2026/27",competition:"liga-portugal"};
  const now="2026-12-29T10:01:02.000Z";
  const zones=["Atualidade","1ª Liga","Porto","Benfica","Sporting","Internacional","Outros"].map((publicTitle,i)=>({
    id:parseLiveLayoutZoneId(uuid(300+i)),publicTitle,visualFamily:"six_news" as const,capacity:6,sortOrder:i+1,items:[],
  }));
  const blocks=zones.map((z,i)=>({kind:"zone" as const,id:parseLiveLayoutBlockId(uuid(400+i)),zoneId:z.id,sortOrder:i+1}));
  const bankItems=Array.from({length:47},(_,i)=>({
    id:uuid(i+1),sourceId:uuid(100+i),sourceType:"editorial_article",status:"active",label:null,title:"Peça "+(i+1),
    imageUrl:null,linkUrl:null,subtitle:null,automaticEligible:true,editoriallyWorkedAt:now,classification:null,
    continuitySourceMatchdayId:null,continuitySourceCompositionId:null,isExplicitBank:false,
  }));
  const desk=createPhysicalDeskState({
    matchdayId:day.id,stateToken:"a".repeat(32),zones,blocks:[...blocks,
      {kind:"latest",id:parseLiveLayoutBlockId(uuid(502)),sortOrder:8}],
    placements:bankItems.map((b,i)=>({bankItemId:b.id,id:uuid(600+i),...(i<5?{placementType:"opening" as const,zoneId:null}:
      {placementType:"zone" as const,zoneId:zones[Math.floor((i-5)/6)].id}),slotPosition:i<5?i+1:1+(i-5)%6,createdAt:now,updatedAt:now})),
    bankItems,memory:[],explicitBankItemIds:[],displacedBankItemIds:[],workedBankItemIds:bankItems.map(b=>b.id),
    physicalCutover:null,workspaceSettings:null,
  },{faixaPublicTitle:"",headlineTitleColor:null,latestZonePlacement:"top",latestZoneTitle:"Destaques na hora",
    videoModuleActive:false,roundupVideoHeading:"Vídeos",videoHighlightSectionTitle:"Destaque"});
  return {day,desk,receipt:null,through:now,path:"/",version:"b".repeat(32),marked:[],locked:[],projected:{},
    five:bankItems.slice(36,41).map(b=>({id:b.sourceId,title:b.title,time:"11:45"})),
    choiceVersion:null,hasFive:true,games:[],side:null,lastDecision:null};
}

test("A Faixa fica fora do mapa e a distribuição guardada na Mesa é preservada",()=>{
  const b=fixture(),current=b.desk.current;
  const kept={...current.placements[46],placementType:"faixa" as const,zoneId:null,slotPosition:44};
  const snapshot={...current,faixaSlotCount:44,placements:[...current.placements.slice(0,46),kept]};
  b.desk={...b.desk,current:snapshot,baseline:snapshot};
  assert.equal(cells(b).some(s=>s.target.placementType==="faixa"),false);
  assert.equal(cells(b)[5].name,"Atualidade · 1");
  assert.throws(()=>move(b,b,{kind:"place",item:uuid(2),target:"faixa//1"}));
  assert.throws(()=>move(b,b,{kind:"place",item:kept.bankItemId,target:"tray"}));
  const p=move(b,b,{kind:"zone",block:rail(b)[2][0].id,index:0});
  const saved=buildPhysicalDeskApplyPayload(b.day.profile,p.desk);
  assert.equal(saved.faixaSlotCount,44);
  assert.deepEqual(saved.placements.filter(s=>s.placementType==="faixa"),[kept]);
});
test("Abertura → Atualidade → Benfica → Abertura sem perder uma peça",()=>{
  const b=fixture(),all=cells(b);
  const p=move(b,b,{kind:"place",item:uuid(2),target:all[5].key});
  assert.deepEqual(p.desk.current.displacedBankItemIds,[uuid(6)]);
  assert.equal(issues(b,p).length,1);
  const q=move(b,p,{kind:"place",item:uuid(6),target:all[23].key});
  const final=move(b,q,{kind:"place",item:uuid(24),target:all[1].key});
  assert.deepEqual(issues(b,final),[]);
  assert.equal(review(b,final).length,3);
  assert.equal(cells(final)[23].id,uuid(6));
  assert.deepEqual(final.desk.current.displacedBankItemIds,[]);
  assert.equal(buildPhysicalDeskApplyPayload(b.day.profile,final.desk).placements.length,47);
  assert.equal(cells(b)[1].id,uuid(2));
});
test("Porto para primeiro, sem tocar nas restantes escolhas ou nos lugares do direto",()=>{
  const b=fixture(),porto=rail(b)[2][0];
  const p=move(b,b,{kind:"zone",block:porto.id,index:0});
  assert.equal(unitTitle(p,rail(p)[0]),"Porto");
  assert.deepEqual(cells(b),cells(p));
  b.locked=["opening//1"];
  assert.throws(()=>move(b,b,{kind:"place",item:uuid(1),target:"tray"}));
  assert.throws(()=>move(b,b,{kind:"place",item:uuid(7),target:"opening//1"}));
  assert.throws(()=>move(b,b,{kind:"place",item:"not-a-story",target:"opening//4"}));
});
test("Chamadas podem repetir a zona de clube e nunca a manchete",()=>{
  const b=fixture(),p=move(b,b,{kind:"pick",article:uuid(123),index:0});
  assert.deepEqual(cells(p),cells(b));
  assert.equal(issues(b,p).length,0);
  const q=move(b,p,{kind:"pick",article:uuid(100),index:0});
  assert.equal(issues(b,q).length,1);
});
