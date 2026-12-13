import PublicEditorialImage from "@/components/public/PublicEditorialImage";
import { publicTopNavigationStyles } from "@/components/public/publicEditorialStyles";
import { notFound } from "next/navigation";

import { publicArticleParagraphs } from "@/lib/public-article-paragraphs";
import { selectPublicMoreArticles } from "@/lib/public-article-more";
import { editorialImageFramingProps } from "@/lib/editorial-image-framing";
import PublicMasthead from "@/components/public/PublicMasthead";
import PublicMatchdayHeader from "@/components/public/PublicMatchdayHeader";
import { readMatchSummariesForDays } from "@/lib/public-match-strip-summaries.server";
import { readPublicMatchChronicleLinks } from "@/lib/public-match-chronicles";
import editionStyles from "@/components/public/PublicMatchdayEdition.module.css";
import PublicMatchStrip from "@/components/public/PublicMatchStrip";
import PublicSideAdvertisement from "@/components/public/PublicSideAdvertisement";
import { getPublicCompetitionMenu } from "@/lib/public-competition-menu";
import { seasonLabelToUrlSegment } from "@/lib/public-matchday";
import { readPublicArticleMatchdayContext } from "@/lib/public-article-matchday-context";
import { fetchSupabaseAdminTable } from "@/lib/supabase";

export const dynamic = "force-dynamic";

type EditorialArticle = {
  id: string;
  slug: string;
  title: string;
  subtitle?: string | null;
  body?: string | null;
  image_url?: string | null;
  image_caption?: string | null;
  label?: string | null;
  author?: string | null;
  competition_id?: string | null;
  season_id?: string | null;
  matchday_id?: string | null;
  published_at?: string | null;
  created_at?: string | null;
};

type PageProps = {
  params: Promise<{
    slug: string;
  }>;
};

