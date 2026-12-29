import { chronicleBlocks, chronicleVideo } from "@/lib/chronicle-content";
import PublicChronicleVideo from "@/components/public/PublicChronicleVideo";
import PublicEditorialImage from "@/components/public/PublicEditorialImage";
import { publicTopNavigationStyles } from "@/components/public/publicEditorialStyles";
import { withPublicContinuity, publicMissing } from "@/components/public/PublicContinuity";
import { makeEdition, saveEdition } from "@/lib/public-edition.server";

import { publicArticleParagraphs } from "@/lib/public-article-paragraphs";
import { editorialImageFramingProps } from "@/lib/editorial-image-framing";
import PublicMasthead from "@/components/public/PublicMasthead";
import PublicMatchdayHeader from "@/components/public/PublicMatchdayHeader";
import { readMatchSummariesForDays } from "@/lib/public-match-strip-summaries.server";
import { readPublicMatchChronicleLinks } from "@/lib/public-match-chronicles";
import editionStyles from "@/components/public/PublicMatchdayEdition.module.css";
import PublicMatchStrip from "@/components/public/PublicMatchStrip";
import PublicMatchStripProvider from "@/components/public/PublicMatchStripProvider";
import PublicLiveCopy from "@/components/public/PublicLiveCopy";
import PublicOpeningScore from "@/components/public/PublicOpeningScore";
import { openingMatchForLabel } from "@/lib/public-opening-score";
import PublicSideAdvertisement from "@/components/public/PublicSideAdvertisement";
import { getPublicCompetitionMenu } from "@/lib/public-competition-menu";
import { seasonLabelToUrlSegment } from "@/lib/public-matchday";
import { readPublicArticleMatchdayContext } from "@/lib/public-article-matchday-context";
import { createPublicMatchdayStructuralReaders } from "@/lib/public-matchday-structural-context";
import { fetchSupabaseAdminTable } from "@/lib/supabase";

