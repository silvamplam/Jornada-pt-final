import { publicPath, slotName, visibleLatest, type Article, type Edition, type Slot } from "./mesa-edicao";

export type Proof = {
  checked: number; headlines: number; latest: number; games: number; issues: string[];
};

// Parse in a detached template. No browser navigation, React hydration,
// image requests, CSS, advertising, scripts or third-party destinations.
async function readHtml(path: string) {
  const url = new URL(path,location.origin);
  if (url.origin !== location.origin) throw new Error("Destino externo");
  const response = await fetch(url.pathname, { cache: "no-store", mode: "same-origin", redirect: "error",
    credentials: "omit", signal: AbortSignal.timeout(15000) });
  if (!response.ok || !response.headers.get("content-type")?.includes("text/html")) throw new Error("Sem HTML");
  const template = document.createElement("template");
  template.innerHTML = await response.text();
  return template.content;
}

const normalize = (s?: string | null) => (s ?? "").replace(/[“”«»]/g,'"').replace(/\s+/g," ").trim();
const link = (node: Element) => (node.getAttribute("href") ?? "").split(/[?#]/)[0].replace(/\/$/,"");
const imageKey = (node: ParentNode) => node.querySelector("img")?.getAttribute("src")
  ?.split(/[?#]/)[0]?.replace("/previews/v1/","/").replace(/\/w\d+\.webp$/,"");

export function checkFront(root: ParentNode, edition: Edition) {
  const issues: string[] = [];
  const images = new Map<string,string>();
  const calls = new Map<string,string>();
  const actual = new Map<string,{ link: string; title: string }>();
  const seen = new Set<string>();
  const opening = [...root.querySelectorAll("a.public-cover-headline,a.public-cover-story,aside.public-side-editorial-block")];
  const show = (key: string, a: Element | null, heading: Element | null, image?: string) => {
    const href = a && link(a);
    if (!href || !href.startsWith("/noticias/")) { issues.push("Destino em falta · " + key); return; }
    if (seen.has(href)) issues.push("Chamada repetida · " + href);
    seen.add(href);
    actual.set(key,{ link:href, title:normalize(heading?.textContent) });
    if (image) {
      if (images.has(image)) issues.push("Fotografia repetida · " + images.get(image) + " e " + key);
      images.set(image,key); calls.set(href,image);
    }
  };
  opening.forEach((card,i) => {
    const a=card.matches("a") ? card : card.querySelector("a[href]");
    show("opening/"+(i+1),a,card.querySelector("h2,strong") ?? a,imageKey(card));
    if (!imageKey(card)) issues.push("Sem fotografia na abertura · " + (i+1));
  });
  const zones=[...root.querySelectorAll("[data-public-flexible-zone]")];
  for (const zone of zones) {
    const anchors=[...zone.querySelectorAll('a[href*="/noticias/"]')];
    const pictures = new Map(anchors.filter(a => a.querySelector("img")).map(a=>[link(a),imageKey(a)]));
    anchors.filter(a=>normalize(a.textContent)).forEach((a,i) =>
      show(zone.getAttribute("data-public-flexible-zone")+"/"+(i+1),a,a,pictures.get(link(a))));
  }
  const slots = edition.page.slots.filter(s => s.kind === "opening" || s.kind === "zone");
  if (!opening.length || slots.length !== actual.size) issues.push("Número de chamadas diferente da grelha guardada.");
  const slotKey = (s:Slot) => (s.zone ?? s.kind)+"/"+s.slot;
  for (const s of slots) {
    const row=actual.get(slotKey(s));
    if (row?.link !== "/noticias/"+s.slug) issues.push("Posição diferente · "+slotName(s)+" · "+s.title);
    else if (normalize(s.title)!==row.title) issues.push("Título diferente · "+slotName(s)+" · "+s.title);
    if (s.side && s.related) {
      const extras=[...root.querySelectorAll("aside.public-side-editorial-block a[href]")].slice(1).map(link);
      if (s.related.length!==extras.length || s.related.some((slug,i)=>extras[i]!=="/noticias/"+slug))
        issues.push("As ligações associadas à direita da abertura mudaram.");
    }
  }
  const block=root.querySelector("aside.public-matchday-news");
  const latestItems=[...block?.querySelectorAll("a.public-news-title[href]") ?? []].slice(0,5);
  const latest=latestItems.map(link);
  const goals=block?.querySelectorAll('button.public-news-title[aria-haspopup="dialog"]').length ?? 0;
  if (latest.length !== new Set(latest).size) issues.push("Repetição nas Últimas.");
  const expected = visibleLatest(edition.page).slice(0, Math.max(0,5-goals));
  if (expected.length !== latest.length || expected.some((row,i)=>row.linkUrl!==latest[i]
      || normalize(row.title)!==normalize(latestItems[i]?.textContent)
      || (normalize(row.time).match(/^\d{1,2}:\d{2}/)?.[0] ?? "")!==
          normalize(latestItems[i]?.closest("li")?.querySelector("time")?.textContent)))
    issues.push("As Últimas visíveis diferem da seleção guardada. Confere a abertura e os vídeos de golos.");
  const games=[...root.querySelectorAll("[data-public-match-card]")];
  if (games.length!==edition.page.games.length) issues.push("Número de cartões diferente do calendário.");
  const microphones = (card:Element) =>
    [...card.querySelectorAll('a[data-public-conference],dialog a[href*="/noticias/"]')].map(link);
  for (const card of games) {
    const [home,away]=[...card.querySelectorAll("img[alt]")].map(el=>el.getAttribute("alt"));
    const game=edition.page.games.find(g=>g.home===home && g.away===away);
    if (game && microphones(card).some(href=>!game.press?.some(p=>"/noticias/"+p.slug===href)))
      issues.push("Microfone no jogo errado · "+home+" / "+away);
  }
  const press = games.flatMap(microphones);
  const links = edition.page.games.flatMap(g=>(g.press ?? []).map(p=>"/noticias/"+p.slug));
  if (press.length!==links.length || links.some(h=>!press.includes(h))) issues.push("Confere os destinos dos microfones.");
  return { proof:{ checked:0, headlines:actual.size, latest:latest.length, games:games.length, issues }, calls };
}

export async function verifyPublication(edition: Edition, rows: Article[]) {
  const { proof, calls }=checkFront(await readHtml(publicPath(edition.day)),edition);
  for (const article of rows) {
    // All slugs come from the authenticated inventory, never browser storage.
    if (!/^[\p{L}\d_-]+$/u.test(article.slug) || article.status !== "published") {
      proof.issues.push("Endereço por confirmar · " + article.title);
      continue;
    }
    const href="/noticias/"+article.slug;
    try {
      const root=await readHtml(href);
      const body=root.querySelector("article.news-article-main");
      if (!body) throw new Error("Sem artigo");
      const missing: string[]=[];
      if (normalize(body.querySelector("h1")?.textContent)!==normalize(article.title)) missing.push("título");
      for (const [selector,field] of [[".news-article-body","texto"],[".news-article-author","assinatura"],
        [".news-article-label","antetítulo"],[".news-article-subtitle","pós-título"],["figcaption","legenda"]]) {
        if (!normalize(body.querySelector(selector)?.textContent)) missing.push(field);
      }
      const when=body.querySelector("time")?.getAttribute("datetime");
      if (!when || !article.published || Date.parse(when)!==Date.parse(article.published)) missing.push("data");
      const photo=imageKey(body);
      if (!photo || (calls.has(href) && calls.get(href)!==photo)) missing.push("fotografia");
      if (missing.length) proof.issues.push(article.title + " · conferir " + missing.join(", "));
      proof.checked++;
    } catch { proof.issues.push("Leitura por confirmar · " + article.title); }
  }
  return proof;
}
