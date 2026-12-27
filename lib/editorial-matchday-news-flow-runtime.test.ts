import assert from "node:assert/strict";
import test from "node:test";

import {
  ensurePublishedArticleInLatest,
  ensurePublishedArticlesInLatestBatch,
  finalizePublishedArticlesInLatestBatch,
} from "@/lib/editorial-matchday-news-flow";

const matchdayId = "8a000000-0000-4000-8000-000000000001";
const articleId = "8a000000-0000-4000-8000-000000000101";

const article = {
  id: articleId,
  slug: "boundary-runtime-article",
  label: "TESTE",
  title: "Boundary runtime article",
  subtitle: "Subtitle",
  body: "Body",
  image_url: "https://example.test/runtime.jpg",
  author: "Author",
  published_at: "2026-09-05T10:30:00.000Z",
  created_at: "2026-09-05T10:00:00.000Z",
  matchday_id: matchdayId,
  status: "published",
};

const position = {
  article: articleId, matchday_id: matchdayId, path: "/noticias/" + article.slug,
  latest_id: null, next_position: 1002,
};

type RecordedRequest = Readonly<{
  url: string;
  method: string;
  body: unknown;
}>;

function withSupabaseFetch(
  respond: (url: string, method: string) => Response,
) {
  const requests: RecordedRequest[] = [];
  const previousUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const previousKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const previousFetch = globalThis.fetch;
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://boundary-runtime.supabase.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role";
  globalThis.fetch = (async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    requests.push({
      url,
      method,
      body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
    });
    return respond(url, method);
  }) as typeof fetch;

  return {
    requests,
    restore() {
      globalThis.fetch = previousFetch;
      if (previousUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      else process.env.NEXT_PUBLIC_SUPABASE_URL = previousUrl;
      if (previousKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      else process.env.SUPABASE_SERVICE_ROLE_KEY = previousKey;
    },
  };
}

test("finalize batch chama settings autorizado antes de normalize", async () => {
  const mock = withSupabaseFetch(() => new Response(null, { status: 204 }));
  try {
    await finalizePublishedArticlesInLatestBatch(matchdayId);
  } finally {
    mock.restore();
  }

  assert.deepEqual(
    mock.requests.map(({ url }) => new URL(url).pathname),
    [
      "/rest/v1/rpc/set_matchday_latest_news_settings_v15",
      "/rest/v1/rpc/normalize_matchday_latest_news_order",
    ],
  );
  assert.equal(
    mock.requests.some(({ url }) => url.includes("matchday_editorials")),
    false,
  );
});

test("create de lote entra em Ultimas sem placement e finalize completa", async () => {
  const mock = withSupabaseFetch((url, method) => {
    if (url.includes("editorial_articles?")) {
      return Response.json([article]);
    }
    if (url.includes("rpc/newsroom_latest_positions_v1?") && method === "GET") {
      return Response.json([position]);
    }
    return new Response(null, { status: 204 });
  });
  try {
    await ensurePublishedArticleInLatest(matchdayId, articleId, {
      deferGlobalSync: true,
    });
    await finalizePublishedArticlesInLatestBatch(matchdayId);
  } finally {
    mock.restore();
  }

  const insert = mock.requests.find(r => r.url.endsWith("/matchday_latest_news") && r.method === "POST");
  assert.equal((insert?.body as { sort_order: number }).sort_order, 1002);
  assert.equal(mock.requests.some(r => r.url.includes("/matchday_latest_news?select=")), false);
  assert.equal(
    mock.requests.filter(({ url, method }) => (
      url.includes("/matchday_latest_news") && method === "POST"
    )).length,
    1,
  );
  assert.equal(
    mock.requests.some(({ url }) => (
      url.includes("apply_matchday_live_layout")
      || url.includes("matchday_live_layout_placements")
      || url.includes("matchday_editorials")
    )),
    false,
  );
  assert.equal(
    mock.requests.at(-1)?.url.includes(
      "/rpc/normalize_matchday_latest_news_order",
    ),
    true,
  );
});

test("resume atualiza a mesma row de Ultimas sem duplicar nem colocar", async () => {
  const mock = withSupabaseFetch((url, method) => {
    if (url.includes("editorial_articles?")) {
      return Response.json([article]);
    }
    if (url.includes("rpc/newsroom_latest_positions_v1?") && method === "GET") {
      return Response.json([{ ...position, latest_id: "8a000000-0000-4000-8000-000000000201" }]);
    }
    return new Response(null, { status: 204 });
  });
  try {
    await ensurePublishedArticleInLatest(matchdayId, articleId, {
      deferGlobalSync: true,
    });
  } finally {
    mock.restore();
  }

  assert.equal(
    mock.requests.filter(({ url, method }) => (
      url.includes("/matchday_latest_news") && method === "PATCH"
    )).length,
    1,
  );
  assert.equal(
    mock.requests.some(({ method }) => method === "POST"),
    false,
  );
  assert.equal(
    mock.requests.some(({ url }) => url.includes("apply_matchday_live_layout")),
    false,
  );
});

test("lote lê apenas as posições pedidas uma vez e atribui as duas seguintes", async () => {
  const other = { ...article, id: "8a000000-0000-4000-8000-000000000102", slug: "outra" };
  const mock = withSupabaseFetch((url, method) => {
    if (method === "GET") {
      assert.equal(new URL(url).pathname, "/rest/v1/rpc/newsroom_latest_positions_v1");
      assert.equal(new URL(url).searchParams.get("p_articles"), "{" + article.id + "," + other.id + "}");
      assert.equal(new URL(url).searchParams.get("p_legacy"), "false");
      return Response.json([{ ...position, article: other.id, path: "/noticias/outra" }, position]);
    }
    return new Response(null, { status: 204 });
  });
  try {
    await ensurePublishedArticlesInLatestBatch([article, other]);
    assert.equal(mock.requests.filter(r => r.method === "GET").length, 1);
    assert.deepEqual(mock.requests.filter(r => r.url.endsWith("/matchday_latest_news"))
      .map(r => (r.body as { sort_order: number }).sort_order), [1002,1003]);
  } finally { mock.restore(); }
});

test("lote com uma posição ausente ou deslocada não começa a escrever", async () => {
  for (const response of [[], [{ ...position, path: "/noticias/mudou" }]]) {
    const mock = withSupabaseFetch(() => Response.json(response));
    try {
      await assert.rejects(ensurePublishedArticlesInLatestBatch([article]), /Confere o artigo/);
      assert.deepEqual(mock.requests.map(r => r.method), ["GET"]);
    } finally { mock.restore(); }
  }
});
