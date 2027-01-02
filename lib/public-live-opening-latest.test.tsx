import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import PublicLatestNewsBlock from "../components/public/PublicLatestNewsBlock";
import { PublicEditorialLayout } from "../components/public/PublicEditorialLayout";

(globalThis as typeof globalThis & { React: typeof React }).React = React;

function opening(scope: "matchday" | "home", showSideBlock = true, showLatestNews = true, liveEdition = false) {
  return load(renderToStaticMarkup(
    <PublicEditorialLayout
      scope={scope}
      liveEdition={liveEdition}
      showLatestNews={showLatestNews}
      showSideBlock={showSideBlock}
      headline={{ fallbackTitle: "Manchete", fallbackSubtitle: "Entrada" }}
      sideBlock={{ isPublished: true, title: "Lateral", author: "Redação", text: "Pós-título" }}
      latestNewsTitle="Últimas"
      belowHeadline={{
        highlightHeading: "", highlights: [{ id: "h", title: "Destaque", linkUrl: "/destaque" }],
        showRoundupVideo: false, roundupItems: [], complementary: { isPublished: false },
      }}
      latestNews={[
        { id: "1", title: "Um", linkUrl: "/um", timeLabel: "23:12 · REAÇÕES | Clube A 0-4 Clube B", subtitle: "Entrada na lista", imageUrl: "/um.jpg" },
        { id: "2", title: "Dois", linkUrl: "/dois", timeLabel: "22:47" },
        { id: "3", title: "Três", timeLabel: "Atualização" },
      ]}
    />,
  ));
}

test("O título comum une a lista e a direita só quando a viva tem as três colunas", () => {
  const $ = opening("matchday", true, true, true);
  for (const [title, expected] of [["", "Destaques agora"], ["Últimas notícias", "Destaques agora"],
    ["Últimas 12 horas", "Destaques agora"], ["Destaques na hora", "Destaques agora"],
    ["Destaques agora", "Destaques agora"], ["Mercado", "Mercado"]]) {
    const view = load(renderToStaticMarkup(
      <PublicLatestNewsBlock items={[]} fitLiveOpening sharedOpeningHeading title={title} />,
    ));
    assert.equal(view("h3").text(), expected);
    assert.equal(view("aside").attr("aria-label"), expected);
  }
  const heading = $(".public-matchday-lead-grid > .public-opening-highlights-title");
  assert.equal(heading.text(), "Destaques agora");
  assert.equal(heading.attr("id"), "destaques-na-hora");
  assert.equal($(".public-opening-highlights-title + [data-public-latest-news]").attr("aria-label"), "Destaques agora");
  assert.equal($(".public-matchday-news h3").length, 0);
  assert.equal($(".public-side-editorial-block").length, 1);
  for (const other of [opening("home", true, true, true), opening("matchday"),
    opening("matchday", false, true, true), opening("matchday", true, false, true)]) {
    assert.equal(other(".public-opening-highlights-title").length, 0);
  }
});

test("só a abertura de três colunas destaca Últimas na caixa, sem intervalo horário", () => {
  const $ = opening("matchday");
  assert.equal($(".public-opening-latest-title").text(), "Últimas");
  assert.equal($("[data-public-latest-news]").attr("aria-label"), "Últimas");
  const previous = load(renderToStaticMarkup(
    <PublicLatestNewsBlock items={[]} fitLiveOpening title="Últimas 12 horas" />,
  ));
  assert.equal(previous(".public-opening-latest-title").text(), "Últimas");
  for (const other of [opening("home"), opening("matchday", false)]) {
    assert.equal(other(".public-matchday-news h3").text(), "Últimas");
    assert.equal(other(".public-opening-latest-title").length, 0);
  }
  const custom = load(renderToStaticMarkup(
    <PublicLatestNewsBlock items={[]} fitLiveOpening title="Mercado" titleColor="#123456" />,
  ));
  assert.equal(custom("h3").text(), "Mercado");
  assert.equal(custom("h3").css("color"), "#123456");
  assert.equal(custom(".public-opening-latest-title").length, 0);
});

test("a abertura com Últimas conserva o fluxo, a hora e o antetítulo completo, sem entradas nem miniaturas", () => {
  const $ = opening("matchday");
  assert.equal($(".public-news-meta time").first().attr("datetime"), "23:12");
  assert.equal($(".public-news-meta .public-news-context").first().children().first().text(), "REAÇÕES");
  assert.equal($(".public-news-meta").first().text(), "23:12 REAÇÕES Clube A 0-4 Clube B");
  assert.equal($(".public-news-meta time + .public-news-context").length, 1);
  assert.equal($(".public-news-meta .public-news-context > span + span").text(), "Clube A 0-4 Clube B");
  assert.equal($(".public-news-meta time").length, 2);
  assert.equal($(".public-news-meta").last().text(), "Atualização");
  assert.equal($(".public-news-subtitle, .public-news-thumb").length, 0);
  assert.deepEqual($(".public-news-title").map((_, el) => $(el).text()).get(), ["Um", "Dois", "Três"]);
  assert.deepEqual($(".public-news-title[href]").map((_, el) => $(el).attr("href")).get(), ["/um", "/dois"]);
  assert.equal($(".public-side-editorial-copy small").text(), "Redação");
  assert.equal($(".public-side-editorial-copy p").text(), "Pós-título");
});

