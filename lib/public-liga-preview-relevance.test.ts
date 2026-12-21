import assert from "node:assert/strict";
import test from "node:test";
import { previewMatch,projectLigaPreviews } from "./public-liga-preview-relevance";
import type { PublicMatchdayPhysicalItem as Item,PublicMatchdayPhysicalSnapshot as Layout } from "./public-matchday-physical";

const team=(name:string)=>({id:name,name,short_name:name,slug:name,country:null,logo_url:null,primary_color:null});
const games=[
  ["rio","Rio Ave","Benfica"],["fam","Famalicão","FC Porto"],["bra","Braga","Académico de Viseu"],["scp","Sporting","Estoril Praia"],
].map(([id,h,a])=>({id,status:"scheduled",homeTeam:team(h),awayTeam:{...team(a),public_name:id==="scp"?"Estoril":a}}));
const item=(id:string,label:string|null=null,title=id,subtitle="Outro assunto"):Item=>({
  id,sourceId:id,sortOrder:1,label,title,subtitle,imageUrl:"/photo/"+id,linkUrl:"/noticias/"+id,author:null,publishedAt:null,
});
const lineups=item("rio","ONZES | Rio Ave-Benfica");
const vasco=item("vasco","CONFERÊNCIA DE IMPRENSA | Antevisão do Rio Ave-Benfica","Vasco Seabra quer atacar o Benfica para defender melhor");
const ricardo=item("ricardo","CONFERÊNCIA DE IMPRENSA | Antevisão do Famalicão-Porto","Ricardo Silva recupera Mathias e quer bater o líder");
const broad=item("gambor","CONFERÊNCIA DE IMPRENSA | Antevisão do Braga-Académico de Viseu","Gambor vai ser operado e Pinheiro não pede outro central","Também falha a visita a Braga.");
const franco=item("braga",broad.label,"Franclim pede a maior assistência desde que chegou ao Braga");
const away=item("giao","CONFERÊNCIA DE IMPRENSA | Antevisão do Sporting-Estoril","Gião compara os 20 golos de Begraoui com os 28 de Suárez");
const slots=(list:Item[])=>list.map((i,n)=>({item:{...i,sortOrder:n+1},position:n+1,key:"slot"+n,role:"role"+n}));
const order=(list:readonly {item:Item|null}[])=>list.map(s=>s.item?.id);
function edition(first:Item=lineups) {
  return {opening:{slots:slots([first,vasco,item("porto","ANTEVISÃO | Famalicão-Porto"),item("sporting","ANTEVISÃO | Sporting-Estoril"),item("sorteio")])},
    faixa:{slots:[]},latest:{destination:{kind:"headline"}},
    zones:[{zoneId:"news",publicTitle:"Atualidade",layoutId:"six_news",slots:slots([item("incidentes"),ricardo,item("var"),franco,broad,item("verdade")])},
      {zoneId:"sporting",publicTitle:"Sporting",layoutId:"five_news_balanced",slots:slots([away,item("a"),item("b"),item("c"),item("d")])}]} as unknown as Layout;
}

test("a hora não retira antevisões nem as confunde com um jogo de outra prova ou com o visitado invertido",()=>{
  const layout=edition(item("marco","ANTEVISÃO | Rio Ave-Benfica"));
  assert.equal(projectLigaPreviews(layout,games).layout,layout);
  assert.equal(previewMatch(vasco,games),"rio");
  assert.equal(previewMatch({...vasco,label:"ANTEVISÃO | Benfica-Rio Ave"},games),null);
  assert.equal(previewMatch({...vasco,label:"TAÇA | Rio Ave-Benfica"},games),null);
  assert.equal(previewMatch(vasco,[...games,games[0]]),null);
  assert.equal(previewMatch({...vasco,label:"RIO AVE | Liga Portugal"},games),null);
  assert.equal(previewMatch({...vasco,label:"REAÇÕES | Rio Ave 1-0 Benfica"},games),null);
});

