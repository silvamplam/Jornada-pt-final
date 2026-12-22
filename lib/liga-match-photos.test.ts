import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { publishLivePhotos } from "./liga-match-photos.server";
import type { ImageFreezeTransport } from "./editorial-image-freeze.server";
import { photoPages, photoCandidates, mediaId, type Archive } from "./liga-match-photos";
import { archiveFor, livePhotoSources, livePhotoProof, photoCaption, verifiedCaption, agencyFields } from "./liga-match-photos";
import type { Fixture } from "./liga-match-automation";

const game: Fixture = { id: "sc", matchday_id: "j15", season: "2026/27", round_no: 15,
  home: "Santa Clara", away: "Vitória SC", status: "live", live_revision: 1, minute: 23,
  kickoff_at: "2026-12-20T20:30Z", is_clock_running: true, live_base_minute: 23,
  live_started_at: "2026-12-20T20:53Z", home_score: 0, away_score: 0 };
const archive = { id: "a", label: "DIRETO | S. Clara-Vitória SC", image: "old", caption: "Petit, imagem de arquivo.", version: "1" };
const page = "https://www.abola.pt/futebol/jogo/santa-clara-vitoria-de-guimaraes-11216382/liveblog";
const url = "https://sportal365images.com/process/smp-images-production/abola.pt/20122026/27f17428-7876-4bea-b19f-1cc763aa9fc4.jpeg";
const alt = "Foto: Santa Clara";
const cover = '<a href="' + page + '"><img src="' + url + '?operations=crop" alt="' + alt + '"></a>';
const blog = '<link rel="canonical" href="' + page + '"><meta property="og:image" content="' + url + '">'
  + '<meta property="og:image:alt" content="Foto: Santa Clara"><script type="application/ld+json">'
  + JSON.stringify({ "@graph": [
    { "@type": "SportsEvent", "@id": "event", mainEntityOfPage: { "@id": page }, name: "Liga Portugal Betclic Jornada 15",
      startDate: game.kickoff_at, description: "Santa Clara vs. Vitória de Guimarães" },
    { "@type": "LiveBlogPosting", mainEntityOfPage: { "@id": page }, about: { "@id": "event" },
      dateModified: "2026-12-20T21:21Z", image: [{ "@id": url }] }
  ] }) + '</script><div>"mainMedia":[[[{"provider":"smp","data":[{"id":"2026122021195840008","description":"Foto: Santa Clara","original":"'
  + url + '","entity_type":"image","sensitive_content":false</div>';
const proof = (html: string) => livePhotoProof(game, { page,url,alt },html,new Date("2026-12-20T21:25Z"));

test("só uma peça inequívoca em direto ou com onzes e fotografia de arquivo é elegível", () => {
  const match = (row: typeof archive) => archiveFor({ ...game, archive: [row] });
  assert.equal(match(archive)?.id,"a");
  assert.equal(match({ ...archive,label: "ONZES | Santa Clara-V. Guimarães" })?.id,"a");
  assert.equal(match({ ...archive,label: "DIRETO | Vitória SC-Santa Clara" }),null);
  assert.equal(match({ ...archive,label: "REAÇÕES | S. Clara-Vitória SC" }),null);
  assert.equal(match({ ...archive,caption: "Lance do jogo." }),null);
  assert.equal(archiveFor({ ...game, archive: [archive,archive] }),null);
});

test("a capa identifica o jogo e fornece o original apenas no domínio e dia corretos", () => {
  assert.deepEqual(livePhotoSources(cover+cover,[game]).get(game.id)?.get(url), { page, url, alt });
  for (const bad of [cover.replace("santa-clara","braga"),cover.replace("20122026","19122026"),
    cover.replace("sportal365images.com","other.invalid"),cover.replace(".jpeg",".png")]) {
    assert.equal(livePhotoSources(bad,[game]).size,0);
  }
});

test("fotografia do clube só com ficha, hora, imagem principal, autoria e registo após o início", () => {
  assert.match(photoCaption(game,proof(blog)!)!,/Foto de Santa Clara/);
  for (const bad of [blog.replace("Jornada 15","Jornada 14"),blog.replace("20:30Z","19:30Z"),
    blog.replace("20261220211958","20261220195500"),blog.replace("Vitória de Guimarães","Braga"),
    blog.replace("Foto: Santa Clara","Foto: Arquivo"),blog.replace('content="'+url,'" content="https://invalid')]) {
    const evidence = proof(bad);
    assert.ok(!evidence || !photoCaption(game,evidence));
  }
  assert.equal(photoCaption(game,proof(blog)!,Buffer.from("invalid")),null);
});

