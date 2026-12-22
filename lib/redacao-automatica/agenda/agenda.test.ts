import test from "node:test";
import assert from "node:assert/strict";
import { groupIds, groupMembers, scopeMembers } from "./catalog";
import { editorialTitle } from "./quality";
import { channels, collectAgenda, parseChannel, type Progress } from "./collector";
import { agendaView, frequentNames, inWindow, type AgendaFilter, type Mention, type View } from "./model";

const now = Date.parse("2026-12-14T13:00:00Z");
const at = (age: number) => new Date(now - age * 60000).toISOString();
const filter: AgendaFilter = { query: "", source: "", sector: "", order: "recent" };
function piece(title: string, url: string, source: Mention["source"] = "rtp", age = 10): Mention {
  return {
    title,
    url: "https://www.rtp.pt/" + url,
    source,
    published: at(age),
    first: at(1),
    revised: null,
    previous: null,
  };
}
function view(articles: Mention[], options: Partial<AgendaFilter> = {}, mode: View = "current") {
  return agendaView(
    { articles, status: {}, enabled: true, view: mode, at: at(0), minutes: 60, truncated: false },
    { ...filter, ...options },
  );
}

test("a primeira menção entra e uma URL repetida não cria outra peça", () => {
  const item = piece("Uma notícia", "a");
  assert.equal(view([item, item]).total, 1);
  assert.equal(view([item]).topics.length, 1);
});

test("hora de descoberta, data ausente e futuro nunca simulam atualidade", () => {
  const old = piece("Mais tarde", "a", "rtp", 66);
  const items = [old, { ...old, url: "b", published: null }, piece("Amanhã", "c", "rtp", -1)];
  assert.equal(view(items).total, 0);
  assert.equal(view(items, {}, "context").total, 1);
  assert.equal(view(items, {}, "edits").total, 0);
});

test("o minuto de corte entra só em Atualidade e cada janela exclui peças com mais de 48h", () => {
  for (const n of [15, 60, 180, 360]) {
    const item = piece("No limite", "a", "rtp", n);
    assert.ok(inWindow(item, "current", n, now));
    assert.ok(!inWindow(item, "context", n, now));
    assert.ok(!inWindow({ ...item, published: at(2881) }, "context", n, now));
  }
});

test("edições de artigos anteriores ficam separadas. A data original decide a vista", () => {
  const old = { ...piece("Transferência", "a", "rtp", 122), revised: at(8) };
  const recent = { ...piece("Outra transferência", "b"), revised: at(2) };
  assert.deepEqual(view([recent, old]).topics[0].items, [recent]);
  assert.equal(view([recent, old]).edits, 1);
  assert.deepEqual(view([recent, old], {}, "edits").topics[0].items, [old]);
  assert.equal(view([old], {}, "context").edits, 0);
});

test("os meios são contados em separado do número de peças. Busca por palavras inteiras", () => {
  const items = [
    piece("Marco Silva contesta castigo de Durán", "1"),
    piece("Castigo de Jhon Durán contestado por Marco Silva", "2", "abola"),
    piece("Marco Silva comenta castigo de Duran", "3"),
    piece("Lesão durante o combate", "4"),
  ];
  const result = view(items, { query: "duran" });
  assert.deepEqual([result.total, result.outlets, result.topics.length], [3, 2, 1]);
  assert.equal(view(items, { query: "duran", source: "abola" }).total, 1);
  assert.equal(view(items, { order: "single" }).total, 1);
});

test("equipas repetidas não juntam modalidades, equipa B nem adversários diferentes", () => {
  const items = [
    piece("FC Porto vence o Sporting", "1"),
    piece("Sporting empatou com FC Porto no hóquei", "2"),
    piece("Sporting B recebe FC Porto B", "3"),
    piece("FC Porto recebe Sporting de Braga", "4"),
    piece("Sp. Braga falha no Dragão frente ao Porto", "5", "record"),
  ];
  assert.equal(view(items).topics.length, 4);
  assert.equal(view(items, { query: "Sporting" }).total, 3);
  assert.equal(view(items, { query: "Braga" }).topics[0].outlets, 2);
  assert.equal(view(items, { sector: "Modalidades" }).total, 1);
});

const item = (link: string, date: string, title = "Braga vence em Faro") =>
  "<item><title><![CDATA[" +
  title +
  "]]></title><link>" +
  link +
  "</link><pubDate>" +
  date +
  "</pubDate></item>";