test("J15 com onzes retira a outra antevisão e conserva o direto, a lateral, os jogos seguintes e a Mesa",()=>{
  const input=edition();
  const saved=JSON.stringify(input);
  const {layout,keepLatest}=projectLigaPreviews(input,games);
  assert.equal(JSON.stringify(input),saved);
  assert.deepEqual(order(layout.opening.slots),["rio","porto","sporting","incidentes","sorteio"]);
  assert.deepEqual(order(layout.zones[0].slots),["ricardo","var","braga","gambor","verdade"]);
  assert.equal(layout.zones[0].layoutId,"five_news_balanced");
  assert.equal(layout.zones[1],input.zones[1]);
  assert.equal(keepLatest({time_label:"12:20 · "+vasco.label,title:vasco.title}),false);
  assert.equal(keepLatest({link_url:"https://www.jornada.pt/noticias/vasco?x=1"}),false);
  assert.equal(keepLatest({time_label:"12:20 · "+ricardo.label,title:ricardo.title}),true);
  assert.equal(keepLatest({link_url:lineups.linkUrl}),true);
  const ids=[...order(layout.opening.slots),...layout.zones.flatMap(z=>order(z.slots))];
  assert.equal(new Set(ids).size,ids.length);
  assert(!ids.includes(undefined));
});

test("uma operação, o mercado e uma comparação de épocas continuam a justificar uma peça",()=>{
  const active=games.map(g=>({...g,status:"live"}));
  assert.equal(previewMatch(broad,active),null);
  assert.equal(previewMatch(away,active),null);
  assert.equal(previewMatch({...ricardo,title:"Treinador quer ganhar mas fala do mercado"},active),null);
  assert.equal(previewMatch({...vasco,title:"Barreiro de fora e em dúvida para o dérbi"},active),null);
  const {layout}=projectLigaPreviews(edition(),active);
  assert.deepEqual(order(layout.zones[0].slots),["incidentes","var","gambor","verdade"]);
  assert.equal(layout.zones[0].layoutId,"four_news");
  assert.equal(order(layout.zones[1].slots)[0],"giao");
});

test("numa grelha de quatro ou num conjunto de colunas o pré-jogo recua e a estrutura mantém-se",()=>{
  const input=edition(item("rio","DIRETO | Rio Ave-Benfica"));
  const grid={...input.zones[0],layoutId:"four_news" as const,slots:slots([vasco,item("1"),item("2"),item("3")])};
  const col={...input.zones[1],layoutId:"five_news_column" as const,slots:slots([item("old","ONZE PROVÁVEL | Rio Ave-Benfica"),item("5"),item("6"),item("7"),item("8")])};
  const {layout}=projectLigaPreviews({...input,opening:{slots:input.opening.slots.map((s,i)=>i===1?{...s,item:item("novidade")}:s)},zones:[grid,col]},games);
  assert.deepEqual(order(layout.zones[0].slots),["1","2","3","vasco"]);
  assert.equal(layout.zones[1].layoutId,"five_news_column");
  assert.deepEqual(order(layout.zones[1].slots),["5","6","7","8","old"]);
});

function fullPage(balanced:number,secondary:number) {
  const page=edition();
  const group=(layoutId:"five_news_balanced"|"five_news_secondary",n:number)=>
    Array.from({length:n},(_,i)=>{
      const zoneId=layoutId+i;
      return {...page.zones[1],zoneId,layoutId,publicTitle:zoneId,
        slots:slots(Array.from({length:5},(_,j)=>item(zoneId+"-"+j)))};
    });
  const col={...page.zones[1],layoutId:"five_news_column" as const};
  return {...page,zones:[page.zones[0],...group("five_news_balanced",balanced),
    ...group("five_news_secondary",secondary),col]};
}

test("J15 admite três zonas de cada desenho de cinco. A quarta do mesmo desenho usa o outro",()=>{
  for (const [balanced,secondary,expected] of [
    [3,0,"five_news_secondary"],[3,2,"five_news_secondary"],[2,3,"five_news_balanced"],
  ] as const) {
    const input=fullPage(balanced,secondary);
    const {layout}=projectLigaPreviews(input,games);
    const news=layout.zones[0];
    assert.equal(news.layoutId,expected);
    assert.equal(news.slots.length,5);
    assert.equal(news.slots[0].key,expected==="five_news_secondary"?"dominant":"secondary_3");
    assert.equal(layout.zones.filter(z=>z.layoutId==="five_news_balanced").length,3);
    assert.equal(layout.zones.filter(z=>z.layoutId==="five_news_secondary").length,secondary+(balanced===3?1:0));
    assert.deepEqual(order(news.slots),["ricardo","var","braga","gambor","verdade"]);
    assert.equal(layout.zones.at(-1),input.zones.at(-1));
    assert.equal(order(layout.opening.slots)[3],"incidentes");
  }
});