test("os dados de agência têm de confirmar o dia, os dois clubes, a prova e o autor", () => {
  const tags = new Map([[55,"20261220"],[110,"LUSA"],[80,"ANA SILVA"],
    [120,"Santa Clara e Vitória de Guimarães disputam a bola durante o jogo da Primeira Liga, 20 de dezembro de 2026."]]);
  assert.match(verifiedCaption(game,tags)!,/Ana Silva\/Lusa/);
  assert.equal(verifiedCaption(game,new Map(tags).set(55,"20261219")),null);
  assert.equal(verifiedCaption(game,new Map(tags).set(120,tags.get(120)!.replace("Primeira Liga","Taça"))),null);
  assert.equal(verifiedCaption({ ...game,away: "Marítimo" },tags),null);
  assert.equal(agencyFields(Buffer.from("8BIM")),null);
});

const before = new Date("2026-12-20T20:10Z");
const onzes:Archive = {...archive,label:"ONZES | Santa Clara-Vitória SC"};
const pre:Fixture = {...game,status:"scheduled",coverage:{article:"a",ready:true},archive:[onzes]};
const preBlog = blog.replace("21:21Z","20:09Z").replace("20261220211958","20261220195500")
  .replace('"@type":"LiveBlogPosting"','"@type":"LiveBlogPosting","@id":"https://www.abola.pt/#/schema/LiveBlogPosting/one"');
const arrival="Chegada ao estádio - Foto: Santa Clara";
const warmup="Aquecimento da equipa - Foto: Santa Clara";
const oldCard=cover.replace("20122026","19122026").replace(".jpeg",".png");
const second=url.replace("27f17428","b7f17428");
const third=url.replace("27f17428","c7f17428");
const post=(caption:string,src=second)=>'<div wire:key="post-abc"><picture><img src="'+src+'?operations=fit(737:)"></picture><span>'+caption+'</span></div>';
const timeline=(posts:string,id="one")=>"<div wire:snapshot='"+JSON.stringify({memo:{name:"liveblog"},data:{blog:[{id}]}})+"'>"+posts+"</div>";

test("onzes sem confirmação, outro artigo e uma imagem manual ficam fora da procura",async()=>{
  const ignore:Fixture[]=[{...pre,coverage:{ready:false,article:"a"}},{...pre,coverage:{ready:true,article:"b"}},
    {...pre,archive:[{...onzes,caption:"Escolha manual"}]},{...pre,archive:[{...onzes,stage:"warmup",page}]},
    {...game,archive:[{...archive,stage:"play",page}]},{...game,coverage:{linked:true},archive:[archive]}];
  for (const m of ignore) assert.equal(archiveFor(m),null);
  const result=await publishLivePhotos(ignore,async()=>assert.fail("sem leituras"),before);
  assert.equal(result.looking,0);
});

test("a fase vem da legenda ou da agência e uma fotografia prévia não se transforma em ação",()=>{
  for(const [caption,expected] of [[arrival,/^Chegada ao estádio/],[warmup,/^Aquecimento antes/]] as const) {
    const html=preBlog.replaceAll(alt,caption);
    const evidence=livePhotoProof(pre,{page,url,alt:caption},html,before);
    assert.match(photoCaption(pre,evidence!)!,expected);
    assert.equal(livePhotoProof(game,{page,url,alt:caption},blog.replaceAll(alt,caption),new Date("2026-12-20T21:25Z")),null);
  }
  for(const caption of [alt,"Treino antes do jogo - Foto: Santa Clara","Chegada dos adeptos ao estádio - Foto: Santa Clara",
    "Aquecimento - Foto: Benfica","Imagem de arquivo - Foto: Santa Clara"]) {
    const evidence=livePhotoProof(pre,{page,url,alt:caption},preBlog.replaceAll(alt,caption),before);
    assert.ok(!evidence || !photoCaption(pre,evidence));
  }
  const fields=new Map([[55,"20261220"],[110,"LUSA"],[80,"LUÍS LOPES"],
    [120,"Jogadores do Santa Clara no aquecimento antes do jogo da Primeira Liga frente ao Vitória SC, 20 de dezembro de 2026."]]);
  assert.match(verifiedCaption(pre,fields)!,/^Aquecimento.*Luís Lopes\/Lusa/);
  assert.equal(verifiedCaption(game,fields),null);
  assert.equal(verifiedCaption(pre,new Map(fields).set(120,fields.get(120)!.replace("Vitória SC","Braga"))),null);
});