const rss = (content: string) => '<rss version="2.0"><channel>' + content + "</channel></rss>";
const rtpLink = "https://www.rtp.pt/noticias/desporto/liga_d1234";

test("RSS só retém metadados. Sem links externos, scripts, duplicados ou publicações futuras", () => {
  const body = rss(
    item(rtpLink + "?utm_medium=rss#id", at(12), "<b>Uma</b> peça") +
      item(rtpLink, at(15)) +
      item("https://externo.pt/teste", at(12)) +
      item("javascript:alert(1)", at(2)) +
      item(rtpLink + "/1", at(-5)) +
      item(rtpLink + "/2", at(2881)) +
      item(rtpLink + "/3", "2026-12-14"),
  );
  assert.deepEqual(parseChannel("rtp", body + "\n<!-- estatísticas -->", now), [
    { source: "rtp", url: rtpLink, published: at(12), title: "Uma peça", updated: null },
  ]);
  assert.throws(() => parseChannel("rtp", body.slice(0, -7), now));
  assert.throws(() => parseChannel("rtp", "<!DOCTYPE rss>" + body, now));
});

test("a hora sem fuso do Notícias ao Minuto é tratada segundo a hora de Lisboa no verão", () => {
  const t = Date.parse("2026-07-14T12:00Z");
  const [article] = parseChannel(
    "noticias",
    rss(item("https://www.noticiasaominuto.com/desporto/teste", "2026-07-14 12:30:00")),
    t,
  );
  assert.equal(article.published, "2026-07-14T11:30:00.000Z");
});

const resolveHostname = async () => [{ address: "93.184.216.34", family: 4 }];
test("o relógio de cada fonte, os pedidos condicionais e os erros são independentes", async () => {
  const calls: string[] = [];
  const opts = {
    resolveHostname,
    fetchImpl: async (url: Parameters<typeof fetch>[0], init?: RequestInit) => {
      calls.push(String(url));
      if (String(url) === channels.rtp.url) {
        if (new Headers(init?.headers).get("If-None-Match") === '"a1"')
          return new Response(null, { status: 304 });
        return new Response(rss(item(rtpLink, at(4))), {
          headers: { "Content-Type": "text/xml", etag: '"a1"' },
        });
      }
      return new Response(null, { status: 503 });
    },
  };
  const one = await collectAgenda({}, now, opts);
  assert.equal(calls.length, Object.keys(channels).length + 2);
  assert.ok(calls.every((link) => !/(record\.pt|ojogo\.pt)/.test(link)));
  assert.deepEqual(
    calls.filter((link) => link.includes("maisfutebol")),
    ["https://maisfutebol.iol.pt/rss.xml"],
  );
  assert.equal(one.headlines.length, 1);
  assert.equal(one.progress.bbc?.error, "HTTP 503");
  calls.length = 0;
  const two = await collectAgenda(one.progress, now + 60000, opts);
  assert.equal(calls.length, 0);
  const three = await collectAgenda(two.progress, now + 300000, opts);
  assert.deepEqual(calls, [channels.rtp.url]);
  assert.equal(three.headlines.length, 0);
  assert.equal(three.progress.rtp?.okAt, at(-5));
  assert.equal(three.progress.rtp?.count, 1);
});

test("uma falha posterior preserva a última leitura boa e não gera peças", async () => {
  const one = await collectAgenda({}, now, {
    resolveHostname,
    fetchImpl: async () =>
      new Response(rss(item(rtpLink, at(1))), { headers: { "Content-Type": "application/xml" } }),
  });
  const two = await collectAgenda(one.progress, now + 300000, {
    resolveHostname,
    fetchImpl: async () => new Response("<html/>", { headers: { "Content-Type": "text/html" } }),
  });
  assert.equal(two.progress.rtp?.okAt, at(0));
  assert.ok(two.progress.rtp?.error);
  assert.equal(two.headlines.length, 0);
});

test("duas histórias de Amorim dão duas menções ao nome, sem fundir as histórias", () => {
  const a = piece("Di Canio aconselha jogador a Ruben Amorim", "1");
  const b = piece("Allegri recusa entrevista após explicações de Ruben Amorim", "2", "abola");
  const { topics } = view([a, b]);
  assert.equal(topics.length, 2);
  assert.deepEqual(frequentNames(topics), [{ name: "Ruben Amorim", count: 2, outlets: 2 }]);
});