test("com três mais três, a chamada recua sem criar a sétima zona de cinco ou repetir artigos",()=>{
  const {layout,keepLatest}=projectLigaPreviews(fullPage(3,3),games);
  const news=layout.zones[0];
  assert.equal(news.layoutId,"six_news");
  assert.equal(order(news.slots).at(-1),"vasco");
  assert.equal(keepLatest({link_url:vasco.linkUrl}),false);
  assert.equal(order(layout.opening.slots)[3],"incidentes");
  const list=[...order(layout.opening.slots),...layout.zones.flatMap(z=>order(z.slots))];
  assert.equal(new Set(list).size,list.length);
  assert(!list.includes(undefined));
});

test("uma zona abaixo que passa a quatro liberta o respetivo formato de cinco para Atualidade",()=>{
  const page=fullPage(3,3);
  const zone=page.zones[4];
  const zones=page.zones.map(z=>z===zone?{...z,slots:slots([
    item("other","ONZE PROVÁVEL | Rio Ave-Benfica"),item("b"),item("c"),item("d"),item("e")])}:z);
  const {layout}=projectLigaPreviews({...page,zones},games);
  assert.equal(layout.zones[0].layoutId,"five_news_secondary");
  assert.equal(layout.zones[4].layoutId,"four_news");
  assert.equal(layout.zones.filter(z=>z.layoutId==="five_news_secondary").length,3);
  assert.equal(layout.zones.filter(z=>z.layoutId==="five_news_balanced").length,3);
});

test("quatro mais duas e duas mais quatro ficam três mais três, sem mudar notícia, ordem ou título",()=>{
  for (const [balanced,secondary] of [[4,2],[2,4],[5,1],[0,6],[3,3]]) {
    const page=fullPage(balanced,secondary);
    const input={...page,opening:edition(item("top")).opening};
    const {layout}=projectLigaPreviews(input,games);
    for (const id of ["five_news_balanced","five_news_secondary"]) {
      assert.equal(layout.zones.filter(z=>z.layoutId===id).length,3);
    }
    const contents=(p:Layout)=>p.zones.map(z=>[z.zoneId,z.publicTitle,order(z.slots)]);
    assert.deepEqual(contents(layout),contents(input));
    assert.equal(layout.zones.at(-1),input.zones.at(-1));
    assert.equal(layout===input,balanced===3);
    assert.equal(projectLigaPreviews(layout,games).layout,layout);
  }
});

test("o direto mantém a manchete, a crónica fica à direita e o pós-jogo fica por baixo",()=>{
  const report=item("cronica","Rio Ave 2-5 Benfica");
  const coach=item("marco","REAÇÕES | Rio Ave 2-5 Benfica");
  const other=item("seabra","REAÇÕES | Rio Ave 2-5 Benfica");
  const review=item("casos","ARBITRAGEM | Rio Ave 2-5 Benfica");
  const lead=item("porto","DIRETO | Famalicão-Porto");
  const make=(rest:Item[])=>({...edition(),opening:{slots:slots([lead,...rest])}} as unknown as Layout);
  for (const status of ["live","halftime"]) {
    const current=games.map(g=>g.id==="rio"?{...g,status:"finished",home_score:2,away_score:5}:g.id==="fam"?{...g,status}:g);
    const input=make([report,coach,item("sporting"),other]);
    const saved=JSON.stringify(input);
    const result=projectLigaPreviews(input,current).layout;
    assert.deepEqual(order(result.opening.slots),["porto","marco","seabra","sporting","cronica"]);
    assert.equal(JSON.stringify(input),saved);
    assert.deepEqual(result.opening.slots.map(s=>s.item?.sortOrder),[1,2,3,4,5]);
    const complete=projectLigaPreviews(make([report,coach,review,other]),current).layout;
    assert.deepEqual(order(complete.opening.slots),["porto","marco","seabra","casos","cronica"]);
    assert.deepEqual(order(projectLigaPreviews(complete,current).layout.opening.slots),order(complete.opening.slots));
    const wrong=make([report,item("outra","REAÇÕES | Rio Ave 2-4 Benfica"),item("b"),item("c")]);
    for (const sample of [wrong,make([report,item("outra","REAÇÕES | Benfica 5-2 Rio Ave"),item("b"),item("c")])])
      assert.deepEqual(order(projectLigaPreviews(sample,current).layout.opening.slots),order(sample.opening.slots));
  }
});
