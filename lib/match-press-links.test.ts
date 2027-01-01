import assert from "node:assert/strict";
import test from "node:test";
import { conferenceChoices } from "./match-press-links";
import { GET, POST } from "../app/api/admin/editorial/artigos/conferencias/route";

test("CI mostra uma ligação para uma síntese comum e nenhuma para destinos inválidos", () => {
  const links = [{ slug: "antevisao", home: "Vasco Seabra", away: "Marco Silva" }];
  assert.deepEqual(conferenceChoices([...links, ...links], "Rio Ave", "Benfica"), [
    { href: "/noticias/antevisao", coach: "Vasco Seabra e Marco Silva", club: "Rio Ave e Benfica" }
  ]);
  assert.deepEqual(conferenceChoices(null, "A", "B"), []);
  assert.deepEqual(conferenceChoices([{ slug: "../a", home: "A" }, { slug: "x", away: "  " }], "A", "B"), []);
});

test("CI identifica o treinador, o clube e o endereço de cada peça", () => {
  assert.deepEqual(conferenceChoices([{ home: "Ricardo Silva", slug: "a" }, { away: "Francesco Farioli", slug: "b" }],
    "Famalicão", "Porto"), [
    { href: "/noticias/a", coach: "Ricardo Silva", club: "Famalicão" },
    { href: "/noticias/b", coach: "Francesco Farioli", club: "Porto" },
  ]);
});

test("o editor reserva o lado ocupado e valida mudanças no servidor sem regravar o artigo", async t => {
  const game = "00000000-0000-4000-8000-000000000001";
  const article = "00000000-0000-4000-8000-000000000002";
  const day = "00000000-0000-4000-8000-000000000003";
  const rev = "00000000-0000-4000-8000-000000000004";
  const origin = "https://example.test";
  const base = origin + "/api/admin/editorial/artigos/conferencias";
  const prev = { ...process.env };
  process.env.NEXT_PUBLIC_SUPABASE_URL = origin;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "local-test";
  t.after(() => {
    for (const key of ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]) {
      if (prev[key] === undefined) delete process.env[key]; else process.env[key] = prev[key];
    }
  });
  const calls = t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const target = new URL(url);
    if (target.pathname === "/rest/v1/editorial_articles") {
      assert.equal(target.searchParams.get("matchday_id"), "eq." + day);
      if (target.searchParams.get("id") !== "eq." + article) return Response.json([]);
      return Response.json([{ competition_id: "liga", season_id: "epoca", link: { match_id: game } }]);
    }
    if (target.pathname === "/rest/v1/matches") {
      assert.equal(target.searchParams.get("competition_id"), "eq.liga");
      assert.equal(target.searchParams.get("season_id"), "eq.epoca");
      assert.equal(target.searchParams.get("matchday_id"), "not.is.null");
      const filter = target.searchParams.get("or") ?? "";
      assert.ok(filter.includes("matchday_id.eq." + day));
      assert.ok(filter.includes("id.eq." + game));
      assert.match(filter, /and\(kickoff_at\.gte\.[\d-]+,kickoff_at\.lt\.[\d-]+\)/);
      assert.equal(target.searchParams.get("status"), "in.(scheduled,live,halftime)");
      return Response.json([{ id: game, round: { number: 17 }, kickoff_at: "2027-01-02T20:30:00Z", home: { name: "Famalicão" }, away: { name: "Porto" },
        links: [{ article_id: "other", home_coach: "Ricardo Silva" }] }]);
    }
    assert.equal(target.pathname, "/rest/v1/rpc/set_match_press_conference");
    const params = JSON.parse(String(init.body));
    assert.equal(params.p_article, article);
    assert.equal(params.p_day, day);
    assert.equal(params.p_match, game);
    if (params.p_expected === rev) return Response.json({ message: "press-changed" }, { status: 400 });
    assert.equal(params.p_home, null);
    assert.equal(params.p_away, "Francesco Farioli");
    return Response.json([{ revision: rev }]);
  });
  const input = { article, day, match: game, home: "", away: "Francesco Farioli", revision: null };
  const submit = (body: object, site = origin) => POST(new Request(base,
    { method: "POST", headers: { origin: site }, body: JSON.stringify(body) }));
  assert.equal((await submit(input, "https://outside.test")).status, 403);
  assert.equal((await submit({ ...input, away: "" })).status, 400);
  assert.equal((await submit({ ...input, match: "x" })).status, 400);
  assert.equal((await submit({ ...input, match: null, away: "" })).status, 400);
  assert.equal(calls.mock.callCount(), 0);
  const items = await (await GET(new Request(base + "?article=" + article + "&day=" + day))).json();
  assert.equal(items[0].round, 17);
  assert.equal(items[0].kickoff, "2027-01-02T20:30:00Z");
  assert.equal(items[0].homeTaken, true);
  assert.equal(items[0].awayTaken, false);
  assert.deepEqual(await (await submit(input)).json(), { revision: rev });
  assert.equal((await submit({ ...input, revision: rev })).status, 409);
  assert.equal((await GET(new Request(base + "?article=" + rev + "&day=" + day))).status, 400);
  assert.equal(calls.mock.callCount(), 5);
});

test("o centro do CI acompanha o eixo do canal na edição, incluindo a faixa abaixo do cartão", async () => {
  const { readFile } = await import("node:fs/promises");
  const [ci, edition] = await Promise.all(["MatchConference", "PublicMatchdayEdition"].map(name =>
    readFile(new URL(`../components/public/${name}.module.css`, import.meta.url), "utf8")));
  const trigger = ci.match(/\.trigger\s*\{([^}]+)\}/)?.[1] ?? "";
  assert.match(edition, /\[data-public-match-broadcast\]\s*\{[^}]*inset-block-start: calc\(var\(--edition-strip-detail-axis\) - 9px\)/);
  assert.match(trigger, /inset-block-start: var\(--edition-strip-detail-axis[,)]/);
  assert.match(trigger, /translate: 0 -50%/);
  const icon = ci.match(/\.trigger > svg\s*\{([^}]+)\}/)?.[1] ?? "";
  assert.match(icon, /position: absolute/);
  assert.match(icon, /top: 50%;\s*left: 50%;\s*translate: -50% -50%/);
});

test("só a presença do microfone desloca o logótipo de TV na barra", async () => {
  const { readFile } = await import("node:fs/promises");
  const [ci, strip] = await Promise.all(["MatchConference", "PublicMatchStrip"].map(name =>
    readFile(new URL(`../components/public/${name}.module.css`, import.meta.url), "utf8")));
  assert.match(ci, /\.trigger\s*\{[^}]*left: calc\(var\(--match-card-inline-padding, 6px\) \+ 8\.6px\)/);
  assert.match(strip, /right: var\(--match-broadcast-inset, 15\.2px\)/);
  assert.match(strip, /\.broadcast:has\(\+ \[data-public-conference\]\)\s*\{\s*--match-broadcast-inset: 10\.4px/);
});