test("só a primeira expiração sem leitura anterior permite uma nova tentativa no ciclo seguinte", async () => {
  const state = { checked: at(0), due: at(-120), okAt: null, error: "timeout", failures: 1, count: 0 };
  const progress: Progress = Object.fromEntries(
    [...Object.keys(channels), "cover_abola", "cover_zerozero"].map((id) => [id, { ...state, error: "HTTP 429" }]),
  );
  progress.fifa = state;
  progress.uefa = { ...state, failures: 2 };
  progress.nacional = { ...state, okAt: at(30) };
  const calls: string[] = [];
  const options = {
    resolveHostname,
    fetchImpl: async (url: Parameters<typeof fetch>[0]) => {
      calls.push(String(url));
      return new Response(null, { status: 503 });
    },
  };
  await collectAgenda(progress, now + 60000, options);
  assert.equal(calls.length, 0);
  const second = await collectAgenda(progress, now + 300000, options);
  await collectAgenda(second.progress, now + 600000, options);
  assert.deepEqual(calls, [channels.fifa.url]);
  assert.equal(second.progress.fifa?.failures, 2);
});

test("Em comum conserva nomes completos sem destacar palavras soltas da mesma expressão", () => {
  const items = [
    piece("Depois da vitória, De La Fuente escolhe o onze", "1", "maisfutebol"),
    piece("Espanha renova com De La Fuente depois do Europeu", "2", "zerozero"),
    piece("Presidente de la federación dimite", "3", "as"),
    piece("El presidente de la comisión responde", "4", "marca"),
  ];
  assert.deepEqual(frequentNames(view(items).topics), [{ name: "De La Fuente", count: 2, outlets: 2 }]);
  assert.equal(view(items, { query: "depois" }).total, 2);
});

test("catálogo e canais concordam, sem duplicação de meios ou acesso a artigos", () => {
  const sources = groupIds.flatMap(groupMembers);
  assert.equal(new Set(sources).size, sources.length);
  assert.deepEqual(
    sources.filter((x) => x !== "record").sort(),
    Object.keys(channels).sort(),
  );
  assert.equal(new Set(Object.values(channels).map((c) => c.url)).size, Object.keys(channels).length);
  for (const channel of Object.values(channels)) assert.equal(new URL(channel.url).protocol, "https:");
  assert.equal(scopeMembers("__proto__").length, 0);
  assert.equal(scopeMembers("ojogo").length, 0);
  assert.equal(scopeMembers("portugal").includes("bbc"), false);
  assert.ok(scopeMembers("portugal").includes("zerozero"));
});

test("um título exclusivo regional entra, repetições no mesmo meio e anúncios ficam de fora", () => {
  const title = "Marítimo fecha a contratação de um avançado";
  const a = piece(title, "a", "funchal");
  const b = piece("VÍDEO: " + title, "b", "funchal");
  const c = piece(title, "c", "maisfutebol");
  const d = piece("Lotaria de Fim de Ano, preços e prémios", "d", "record");
  assert.equal(view([a, b, c, d]).total, 2);
  assert.equal(view([a, b, c, d]).outlets, 2);
  assert.equal(view([a, b, c, d], { source: "regional" }).total, 1);
});

test("publicidade, jogos de sorte, chamadas vazias e promoções não são notícias", () => {
  for (const title of [
    "Bónus de boas-vindas de 100 euros",
    "Onde ver o dérbi da Luz",
    "Saiba quem é",
    "Passatempo do Mundial",
    "Dove vedere la Juve",
    "Quem será?",
    "O que vai dar hoje na TV? Consulte a lista",
    "Sigue la rueda de prensa en streaming",
    "Fantasy football tips",
    "Bilhetes à venda para Braga",
    "Milan en directo | Serie A",
    "Who am I? Plus today's other quizzes",
  ])
    assert.equal(editorialTitle(title, "https://example.test/a"), false, title);
  for (const title of [
    "Porto vence na Liga Betclic",
    "Benfica aposta em jovem de 19 anos",
    "Clubes chegam a acordo sobre direitos de televisão",
    "Investigação às apostas ilegais chega à Liga",
    "Portugal vence por 2-1",
    "Sorteio da Taça coloca Braga no Dragão",
  ])
    assert.equal(editorialTitle(title, "https://example.test/a"), true, title);
});

