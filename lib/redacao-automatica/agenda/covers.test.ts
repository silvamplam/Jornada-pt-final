import test from "node:test";
import assert from "node:assert/strict";
import { channels, collectAgenda, parseChannel, type Progress } from "./collector";
import { parseCover, covers } from "./covers";
import { inWindow } from "./model";

const now = Date.parse("2026-12-22T08:18:00Z");
const at = (age: number) => new Date(now - age * 60000).toISOString();
const link = (n: number) => "https://www.abola.pt/noticias/porto-em-famalicao-123456789012345678" + n;
const item = (n: number, age: number, title = "Porto vence o jogo em Famalicão", url = link(n)) =>
  `<url><loc>${url}</loc><news:news><news:title>${title}</news:title><news:publication_date>${at(age)}</news:publication_date></news:news></url>`;
const xml = (...items: string[]) =>
  '<urlset xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">' + items.join("") + "</urlset>";
const featured = (n: number, rank: number) =>
  `<a data-section="top-slider_2" data-position="${rank}" href="${link(n)}">Os destaques de Porto e Sporting ${n}</a>`;
const resolveHostname = async () => [{ address: "93.184.216.34", family: 4 }];
const skip = { due: at(-360), checked: at(0), okAt: at(0), count: 0, failures: 0, error: null };
const progress = (except: string): Progress =>
  Object.fromEntries(
    [...Object.keys(channels), "cover_abola", "cover_zerozero"]
      .filter((k) => k !== except)
      .map((k) => [k, skip]),
  );

test("A BOLA filtra vídeos, galerias, futuro, datas antigas e o mesmo ID com outro título", () => {
  const rows = parseChannel(
    "abola",
    xml(
      item(1, 8),
      item(1, 8, "Porto ganha", link(1).replace("porto", "fc-porto")),
      item(2, 2, "Destaque da manhã", link(2).replace("noticias", "video")),
      item(3, 3, "Imagens da vitória", link(3).replace("noticias", "galeria")),
      item(4, -5),
      item(5, 2881),
      item(6, 5, "Outra fonte", link(6).replace("www.abola", "www.fonte")),
      item(7, 5, "Endereço inválido", "https://www.abola.pt/noticias/invalido-123"),
    ),
    now,
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].url, link(1));
  assert.equal(rows[0].published, at(8));
  assert.equal(
    inWindow({ ...rows[0], revised: null, first: at(0), previous: null }, "covers", 60, now),
    false,
  );
});

test("um título que expira não reenvia o XML. Novidades e correções tardias continuam a chegar", async () => {
  let feed = xml(item(1, 2875), item(2, 10));
  const opts = {
    resolveHostname,
    fetchImpl: async () => new Response(feed, { headers: { "Content-Type": "text/xml" } }),
  };
  const first = await collectAgenda(progress("abola"), now, opts);
  assert.equal(first.headlines.length, 2);
  const second = await collectAgenda(first.progress, now + 600000, opts);
  assert.equal(second.headlines.length, 0);
  assert.equal(second.progress.abola?.count, 1);
  feed = xml(item(1, 2875), item(2, 10), item(3, -15));
  const more = await collectAgenda(second.progress, now + 1200000, opts);
  assert.deepEqual(
    more.headlines.map((x) => x.url),
    [link(3)],
  );
  feed = xml(item(1, 2875), item(2, 10, "O Porto regressa a casa"), item(3, -15), item(4, 4));
  const revised = await collectAgenda(more.progress, now + 1800000, opts);
  assert.equal(revised.headlines.length, 3);
  assert.ok(revised.headlines.some((x) => x.title === "O Porto regressa a casa"));
});

test("a ordem do jornal prevalece sobre a ordem no HTML e omite imagens, publicidade e domínios externos", () => {
  const html =
    featured(3, 3) +
    featured(1, 1) +
    featured(1, 1) +
    featured(2, 2).replace("www.abola.pt", "www.abola.pt.evil.example") +
    featured(2, 2).replace("/noticias/", "/video/") +
    featured(4, 4).replace(/>Os destaques[^<]+/, ">Publicidade");
  assert.deepEqual(
    parseCover("abola", html).map((x) => x.rank),
    [1, 3],
  );
  assert.throws(() => parseCover("abola", featured(1, 1) + featured(2, 1)), /invalid_cover/);
  assert.throws(
    () => parseCover("zerozero", '<div class="rotator_content"><a href="javascript:alert(1)">Erro</a></div>'),
    /invalid_cover/,
  );
  const zero =
    '<div class="rotator_content"><a href="/noticias/um/123"><span>Futebol</span><h2>Primeiro título</h2></a><a href="/noticias/dois/123">Outro título</a></div>';
  assert.deepEqual(
    parseCover("zerozero", zero).map((x) => [x.title, x.rank]),
    [["Primeiro título", 1]],
  );
});

test("uma capa vazia, uma resposta inalterada e uma troca de posições nunca escrevem notícias", async () => {
  let html = featured(1, 1) + featured(2, 2);
  let etag: string | null = null;
  const opts = {
    resolveHostname,
    fetchImpl: async (_: Parameters<typeof fetch>[0], init?: RequestInit) => {
      etag = new Headers(init?.headers).get("If-None-Match");
      return html === "304"
        ? new Response(null, { status: 304 })
        : new Response(html, { headers: { "Content-Type": "text/html", ETag: '"original"' } });
    },
  };
  const a = await collectAgenda(progress("cover_abola"), now, opts);
  assert.equal(a.editions.length, 1);
  html = "304";
  const same = await collectAgenda(a.progress, now + 900000, opts);
  assert.equal(etag, '"original"');
  assert.equal(same.editions.length, 0);
  html = "<main>Indisponível</main>";
  const failure = await collectAgenda(same.progress, now + 1800000, opts);
  assert.equal(failure.progress.cover_abola?.error, "invalid_cover");
  assert.equal(failure.progress.cover_abola?.okAt, at(-15));
  assert.equal(failure.editions.length, 0);
  html = featured(1, 2) + featured(2, 1);
  const swap = await collectAgenda(failure.progress, now + 3600000, opts);
  assert.deepEqual(
    swap.editions[0].slots.map((x) => x.url),
    [link(2), link(1)],
  );
  assert.equal([...a.headlines, ...same.headlines, ...failure.headlines, ...swap.headlines].length, 0);
});

test("só a ação manual lê o Record, sem seguir artigos nem desencadear os outros canais", async () => {
  const paths: string[] = [];
  const opts = {
    resolveHostname,
    fetchImpl: async (input: Parameters<typeof fetch>[0]) => {
      paths.push(String(input));
      return new Response(
        '<section class="manchetes"><a href="/mercado/detalhe/direto?ref=HP_1">Mercado a mexer</a></section>',
        { headers: { "Content-Type": "text/html" } },
      );
    },
  };
  const a = await collectAgenda({}, now, { ...opts, mode: "record" });
  assert.equal(a.editions[0].slots[0].url, "https://www.record.pt/mercado/detalhe/direto");
  await collectAgenda(a.progress, now + 60000, { ...opts, mode: "record" });
  assert.deepEqual(paths, [covers.record.url]);
  paths.length = 0;
  const legacy = await collectAgenda(progress("abola"), now, { ...opts, mode: "legacy" });
  assert.equal(legacy.editions.length, 0);
  assert.deepEqual(paths, []);
});
