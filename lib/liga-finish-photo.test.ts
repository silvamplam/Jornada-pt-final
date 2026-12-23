import assert from "node:assert/strict";
import test from "node:test";
import type { Fixture } from "./liga-match-automation";
import { closingArticle, closingCandidate, closingGallery, verifyClosingBytes } from "./liga-finish-photo";

const story={id:"story",label:"Sporting 3-1 Estoril",version:"2026-12-22T22:43:00Z",
  closeTitle:"Luis Guilherme completa a reviravolta do Sporting",image:"foto",caption:"Um lance."};
const match:Fixture={home:"Sporting",away:"Estoril Praia",id:"m",matchday_id:"d",status:"finished",
  season:"2026/27",round_no:15,kickoff_at:"2026-12-22T20:45:00Z",home_score:3,away_score:1,live_revision:1,
  live_started_at:null,is_clock_running:false,minute:90,live_base_minute:null,
  coverage:{linked:true,article:story.id},archive:[story]};
const page="https://www.abola.pt/galeria/reviravolta-do-sporting-frente-ao-estoril-2026122220324681993";
const src="https://sportal365images.com/process/smp-images-production/abola.pt/22122026/298f6e2b-5af9-4b05-aac1-ba50221708bc.jpg";
const title="A reviravolta do Sporting frente ao Estoril";
const gallery='<link rel="canonical" href="'+page+'"><meta property="og:title" content="'+title+
  '"><meta property="og:description" content="Vitória por 3-1"><script type="application/ld+json">'+
  JSON.stringify({"@graph":[{"@type":"WebPage",url:page,name:title,dateModified:"2026-12-22T22:48:00Z"}]})+
  '</script><img src="'+src+'" alt="Jogadores do Sporting festejam o golo de Luís Guilherme - Foto: Ana Silva">';
const now=new Date("2026-12-22T22:49:00Z");
function fields(by="Ana Silva",time="221700+0000") {
  const rows=Buffer.concat([["55","20261222"],["60",time],["80",by]].map(
    ([k,v])=>Buffer.concat([Buffer.from([28,2,+k,0,v.length]),Buffer.from(v)])));
  const prefix=Buffer.from([56,66,73,77,4,4,0,0,0,0,0,0]);
  prefix.writeUInt32BE(rows.length,8);
  return Buffer.concat([prefix,rows]);
}
test("só a crónica ligada pode receber o festejo do autor do golo que dá título à peça",()=>{
  assert.equal(closingGallery(match,'<a href="'+page+'"></a>'),page);
  const photo=closingCandidate(match,page,gallery,now);
  assert(photo);
  assert.equal(photo.source.url,src);
  assert.match(photo.caption,/festejam o golo de Luís Guilherme/);
  assert(verifyClosingBytes(match,story,photo,fields()));
  assert(!verifyClosingBytes(match,story,photo,fields("Ana Ramos")));
  assert(!verifyClosingBytes(match,story,photo,fields("Ana Silva","143300+0000")));
  assert(!verifyClosingBytes(match,story,photo));
});
test("recusa imagens de outro dia, interveniente, marcador ou golo anulado",()=>{
  for (const html of [gallery.replace("3-1","2-1"),gallery.replace("22122026","21122026"),
    gallery.replace("Luís Guilherme","Zalazar"),gallery.replace("golo de","golo anulado de"),
    gallery.replace("Jogadores do Sporting","Jogadores do Estoril"),gallery.replace("festejam","disputam"),
    gallery.replace("Foto:","Arquivo:"),gallery.replace("22:48","23:48"),gallery.replace("galeria/","noticia/")])
    assert.equal(closingCandidate(match,page,html,now),null);
  assert.equal(closingArticle({...match,coverage:{linked:false,article:"story"}}),null);
  assert.equal(closingArticle({...match,home_score:2}),null);
  assert.equal(closingArticle({...match,archive:[story,story]}),null);
  assert.equal(closingArticle({...match,status:"halftime"}),null);
});
