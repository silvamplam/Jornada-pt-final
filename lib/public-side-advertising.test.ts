import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";

function source(path: string) {
  return readFileSync(
    fileURLToPath(new URL(`../${path}`, import.meta.url)),
    "utf8",
  );
}

const model = source("lib/site-advertising.ts");
const ad = source("components/public/PublicSideAdvertisement.tsx");
const layout = source("components/public/PublicFourNewsLatestLayout.tsx");
const thematicLatestOnlyLayout = source(
  "components/public/PublicThematicLatestOnlyLayout.tsx",
);
const article = source("app/noticias/[slug]/page.tsx");
const admin = source("app/admin/publicidade/page.tsx");
const api = source("app/api/admin/publicidade/route.ts");
const root = source("app/admin/page.tsx");
const migration = source(
  "supabase/steps/120-publicidade-lateral-unificada-apply.sql",
);

test("a publicidade lateral mantém a sua configuração sem fallback", () => {
  assert.match(model, /lateral_primary/);
  assert.doesNotMatch(model, /DEFAULT_PUBLIC_SIDE_ADVERTISEMENT|Startup Madeira NOW/);
  assert.match(model, /readPrimarySideAdvertisement/);

  assert.match(ad, /readPrimarySideAdvertisement/);
  assert.match(ad, /isDisplayableSideAdvertisement/);

  assert.match(
    layout,
    /await PublicSideAdvertisement\(\{\s*className: "public-four-news-ad-slot",?\s*\}\)/,
  );

  assert.match(
    thematicLatestOnlyLayout,
    /await PublicSideAdvertisement\(\{\s*className: "public-thematic-latest-only-ad-slot",?\s*\}\)/,
  );

  assert.match(
    article,
    /PublicSideAdvertisement\(\{ className: "news-article-ad news-article-ad-link" \}\)/,
  );

  assert.doesNotMatch(
    article,
    /href="https:\/\/now\.startupmadeira\.eu\/"/,
  );
});

test("a publicidade lateral deixa ver o fundo das notícias e dos editoriais", () => {
  const editorial = source(
    "app/competicoes/[competitionSlug]/[seasonLabel]/jornadas/[matchdayNumber]/editorial/page.tsx",
  );
  const composition = source("components/public/PublicHierarchicalComposition.tsx");

  for (const page of [article, editorial, composition]) {
    const rules = page.match(
      /\.(?:news-article-ad(?:-link)?|composition-interpretive-editorial-ad-slot > a)\s*\{[^}]*\}/g,
    );
    assert.ok(rules);
    for (const rule of rules) {
      assert.doesNotMatch(rule, /background(?:-color|-image)?:(?!\s*(?:transparent|none);)/);
      assert.doesNotMatch(rule, /border:(?!\s*(?:0|none);)/);
    }
  }
});

test("a publicidade inativa não deixa a coluna publicitária vazia", () => {
  assert.match(
    layout,
    /\.public-four-news-ad-column:empty/,
  );

  assert.match(
    layout,
    /:not\(:has\(\.public-four-news-ad-slot\)\)/,
  );

  assert.match(
    thematicLatestOnlyLayout,
    /\.public-thematic-latest-only-ad-column:empty/,
  );
});

test("o gestor de publicidade é integralmente server-side", () => {
  assert.doesNotMatch(admin, /AdvertisingImageUpload/);
  assert.doesNotMatch(admin, /"use client"/);
  assert.match(admin, /encType="multipart\/form-data"/);
  assert.match(admin, /name="image_file"/);
  assert.match(admin, /name="image_url"/);
  assert.match(admin, /name="target_url"/);
  assert.match(admin, /name="alt_text"/);
  assert.match(admin, /name="is_active"/);

  assert.equal(
    existsSync(
      fileURLToPath(
        new URL(
          "../app/admin/publicidade/AdvertisingImageUpload.tsx",
          import.meta.url,
        ),
      ),
    ),
    false,
  );
});

test("o upload da campanha é processado no servidor", () => {
  assert.match(api, /uploadAdvertisingImage/);
  assert.match(api, /form\.get\("image_file"\)/);
  assert.match(api, /storage\/v1\/object/);
  assert.match(api, /editorial-images/);
  assert.match(
    api,
    /site_advertising_slots\?on_conflict=slot_key/,
  );

  assert.match(
    root,
    /href="\/admin\/publicidade">PUBLICIDADE/,
  );
});

test("a migração é idempotente e preserva a campanha inicial", () => {
  assert.match(
    migration,
    /create table if not exists public\.site_advertising_slots/,
  );
  assert.match(migration, /slot_key text primary key/);
  assert.match(migration, /'lateral_primary'/);
  assert.match(migration, /'Startup Madeira NOW'/);
  assert.match(
    migration,
    /on conflict \(slot_key\) do nothing/,
  );
});
test("o gestor não usa classes começadas por ad ou advertising", () => {
  const loading = source("app/admin/publicidade/loading.tsx");

  assert.doesNotMatch(
    admin,
    /className="(?:ad-|advertising-)/,
  );

  assert.doesNotMatch(
    admin,
    /\.(?:ad-|advertising-)[a-zA-Z0-9_-]*/,
  );

  assert.doesNotMatch(
    loading,
    /className="(?:ad-|advertising-)/,
  );

  assert.doesNotMatch(
    loading,
    /\.(?:ad-|advertising-)[a-zA-Z0-9_-]*/,
  );
});
