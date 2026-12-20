import assert from "node:assert/strict";
import test from "node:test";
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