test("um grafismo antigo não esconde o direto e só as fotos da ficha correta avançam",()=>{
  const card=photoPages(oldCard,[pre]).get(game.id)!;
  assert.equal(card.covers.size,0);
  const body=preBlog.replaceAll(url,"old.png");
  const candidates=(html:string)=>photoCandidates(pre,card,html,before);
  const photos=timeline(post(arrival)+post(warmup,third));
  assert.deepEqual(candidates(body+photos).map(c=>c.proof.stage),["warmup","arrival"]);
  for(const html of [body+post(arrival),body+timeline(post(arrival),"other"),body.replace("Jornada 15","Jornada 14")+photos,
    body+timeline(post(arrival,second.replace("20122026","19122026"))),body+timeline(post(warmup,third.replace("sportal365images.com","other.invalid"))),
    body.replace("20:09Z","21:09Z")+photos,body+timeline(post("Aquecimento de arquivo - Foto: Santa Clara"))]){
    assert.equal(candidates(html).length,0);
  }
  const after={...pre,archive:[{...onzes,stage:"arrival" as const,page,caption:arrival,seen:[mediaId(second)]}]};
  assert.equal(photoCandidates(after,photoPages("",[after]).get(game.id)!,body+photos,before).length,1);
  assert.equal(photoPages(oldCard+oldCard.replace("11216382","11216383"),[pre]).get(game.id),null);
});

test("o mesmo artigo passa da chegada ao aquecimento e ao jogo, com quatro prévias por original",async()=>{
  const records:Record<string,string>[]=[];
  const reads:string[]=[],downloads:string[]=[],previews:string[]=[];
  const transport:ImageFreezeTransport={
    origin:"https://local.invalid",
    previews:{exists:async()=>false,readOriginal:async()=>assert.fail("releitura"),list:async()=>[],
      async writePreview(path){previews.push(path);return "created";}},
    async download(src){
      downloads.push(src);
      const bytes=await sharp({create:{width:1280,height:720,channels:3,background:{r:11,g:22,b:downloads.length*50}}}).jpeg().toBuffer();
      return {contentType:"image/jpeg",finalUrl:src,bytes};
    },
    async claim(key,sourceUrl){return {owned:true,decision:{key,sourceUrl,state:"acquiring",image:null}};},
    bind:async()=>{},finish:async()=>{},writeOriginal:async()=>"created",originalExists:async()=>false,
  };
  let article={...onzes};
  for (const [phase,src,caption] of [["arrival",second,arrival],["warmup",third,warmup],["play",url,alt]] as const) {
    const live=phase==="play";
    if(live) article={...article,label:archive.label,version:"saída"};
    const fixture={...pre,status:live?"live" as const:"scheduled" as const,archive:[article]};
    const result=await publishLivePhotos([fixture],async link=>{
      reads.push(link);
      if(link===page) return live ? blog : preBlog.replaceAll(url,"old.png")+timeline(post(caption,src));
      return live?cover:oldCard;
    },live?new Date("2026-12-20T21:25Z"):before,transport,async<T>(path:string,init:RequestInit)=>{
      assert.equal(path,"rpc/liga_publish_photo_v2");
      records.push(JSON.parse(String(init.body)));
      return [{published:true}] as T[];
    });
    assert.deepEqual(result,{looking:1,changed:1,review:0,failed:0});
    const receipt=records.at(-1)!;
    assert.equal(receipt.p_stage,phase);
    assert.equal(receipt.p_article,onzes.id);
    assert.equal(receipt.p_previous,article.image);
    assert.equal(receipt.p_version,article.version);
    assert.equal(receipt.p_page,page);
    assert.equal(receipt.p_source,src);
    article={...article,page,stage:phase,image:receipt.p_photo,caption:receipt.p_caption,version:phase};
  }
  assert.equal(reads.length,6);
  assert.deepEqual(downloads,[second,third,url]);
  assert.equal(new Set(previews).size,12);
});