const articlePageStyles = `
  body {
    margin: 0;
    overflow-x: hidden;
    background: #ffffff;
  }

  .news-article-shell {
    min-height: 100vh;
    color: #111820;
    padding: 0 24px 28px;
    font-family: Arial, Helvetica, sans-serif;
  }

  .news-article-layout {
    display: grid;
    grid-template-columns: minmax(0, 780px) 320px;
    gap: 42px;
    width: min(1180px, calc(100% - 32px));
    margin: 0 auto;
    padding: 24px 0 56px;
  }

  .news-article-main {
    min-width: 0;
  }

  .news-article-kickers {
    display: flex;
    flex-wrap: wrap;
    gap: 7px;
    margin-bottom: 12px;
  }

  .news-article-label {
    display: inline-block;
    padding: 5px 7px 4px;
    border-radius: 2px;
    background: #ffe04f;
    color: #111820;
    font-size: 12px;
    font-weight: 900;
    line-height: 1;
    text-transform: uppercase;
  }

  .news-article-label + .news-article-label {
    background: transparent;
    color: #c40012;
  }

  .news-article-title {
    margin: 0;
    max-width: 100%;
    color: #05080c;
    font-family: Georgia, "Times New Roman", serif;
    font-size: clamp(32px, 3vw, 43px);
    font-weight: 900;
    line-height: 1.09;
    letter-spacing: 0;
  }

  .news-article-subtitle {
    margin: 14px 0 0;
    max-width: 690px;
    color: #293442;
    font-family: Georgia, "Times New Roman", serif;
    font-size: 20px;
    font-weight: 500;
    line-height: 1.45;
  }

  .news-article-meta {
    display: grid;
    gap: 4px;
    margin: 16px 0 22px;
    color: #5e6976;
    font-size: 12.5px;
  }

  .news-article-author {
    color: #4d5967;
    font-size: 13px;
    font-weight: 600;
  }

  .news-article-image {
    margin: 0 0 30px;
    background: #eef2f6;
  }

  .news-article-image img {
    display: block;
    width: 100%;
    max-height: 620px;
    object-fit: cover;
    background: #eef2f6;
  }

  .news-article-image figcaption {
    margin-top: 8px;
    color: #687482;
    font-size: 12px;
  }

  .news-article-body {
    max-width: 880px;
    color: #111820;
    font-size: 20px;
    line-height: 1.62;
  }

  .news-article-body p {
    margin: 0 0 22px;
  }

  .news-article-layout:not(:has(.news-article-sidebar)) {
    grid-template-columns: minmax(0, 1fr);
  }

  .news-article-sidebar {
    display: grid;
    align-content: start;
    gap: 20px;
    position: sticky;
    top: 128px;
  }

  .news-article-ad {
    display: grid;
    min-height: 300px;
    place-items: center;
    border: 1px solid #dfe5eb;
    border-radius: 8px;
    background:
      linear-gradient(180deg, rgba(255, 255, 255, 0.82), rgba(255, 255, 255, 0.66)),
      linear-gradient(135deg, #eef4f6, #e5ecf2 55%, #f5f0e8);
    color: #7a8794;
    font-size: 12px;
    font-weight: 850;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .news-article-ad-link {
    display: block;
    min-height: 0;
    overflow: hidden;
    padding: 0;
    background: #ffffff;
    color: inherit;
    text-decoration: none;
  }

  .news-article-ad-link img {
    display: block;
    width: 100%;
    height: auto;
  }

  .news-article-side-panel {
    background: #ffffff;
  }

  .news-article-side-list {
    display: grid;
    gap: 14px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .news-article-side-item {
    display: grid;
    grid-template-columns: 86px minmax(0, 1fr);
    gap: 10px;
    align-items: start;
  }

  .news-article-side-item img {
    display: block;
    width: 86px;
    aspect-ratio: 4 / 3;
    object-fit: cover;
    background: #eef2f6;
  }

  .news-article-side-thumb-placeholder {
    display: block;
    width: 86px;
    aspect-ratio: 4 / 3;
    background: linear-gradient(135deg, #eef2f6, #dbe3eb);
  }

  .news-article-side-copy {
    display: grid;
    gap: 4px;
    min-width: 0;
  }

  .news-article-side-label {
    color: #c40012;
    font-size: 11px;
    font-weight: 900;
    line-height: 1;
    text-transform: uppercase;
  }

  .news-article-side-item a {
    color: #17202b;
    font-size: 15px;
    font-weight: 900;
    line-height: 1.16;
    text-decoration: none;
  }

  .news-article-side-item a:hover {
    text-decoration: underline;
  }

  .news-article-side-subtitle {
    margin: 0;
    color: #5d6875;
    font-size: 13px;
    font-weight: 500;
    line-height: 1.25;
  }

  .news-article-side-date {
    color: #7b8795;
    font-size: 12px;
    line-height: 1.1;
  }

  @media (max-width: 900px) {
    .news-article-shell {
      padding: 0 14px 26px;
    }

    .news-article-layout {
      grid-template-columns: 1fr;
      padding-top: 18px;
    }

    .news-article-sidebar {
      position: static;
    }

    .news-article-title {
      font-size: 31px;
    }

    .news-article-subtitle {
      font-size: 17px;
    }

    .news-article-body {
      font-size: 18px;
    }
  }
`;

function firstText(...values: Array<string | null | undefined>) {
  return values.find((value) => typeof value === "string" && value.trim().length > 0)?.trim() ?? null;
}