test("os outros enquadramentos preservam os campos e a visibilidade anteriores", () => {
  for (const $ of [opening("home"), opening("matchday", false)]) {
    assert.equal($(".public-news-meta").length, 0);
    assert.equal($(".public-news-subtitle").text(), "Entrada na lista");
  }
  assert.equal(opening("home")(".public-news-thumb img").attr("src"), "/um.jpg");
  assert.equal(opening("matchday", false)(".public-news-thumb").length, 0);
  assert.equal(opening("matchday", true, false)(".public-matchday-news").length, 0);
});

test("na abertura só saem de Últimas as chamadas visíveis no mesmo bloco", () => {
  const story = (id: string) => ({ id, title: `Notícia ${id}`, linkUrl: `/noticias/${id}` });
  const featured = ["a", "b", "c"].map(story);
  const items = [
    { ...story("manchete"), title: "Título anterior", linkUrl: "https://jornada.pt/noticias/manchete/?via=mesa" },
    story("outra-zona"), ...featured, story("lateral"), story("seguinte"),
  ];
  const render = (showHeadline: boolean, showSideBlock: boolean, isPublished: boolean, latestNews = items) =>
    load(renderToStaticMarkup(
      <PublicEditorialLayout
        scope="matchday"
        showHeadline={showHeadline}
        showSideBlock={showSideBlock}
        headline={{ ...story("manchete"), fallbackTitle: "", fallbackSubtitle: "" }}
        sideBlock={{ ...story("lateral"), isPublished }}
        belowHeadline={{
          highlightHeading: "", highlights: featured, showRoundupVideo: false,
          roundupItems: [], complementary: { isPublished: false },
        }}
        latestNews={latestNews}
      />,
    ));
  const links = ($: ReturnType<typeof load>) => $(".public-news-title").map((_, el) => $(el).attr("href")).get();
  const full = render(true, true, true);
  assert.deepEqual(links(full), ["/noticias/outra-zona", "/noticias/seguinte"]);
  assert.equal(full(".public-cover-story").length, 3);
  assert.deepEqual(links(render(false, false, true)), [
    items[0].linkUrl, "/noticias/outra-zona", "/noticias/lateral", "/noticias/seguinte",
  ]);
  assert.deepEqual(links(render(true, true, false)), [
    "/noticias/outra-zona", "/noticias/lateral", "/noticias/seguinte",
  ]);
  assert.equal(items.length, 7);
  const empty = render(true, true, true, featured);
  assert.equal(empty(".public-matchday-news").length, 0);
  assert.equal(empty(".public-matchday-lead-grid").attr("data-top-columns"), "2");
  assert.equal(empty(".public-cover-story").length, 3);
});