test("o segundo jornal substitui o arquivo sem escolha prévia e valida os festejos de cada golo",async()=>{
  const {recordPhoto}=await import("./liga-match-photos");
  const m:Fixture={...game,home:"Braga",away:"FC Porto",home_score:1,photoGoals:[
    {side:"home",player:"Luís Reis",minute:8,added:0,penalty:false}]};
  const source="https://cdn.record.pt/images/2026-12/img_476x268uu2026-12-20-20-45-00-1234567.jpg";
  const href="/jogos-em-direto/231/braga-vs-porto";
  const lead='<article class="liveMatch"><figure class="image"><a href="'+href+'"><img src="'+source+
    '" alt="Luís Reis festeja o golo"></a></figure><div><div><span class="matchStatusR">22′</span> 1-0</div></div>'+
    '<h2><a href="'+href+'">Braga em vantagem</a></h2>15.ª jornada da Liga Betclic</article>';
  const now=new Date("2026-12-20T20:53Z");
  const row={...archive,label:"DIRETO | Braga-Porto"};
  assert.equal(recordPhoto(m,row,lead,now)?.source.url,source.replace("476x268","1280x720"));
  for (const bad of [lead.replace("1-0","0-0"),lead.replace("15.ª","13.ª"),lead.replaceAll("braga-vs","benfica-vs"),
    lead.replace("Luís Reis","André"),lead.replace("festeja","arquivo"),lead.replace("20-45-00","19-45-00")])
    assert.equal(recordPhoto(m,row,bad,now),null);
  const celebration=lead.replace("Luís Reis festeja o golo","Jogadores do Braga comemoram um golo contra o Porto");
  assert.match(recordPhoto(m,row,celebration,now)!.record!.caption,/Braga festejam um golo/);
  assert.equal(recordPhoto(m,row,celebration.replace("do Braga","do Porto"),now),null);
  assert.equal(recordPhoto(m,row,celebration.replace("contra o Porto","contra o Benfica"),now),null);
  const old={...row,stage:"play" as const,page,after:"2026-12-20T20:46Z"};
  assert.equal(recordPhoto(m,old,lead,now),null);
  assert.ok(recordPhoto(m,old,lead.replace("20-45-00","20-50-00"),now));
});

test("o 0-0 admite ação nova sem golo, nunca uma repetição nem uma fotografia de outro encontro",async()=>{
  const {recordPhoto}=await import("./liga-match-photos");
  const direct="/jogos-em-direto/231/santa-clara-vs-vitoria-sc";
  const src="https://cdn.record.pt/images/2026-12/img_476x268uu2026-12-20-20-52-00-1234567.jpg";
  const html='<article class="liveMatch"><figure class="image"><a href="'+direct+'"><img src="'+src+
    '" alt="Jogadores disputam a bola em campo, com Betano em destaque"></a></figure>'+
    '<div><div><span class="matchStatusR">22′</span> 0-0</div></div><h2><a href="'+direct+
    '">Em jogo</a></h2>15.ª jornada da Liga Betclic</article>';
  const last={...archive,stage:"play" as const,page,after:"2026-12-20T20:45Z"};
  const m={...game,archive:[last]}, now=new Date("2026-12-20T20:53Z");
  assert.ok(archiveFor(m));
  assert.equal(archiveFor({...m,status:"finished"}),null);
  const c=recordPhoto(m,last,html,now)!;
  assert.ok(c?.record);
  const pair=html.replace("Jogadores disputam a bola em campo, com Betano em destaque",
    "Jogadores do Santa Clara e Vitória SC disputam a bola em campo");
  assert.ok(recordPhoto(m,last,pair,now));
  assert.equal(recordPhoto(m,last,pair.replace("e Vitória SC","e Benfica"),now),null);
  assert.equal(recordPhoto(m,{...last,seen:[mediaId(c.source.url)]},html,now),null);
  for(const other of [html.replace("20-52","20-43"),html.replace("22′","Final"),html.replace("disputam","observam"),
    html.replaceAll("santa-clara","braga"),html.replace("0-0","0-1")]) assert.equal(recordPhoto(m,last,other,now),null);
});

