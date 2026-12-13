import assert from "node:assert/strict";
import test from "node:test";

import { chronicleOption, type ChronicleFixture } from "./editorial-chronicle";
import { readPublicMatchChronicleLinks } from "./public-match-chronicles";

const fixture: ChronicleFixture = {
  id: "game",
  home: { public_name: "Porto", short_name: "FCP", name: "FC Porto" },
  away: { public_name: null, short_name: "Braga", name: "SC Braga" },
  home_score: 0,
  away_score: 1,
  status: "finished",
  link: null,
};

test("opções do editor mantêm a ordem, os zeros, as designações públicas e a ocupação do cartão", () => {
  const link = { article_id: "article", article: { title: "Crónica", status: "draft" } };
  assert.equal(chronicleOption(fixture).label, "Porto 0-1 Braga");
  assert.equal(chronicleOption({ ...fixture, link: [] }).articleId, null);
  for (const value of [link, [link]]) {
    const option = chronicleOption({ ...fixture, link: value });
    assert.equal(option.articleId, link.article_id);
    assert.equal(option.draft, true);
    assert.equal(option.title, link.article.title);
  }
  assert.equal(chronicleOption({
    ...fixture, home_score: null, away_score: null, status: "postponed",
  }).label, "Porto x Braga · adiado");
});

test("as barras leem apenas crónicas publicadas, incluindo a de um adiado noutra jornada", async (t) => {
  const env = process.env;
  t.mock.property(process, "env", {
    ...env, NEXT_PUBLIC_SUPABASE_URL: "http://localhost", SUPABASE_SERVICE_ROLE_KEY: "local",
  });
  const calls: URL[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    calls.push(new URL(url));
    return Response.json([{ match_id: "game", article: { slug: "cronica-do-jogo" } }]);
  });
  assert.deepEqual(await readPublicMatchChronicleLinks([]), {});
  const links = { game: "/noticias/cronica-do-jogo" };
  assert.deepEqual(await readPublicMatchChronicleLinks([fixture]), links);
  assert.deepEqual(await readPublicMatchChronicleLinks([{ id: "other" }], "article"), links);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].searchParams.get("match_id"), "in.(game)");
  assert.equal(calls[1].searchParams.get("or"), "(match_id.in.(other),article_id.eq.article)");
  for (const url of calls) {
    assert.equal(url.pathname, "/rest/v1/match_chronicles");
    assert.equal(url.searchParams.get("article.status"), "eq.published");
    assert.match(url.searchParams.get("select")!, /editorial_articles!inner/);
  }
});
