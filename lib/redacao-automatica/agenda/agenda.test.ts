import test from "node:test";
import assert from "node:assert/strict";
import { channels, collectAgenda, parseChannel } from "./collector";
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

const item = (link: string, date: string, title = "Notícia") =>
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
  assert.equal(calls.length, 8);
  assert.ok(calls.every((link) => !/(record\.pt|abola\.pt|ojogo\.pt|maisfutebol)/.test(link)));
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