test("agência sem legenda exige evento, original, autoria e hora de captação posteriores à foto anterior",()=>{
  function fields(time:string,by="Ana Silva") {
    const tags=Buffer.concat([[55,"20261220"],[60,time],[80,"Ana Silva"],[116,by+" / KAPTA+"]].map(
      ([k,v])=>Buffer.concat([Buffer.from([28,2,+k,0,String(v).length]),Buffer.from(String(v))])));
    const prefix=Buffer.from([56,66,73,77,4,4,0,0,0,0,0,0]);
    prefix.writeUInt32BE(tags.length,8);
    return Buffer.concat([prefix,tags]);
  }
  const last={...archive,stage:"play" as const,page,after:"2026-12-20T20:45Z"};
  const m={...game,archive:[last]};
  const data={entity_type:"image",sensitive_content:false,created_at:"2026-12-20T20:54Z",urls:[{uploaded:[{original:url}]}]};
  const snap={memo:{name:"liveblog"},data:{blog:[{type:"SPORT_EVENT",id:"one",mainMedia:[[[{provider:"smp",data:[data]}]]]}]}};
  const source=preBlog.replace("20:09Z","20:55Z").replaceAll(alt,"Em jogo")+
    "<div wire:snapshot='"+JSON.stringify(snap)+"'></div>";
  const check=(s:string)=>livePhotoProof(m,{page,url,alt:""},s,new Date("2026-12-20T20:56Z"));
  const evidence=check(source)!;
  assert.match(photoCaption(m,evidence,fields("205100+0000"))!,/Ana Silva\/Kapta\+/);
  // The earlier image was delivered late. A genuinely newer shot can
  // already exist when its predecessor appears on the site.
  const delayed={...last,after:"2026-12-20T20:51:12Z",capturedAt:"2026-12-20T20:39:00.000Z"};
  const repeat=(row:Archive,time:string)=>photoCaption({...game,archive:[row]},evidence,fields(time));
  assert.ok(repeat(delayed,"205100+0000"));
  for (const t of ["203900+0000","203800+0000"]) assert.equal(repeat(delayed,t),null);
  for (const capturedAt of [undefined,"invalid","2026-12-20T20:10Z","2026-12-20T20:54Z"])
    assert.equal(repeat({...delayed,capturedAt},"205100+0000"),null);
  for(const bytes of [fields("203200+0000"),fields("205900+0000"),fields("205100+0000","Outra"),fields("250000+0000")])
    assert.equal(photoCaption(m,evidence,bytes),null);
  assert.equal(photoCaption(m,check(source.replace('"one"','"other"'))!,fields("205100+0000")),null);
  assert.equal(check(source.replace("Jornada 15","Jornada 14")),null);
});

test("o original revisto pela redação tem de coincidir com a ficha do jogo e com o ficheiro aprovado",async()=>{
  const {createHash}=await import("node:crypto");
  const bytes=await sharp({create:{width:1200,height:800,channels:3,background:"blue"}}).jpeg().toBuffer();
  const sha256=createHash("sha256").update(bytes).digest("hex");
  let uploads=0;
  const transport:ImageFreezeTransport={
    origin:"https://local.invalid",
    previews:{exists:async()=>false,readOriginal:async()=>assert.fail("releitura"),list:async()=>[],writePreview:async()=>"created"},
    async download(finalUrl){return {contentType:"image/jpeg",finalUrl,bytes};},
    async claim(key,sourceUrl){return {owned:true,decision:{key,sourceUrl,state:"acquiring",image:null}};},
    bind:async()=>{},finish:async()=>{},writeOriginal:async()=>{uploads++;return "created";},originalExists:async()=>false
  };
  const caption="Lance do Santa Clara com o Vitória em São Miguel. Fotografia da equipa.";
  const candidate={url,page,sha256,caption};
  const check=(approvedPhoto:typeof candidate)=>{
    const m={...game,coverage:{article:"a",ready:true,approvedPhoto},archive:[{...archive,seen:[mediaId(url)]}]};
    return publishLivePhotos([m],async link=>link===page?blog:cover,new Date("2026-12-20T21:25Z"),
      transport,async<T>(path:string,init:RequestInit)=>{
        const args=JSON.parse(String(init.body));
        assert.equal(path,"rpc/liga_publish_photo_v2");
        assert.equal(args.p_caption,caption);
        assert.equal(args.p_digest,sha256);
        return [{published:true}] as T[];
      });
  };
  for (const other of [{...candidate,page:page+"1"},{...candidate,url:second},{...candidate,sha256:"a".repeat(64)}])
    assert.equal((await check(other)).changed,0);
  assert.equal(uploads,0);
  assert.equal((await check(candidate)).changed,1);
  assert.equal(uploads,1);
});