test("só a hora recebe o destaque em Últimas, em qualquer posição", () => {
  const labels = [
    "01:12 · Rosario Central 0-0 River Plate (2-4 nos penáltis) | Torneio Clausura",
    "1:11 · Fórmula 1 | Mundial de construtores",
    "23:12 · REAÇÕES | Gil Vicente 0-4 Sporting",
    "Vitória de Guimarães-Alverca | 1ª Liga Portugal",
    "22:01",
  ];
  const items = labels.map((timeLabel, index) => ({ id: String(index), title: "Título", timeLabel }));
  for (const opening of [true, false]) {
    const $ = load(renderToStaticMarkup(
      <PublicLatestNewsBlock items={items} fitLiveOpening={opening} constrainToCompanionZone={!opening} />,
    ));
    const meta = $(".public-news-label");
    assert.deepEqual(meta.find("time").map((_, e) => $(e).text()).get(), ["01:12", "1:11", "23:12", "22:01"]);
    assert.equal(meta.eq(1).find("time").attr("datetime"), "01:11");
    assert.deepEqual(meta.map((_, el) => $(el).text()).get(),
      labels.map(label => opening ? label.replace(" · ", " ").replace(" | ", " ") : label));
    assert.match($("style").text(), /\.public-news-list \.public-news-label \{[^}]*color: #002a6a;/);
    assert.match($("style").text(), /\.public-news-list \.public-news-label time \{[^}]*color: #c40012;/);
  }
});

test("só a abertura integra a hora no separador acima do antetítulo e permite que o assunto mude de linha", () => {
  const items = ["13:06 · BENFICA | Roger Schmidt", "09:30 PORTO", "09:30", "SPORTING | Mercado", "1:05 · "]
    .map((timeLabel, index) => ({ id: String(index), timeLabel, title: "Notícia" }));
  const $ = load(renderToStaticMarkup(<PublicLatestNewsBlock items={items} fitLiveOpening />));
  const contexts = $(".public-news-meta > time + .public-news-context");
  assert.deepEqual(contexts.map((_, el) => $(el).text()).get(), ["BENFICA Roger Schmidt", "PORTO"]);
  assert.deepEqual(contexts.first().children("span").map((_, el) => $(el).text()).get(), ["BENFICA", "Roger Schmidt"]);
  assert.equal($(".public-news-meta").eq(3).text(), "SPORTING Mercado");
  assert.equal($(".public-news-meta").last().text(), "1:05");
  const styles = $("style").text();
  assert.match(styles, /\.public-news-meta time::after\s*\{[^}]*border-top: 1px solid/);
  assert.match(styles, /\.public-news-meta \.public-news-context\s*\{[^}]*flex-wrap: wrap;/);
  assert.doesNotMatch(styles, /time \+ \.public-news-context::before/);
});

test("Últimas da abertura separam a secção do assunto tanto com ponto como com barra", () => {
  const game = "Santa Clara 4-0 Estrela da Amadora";
  const rows = [
    ["18:38 · REAÇÕES | " + game, "REAÇÕES", game],
    ["18:16 · 1ª Liga · Casa Pia-Famalicão", "1ª Liga", "Casa Pia-Famalicão"],
    ["18:14 · Arbitragem · " + game, "Arbitragem", game],
    ["9:02 | 1ª Liga\u00a0·\u00a0Dérbi · Antevisão", "1ª Liga", "Dérbi · Antevisão"],
    ["00:00 · VÍDEO|Porto-Nacional", "VÍDEO", "Porto-Nacional"],
  ];
  const items = rows.map(([timeLabel], i) => ({ id: String(i), title: "Notícia", timeLabel }));
  const $ = load(renderToStaticMarkup(<PublicLatestNewsBlock items={items} fitLiveOpening title="Últimas" />));
  const contexts = $(".public-news-meta .public-news-context");
  assert.equal(contexts.length, rows.length);
  rows.forEach(([, section, subject], i) => {
    const parts = contexts.eq(i).children("span");
    assert.equal(parts.length, 2);
    assert.equal(parts.eq(0).text(), section);
    assert.equal(parts.eq(1).text(), subject);
  });
  const other = load(renderToStaticMarkup(<PublicLatestNewsBlock items={items} />));
  assert.deepEqual(other(".public-news-label").map((_, el) => other(el).text()).get(), rows.map(([label]) => label));
});

test("na abertura cabem cinco Últimas completas depois de excluir a manchete e a lateral",()=>{
  const list=Array.from({length:9},(_,i)=>({id:String(i),title:"Um título longo da redação "+i,
    linkUrl:"/noticias/"+i,timeLabel:"18:05 · REAÇÕES | Clube A 2-1 Clube B"}));
  const draw=(items:typeof list)=>load(renderToStaticMarkup(<PublicEditorialLayout
    scope="matchday" latestNewsTitle="Últimas" latestNews={items}
    headline={{...list[0],fallbackTitle:"",fallbackSubtitle:""}}
    sideBlock={{...list[1],isPublished:true}}
    belowHeadline={{highlights:[],highlightHeading:"",showRoundupVideo:false,roundupItems:[],complementary:{isPublished:false}}}
  />));
  const $=draw(list);
  assert.deepEqual($(".public-news-title").map((_,n)=>$(n).attr("href")).get(),list.slice(2,7).map(i=>i.linkUrl));
  assert.equal($(".public-news-meta time").length,5);
  assert.equal(draw(list.slice(0,5))(".public-news-title").length,3);
  assert.equal(load(renderToStaticMarkup(<PublicLatestNewsBlock title="Últimas" items={list}/>))(".public-news-title").length,9);
});

test("as Últimas de texto não carregam nem pré-carregam as fotografias ocultas", () => {
  const items = Array.from({ length: 20 }, (_, i) => ({
    id: String(i), title: "Notícia " + i, linkUrl: "/noticias/" + i, imageUrl: "/ensaio-" + i + ".jpg",
  }));
  for (const props of [
    { constrainToMainColumn: true }, { constrainToFourNewsGrid: true },
    { constrainToCompanionZone: true }, { sectionFlow: true }, { fitLiveOpening: true },
  ]) {
    const markup = renderToStaticMarkup(<PublicLatestNewsBlock items={items} {...props} />);
    const $ = load(markup);
    assert.equal($(".public-news-title").length, items.length);
    assert.equal($("img, link[as=image]").length, 0);
    assert.doesNotMatch(markup, /ensaio-/);
  }

  const home = load(renderToStaticMarkup(<PublicLatestNewsBlock items={items} showFirstThumbnail />));
  assert.equal(home("img").length, 1);
  assert.equal(home("img").attr("src"), "/ensaio-0.jpg");
  assert.equal(home("link[as=image]").length, 0);
  assert.match(home('picture source[media="(max-width: 760px)"]').attr("srcset") ?? "", /^data:image\//);
  const noFirst = [{ ...items[0], imageUrl: null }, ...items.slice(1)];
  assert.doesNotMatch(renderToStaticMarkup(<PublicLatestNewsBlock items={noFirst} showFirstThumbnail />), /ensaio-/);
});