function formatDate(value?: string | null) {
  if (!value) return null;

  return new Intl.DateTimeFormat("pt-PT", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}

function formatShortDate(value?: string | null) {
  if (!value) return null;

  return new Intl.DateTimeFormat("pt-PT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  }).format(new Date(value));
}

function publicArticleHref(article: EditorialArticle) {
  return `/noticias/${encodeURIComponent(article.slug)}`;
}

async function readArticle(slug: string) {
  const rows = await fetchSupabaseAdminTable<EditorialArticle>(
    `editorial_articles?select=id,slug,title,subtitle,body,image_url,image_caption,label,author,competition_id,season_id,matchday_id,published_at,created_at&slug=eq.${encodeURIComponent(slug)}&status=eq.published&limit=1`
  );

  return rows[0] ?? null;
}

async function readMoreArticles(currentArticle: EditorialArticle) {
  try {
    return await selectPublicMoreArticles<EditorialArticle>(currentArticle, (scope, limit) =>
      fetchSupabaseAdminTable<EditorialArticle>(
        `editorial_articles?select=id,slug,title,subtitle,image_url,label,competition_id,season_id,matchday_id,published_at&status=eq.published&id=neq.${encodeURIComponent(
          currentArticle.id
        )}&${scope.filter}&order=published_at.desc.nullslast&limit=${limit}`
      )
    );
  } catch {
    return [];
  }
}

export default async function NewsArticlePage({ params }: PageProps) {
  const { slug } = await params;
  const article = await readArticle(slug);

  if (!article) {
    notFound();
  }

  const [moreArticles, articleContext, publicCompetitionMenuBase] = await Promise.all([
    readMoreArticles(article),
    readPublicArticleMatchdayContext(article),
    getPublicCompetitionMenu().catch(() => [])
  ]);
  const label = firstText(article.label);
  const subtitle = firstText(article.subtitle);
  const author = firstText(article.author);
  const publishedAt = formatDate(article.published_at ?? article.created_at);
  const paragraphs = publicArticleParagraphs(article.body);
  const articleMatches = articleContext?.matchesForMatchday ?? [];
  const classificationHref = articleContext
    ? `/competicoes/${articleContext.competition.slug}/${seasonLabelToUrlSegment(articleContext.season.label)}/jornadas/${articleContext.matchday.number}#classificacao`
    : undefined;

  const [sideAdvertisement, chronicleLinks, matchSummaries] = await Promise.all([
    PublicSideAdvertisement({ className: "news-article-ad news-article-ad-link" }),
    readPublicMatchChronicleLinks(articleMatches, article.id),
    readMatchSummariesForDays(articleMatches.length && articleContext ? [articleContext.matchday.id] : []),
  ]);

  return (
    <div className="news-article-shell">
      <style>{articlePageStyles}</style>
      {articleContext ? (
        <PublicMatchdayHeader
          context={articleContext}
          competitions={publicCompetitionMenuBase}
          classificationHref={classificationHref}
        />
      ) : (
        <>
          <style>{publicTopNavigationStyles}</style>
          <PublicMasthead competitions={publicCompetitionMenuBase} />
        </>
      )}
      {articleMatches.length > 0 ? (
        <section
          className={`public-league-match-strip-scroll ${editionStyles.articleStrip}`}
          aria-label="Jogos da jornada associados a esta notícia"
        >
          <PublicMatchStrip
            carouselLayout="fluid-peek"
            chronicleLinks={chronicleLinks}
            matches={articleMatches.map((match) => ({
              ...match,
              matchdayNumber: match.matchday?.number ?? null,
              summary: matchSummaries.get(match.id) ?? null,
            }))}
            variant="clean"
          />
        </section>
      ) : null}
      <main className="news-article-layout">
        <article className="news-article-main">
          {label ? (
            <div className="news-article-kickers">
              <span className="news-article-label">{label}</span>
            </div>
          ) : null}

          <h1 className="news-article-title">{article.title}</h1>
          {subtitle ? <p className="news-article-subtitle">{subtitle}</p> : null}

          <div className="news-article-meta">
            {author ? <span className="news-article-author">{author}</span> : null}
            {publishedAt ? <time dateTime={article.published_at ?? article.created_at ?? undefined}>{publishedAt}</time> : null}
          </div>

          {article.image_url ? (
            <figure className="news-article-image">
              <PublicEditorialImage imageSize="article"
                {...editorialImageFramingProps("standard")}
                alt=""
                src={article.image_url}
              />
              {article.image_caption ? <figcaption>{article.image_caption}</figcaption> : null}
            </figure>
          ) : null}

          <div className="news-article-body">
            {paragraphs.length > 0 ? paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>) : null}
          </div>
        </article>

        {sideAdvertisement || moreArticles.length > 0 ? (
          <aside className="news-article-sidebar">
            {sideAdvertisement}
            {moreArticles.length > 0 ? (
              <section className="news-article-side-panel" aria-label="Artigos relacionados">
                <ul className="news-article-side-list">
                  {moreArticles.map((item) => {
                    const itemLabel = firstText(item.label);
                    const itemSubtitle = firstText(item.subtitle);
                    const itemDate = formatShortDate(item.published_at);

                    return (
                      <li className="news-article-side-item" key={item.id}>
                        {item.image_url ? (
                          <PublicEditorialImage imageSize="thumbnail"
                            {...editorialImageFramingProps("standard")}
                            alt=""
                            src={item.image_url}
                          />
                        ) : (
                          <span className="news-article-side-thumb-placeholder" aria-hidden="true" />
                        )}
                        <div className="news-article-side-copy">
                          {itemLabel ? <span className="news-article-side-label">{itemLabel}</span> : null}
                          <a href={publicArticleHref(item)}>{item.title}</a>
                          {itemSubtitle ? <p className="news-article-side-subtitle">{itemSubtitle}</p> : null}
                          {itemDate ? <time className="news-article-side-date" dateTime={item.published_at ?? undefined}>{itemDate}</time> : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ) : null}
          </aside>
        ) : null}
      </main>
    </div>
  );
}
