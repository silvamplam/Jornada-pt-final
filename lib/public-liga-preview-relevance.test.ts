import assert from "node:assert/strict";
import test from "node:test";
import { previewMatch,projectLigaPreviews } from "./public-liga-preview-relevance";
import type { PublicMatchdayPhysicalItem as Item,PublicMatchdayPhysicalSnapshot as Layout } from "./public-matchday-physical";

const games=[
  ["rio","Rio Ave","Benfica"],["fam","Famalicão","FC Porto"],["bra","Braga","Académico de Viseu"],["scp","Sporting","Estoril Praia"],
].map(([id,h,a])=>({id,status:"scheduled",homeTeam:{name:h},awayTeam:{name:a,public_name:id==="scp"?"Estoril":a}})) as Parameters<typeof projectLigaPreviews>[1];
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