export const dynamic = "force-dynamic";
export const preferredRegion = "dub1";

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

  /* Keep the strip background and rules inside the same margins as the article. */
  .news-article-shell > .public-league-match-strip-scroll {
    --edition-bleed: 0px;
  }

  .news-article-layout {
    display: grid;
    grid-template-columns: minmax(0, 780px) 320px;
    gap: 42px;
    --article-top-gap: 24px;
    padding: var(--article-top-gap) 0 56px;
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
    padding: 5px 0 4px;
    line-height: 1;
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

  .news-article-body h2 {
    margin: 32px 0 14px;
    color: #0b2a46;
    font: bold clamp(23px, 3vw, 29px)/1.18 Georgia, serif;
    text-wrap: balance;
    overflow-wrap: anywhere;
  }
  .news-article-body figure { margin: 0 0 24px; }
  .news-article-body figure img { display: block; max-width: 100%; height: auto; margin: auto; }
  .news-article-body figcaption { margin-top: 8px; color: #516171; font-size: 14px; line-height: 1.4; }
  .chronicle-video {
    display:flex; gap:12px; align-items:center; flex-wrap:wrap; width:100%; margin:0 0 26px;
    padding:16px 18px; border:0; border-radius:5px; background:#0b2a46; color:white;
    cursor:pointer; font:700 17px/1.3 Arial, sans-serif;
  }
  .chronicle-video small { margin-left:auto; font-size:12px; letter-spacing:1px; }
  .chronicle-video:hover { background:#134775; }
  .news-article-layout:not(:has(.news-article-sidebar)) {
    grid-template-columns: minmax(0, 780px);
  }

  .news-article-sidebar {
    display: grid;
    align-content: start;
    position: sticky;
    top: 128px;
  }

  .news-article-ad-link {
    display: block;
    min-height: 0;
    overflow: hidden;
    padding: 1px;
    background: transparent;
    color: inherit;
    text-decoration: none;
  }

  .news-article-ad-link img {
    display: block;
    width: 100%;
    height: auto;
  }

  @media (max-width: 900px) {
    .news-article-shell {
      padding: 0 14px 26px;
    }

    .news-article-layout {
      grid-template-columns: minmax(0, 780px);
      --article-top-gap: 18px;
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

async function readArticle(slug: string) {
  const rows = await fetchSupabaseAdminTable<EditorialArticle>(
    `editorial_articles?select=id,slug,title,subtitle,body,image_url,image_caption,label,author,competition_id,season_id,matchday_id,published_at,created_at&slug=eq.${encodeURIComponent(slug)}&status=eq.published&limit=1`
  );

  return rows[0] ?? null;
}

export default async function NewsArticlePage({ params }: PageProps) {
  const initialNowMs = Date.now();
  const { slug } = await params;
  const path = "/noticias/" + slug;
  return withPublicContinuity(path, () => renderArticle(slug, path, initialNowMs));
}

async function renderArticle(slug: string, path: string, initialNowMs: number) {
  const article = await readArticle(slug);
  if (!article) return publicMissing(path);

  const structure = createPublicMatchdayStructuralReaders();
  const [articleContext, publicCompetitionMenuBase] = await Promise.all([
    readPublicArticleMatchdayContext(article, structure.article),
    getPublicCompetitionMenu(structure.menu).catch(() => [])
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

  const blocks = chronicleBlocks(paragraphs, article.image_url);
  const video = blocks.some(block => block.kind === "summary")
    ? chronicleVideo(article.slug, chronicleLinks, articleMatches, matchSummaries, articleContext?.competition.slug)
    : null;
  const fixture = openingMatchForLabel(label, articleMatches);
  const liveText = (field: "label" | "title" | "subtitle", fallback: string | null) =>
    fixture && label ? <PublicLiveCopy label={label} field={field} fallback={fallback} /> : fallback;
  await saveEdition(makeEdition(path, initialNowMs, [label, author, publishedAt].filter(Boolean).join(" · "),
    [{ title: article.title, subtitle }], [], blocks.filter(b => b.kind === "text" || b.kind === "heading").map(b => b.text)));
  const page = (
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
            variant="clean"
          />
        </section>
      ) : null}
      <main className={`news-article-layout ${editionStyles.articleFrame}`}>
        <article className="news-article-main">
          <header className={editionStyles.articleHeading}>
            {label ? (
              <div className="news-article-kickers">
                <span className={`news-article-label ${editionStyles.articleKicker}`}>{liveText("label", label)}</span>
              </div>
            ) : null}

            <h1 className="news-article-title">{liveText("title", article.title)}</h1>
            {subtitle || fixture ? <p className="news-article-subtitle">{liveText("subtitle", subtitle)}</p> : null}

            <div className="news-article-meta">
              {author ? <span className="news-article-author">{author}</span> : null}
              {publishedAt ? <time dateTime={article.published_at ?? article.created_at ?? undefined}>{publishedAt}</time> : null}
            </div>
          </header>

          {article.image_url ? (
            <figure className="news-article-image">
              <div>
                <PublicEditorialImage imageSize="article"
                  {...editorialImageFramingProps("standard")}
                  alt=""
                  src={article.image_url}
                />
                {fixture ? <PublicOpeningScore fixture={fixture} /> : null}
              </div>
              {article.image_caption ? <figcaption>{article.image_caption}</figcaption> : null}
            </figure>
          ) : null}

          <div className="news-article-body">
            {blocks.map((block, index) => {
              if (block.kind === "heading") return <h2 key={index}>{block.text}</h2>;
              if (block.kind === "summary") return video ? <PublicChronicleVideo key={index} summary={video} /> : null;
              if (block.kind === "photo") return (
                <figure key={index}>
                  <PublicEditorialImage imageSize="article" loading="lazy" src={block.src} alt="" />
                  <figcaption>{block.text}</figcaption>
                </figure>
              );
              return <p key={index}>{block.text}</p>;
            })}
          </div>
        </article>

        {sideAdvertisement ? (
          <aside className="news-article-sidebar">{sideAdvertisement}</aside>
        ) : null}
      </main>
    </div>
  );
  return (
    <PublicMatchStripProvider initialNowMs={initialNowMs} bodyMatchId={fixture?.id}
      followReports={article.body?.includes("Crónica provisória em atualização.") ? Object.keys(chronicleLinks)
        .filter(id => chronicleLinks[id] === "/noticias/" + encodeURIComponent(article.slug)) : undefined}
      matches={articleMatches.map((match) => ({
        ...match,
        matchdayNumber: match.matchday?.number ?? null,
        summary: matchSummaries.get(match.id) ?? null,
      }))}>
      {page}
    </PublicMatchStripProvider>
  );
}