test("as fichas permanentes da RMC não contam como notícias novas mesmo com data recente", () => {
  const dossier = "https://rmcsport.bfmtv.com/football/liga/real-madrid_DN-202304140701.html";
  const story = "https://rmcsport.bfmtv.com/football/liga/real-madrid-gagne_AN-202612140701.html";
  const title = "Real Madrid gagne à Valence";
  const xml = rss(item(dossier, at(1), "Real Madrid") + item(story, at(2), title));
  assert.deepEqual(
    parseChannel("rmc", xml, now).map((article) => article.url),
    [story],
  );
  const old = { ...piece("Real Madrid", "ficha", "rmc"), url: dossier };
  assert.equal(view([old, { ...piece(title, "jogo", "rmc"), url: story }]).total, 1);
});

test("listas generalistas não confundem cidades ou cultura com notícias de futebol", () => {
  const story = (title: string, cat: string) =>
    item("https://maisguimaraes.pt/cultura/" + encodeURIComponent(title), at(10), title).replace(
      "</item>",
      "<category>" + cat + "</category></item>",
    );
  const stories = [
    story("Porto e Braga aprovam orçamento", "Política"),
    story("Espetáculo de Gil Vicente", "Cultura"),
    story("Sub-19 recebem o Fafe", "Desporto"),
    story("Sporting vence no Porto", "Patrocinado"),
  ];
  const res = parseChannel("maisguimaraes", rss(stories.join("")), now);
  assert.deepEqual(
    res.map((a) => a.title),
    ["Sub-19 recebem o Fafe"],
  );
  assert.deepEqual(parseChannel("maisguimaraes", rss(stories[0]), now), []);
});

test("fonte oficial isolada da circulação, incluindo quando o tema e o título coincidem", () => {
  const press = piece("Nacional confirma renovação", "1", "zerozero");
  const club = piece(press.title, "2", "nacional");
  const stories = [club, press];
  assert.deepEqual(view(stories).topics[0].items, [press]);
  assert.deepEqual(view(stories, { source: "official" }).topics[0].items, [club]);
  assert.deepEqual(view(stories, { source: "nacional" }).topics[0].items, [club]);
});

test("XML de notícias exige data de publicação, âmbito e domínio corretos", () => {
  const loc = "https://www.dn.pt/desporto/peca";
  const url = (link: string, published: string) =>
    "<url><loc>" +
    link +
    "</loc><lastmod>" +
    at(2) +
    "</lastmod><news:news><news:title>Porto e Braga defrontam-se</news:title><news:publication_date>" +
    published +
    "</news:publication_date></news:news></url>";
  const xml = (s: string) =>
    '<urlset xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">' + s + "</urlset>";
  const batch = parseChannel(
    "dn",
    xml(
      url(loc, at(65)) +
        url(loc + "bad", "") +
        url("https://www.dn.pt/mundo/peca", at(12)) +
        url("https://outro.pt/desporto/noticia", at(12)),
    ),
    now,
  );
  assert.deepEqual(
    batch.map((a) => [a.url, a.published, a.updated]),
    [[loc, at(65), null]],
  );
  assert.throws(() =>
    parseChannel(
      "gazzetta",
      '<!DOCTYPE xml SYSTEM "https://x.pt/">' + xml(url("https://www.gazzetta.it/calcio/test", at(1))),
      now,
    ),
  );
  assert.equal(
    parseChannel("gazzetta", "<!DOCTYPE xml>" + xml(url("https://www.gazzetta.it/calcio/test", at(1))), now)
      .length,
    1,
  );
  assert.equal(
    parseChannel(
      "fifa",
      xml(url("https://www.fifa.com/en/aa", at(1)) + url("https://www.fifa.com/pt/aa", at(1))),
      now,
    ).length,
    1,
  );
});

test("no máximo oito pedidos simultâneos, sem seguir redirecionamentos para artigos", async () => {
  let peak = 0,
    active = 0;
  const calls: string[] = [];
  const batch = await collectAgenda({}, now, {
    resolveHostname,
    fetchImpl: async (input) => {
      peak = Math.max(peak, ++active);
      calls.push(String(input));
      await new Promise((resolve) => setTimeout(resolve, 1));
      active--;
      return new Response(null, { status: 302, headers: { location: "https://maisfutebol.iol.pt/noticia" } });
    },
  });
  assert.equal(peak, 8);
  assert.equal(calls.length, Object.keys(channels).length + 2);
  assert.ok(!calls.includes("https://maisfutebol.iol.pt/noticia"));
  assert.equal(batch.headlines.length, 0);
});
