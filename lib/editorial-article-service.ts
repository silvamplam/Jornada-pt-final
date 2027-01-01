import "server-only";
import { articleResponsibilityHeaders } from "@/lib/editorial-responsibility.server";

import { randomUUID } from "node:crypto";
import { requirePublishableEditorialImage } from "./editorial-image-publication.server";

import { placePublishedArticleInitially } from "@/lib/editorial-matchday-news-flow";
import { syncEditorialArticleLiveSnapshots } from "@/lib/editorial-article-live-snapshot-sync";
import {
  createEditorialArticleService,
  EditorialArticleServiceError,
  type EditorialChronicleChange,
  type EditorialArticleContextInput,
  type EditorialArticleInput,
  type EditorialArticleInsertPayload,
  type EditorialArticleUpdatePayload,
  type EditorialArticleWriteOptions,
} from "@/lib/editorial-article-service-internal";
import {
  fetchSupabaseAdminTable,
  writeSupabaseAdmin,
  writeSupabaseAdminReturning,
} from "@/lib/supabase";

export {
  EditorialArticleServiceError,
  type CanonicalEditorialArticleContext,
  type EditorialArticleAction,
  type EditorialArticleContextInput,
  type EditorialArticleInput,
  type EditorialArticlePlacementFailure,
  type EditorialArticleScope,
  type EditorialArticleStatus,
  type EditorialArticleWriteOptions,
  type EditorialArticleWriteResult,
  type EditorialChronicleChange,
  normalizeEditorialArticleSlug,
} from "@/lib/editorial-article-service-internal";

type ArticleIdRow = {
  id: string;
};

type ArticleStatusRow = {
  id: string;
  status: string | null;
  matchday_id: string | null;
  slug: string | null;
  image_url: string | null;
};

type CreatedArticleRow = {
  id: string;
  slug: string | null;
};

type CompetitionContextRow = {
  id: string;
};

type SeasonContextRow = {
  id: string;
  competition_id: string | null;
};

type MatchdayContextRow = {
  id: string;
  season_id: string | null;
};

function writeHeaders(previousClubs?: string[] | null) {
  const headers = articleResponsibilityHeaders();
  if (previousClubs !== undefined) headers["x-jornada-previous-clubs"] = JSON.stringify(previousClubs);
  return headers;
}

async function writeChronicle(
  article: EditorialArticleInsertPayload | (EditorialArticleUpdatePayload & { id: string }),
  selection: EditorialChronicleChange,
  previousClubs?: string[] | null,
) {
  const rows = await writeSupabaseAdminReturning<CreatedArticleRow>(
    "rpc/save_editorial_match_chronicle",
    {
      method: "POST",
      headers: writeHeaders(previousClubs),
      body: JSON.stringify({
        p_article: article,
        p_create: "created_at" in article,
        p_match_id: selection.matchId,
        p_game_day_id: selection.gameDayId,
        p_expected_match_id: selection.expectedMatchId,
        p_replace_article_id: selection.replaceArticleId,
      }),
    },
  );
  if (rows.length !== 1 || rows[0].id !== article.id) {
    throw new EditorialArticleServiceError("save-failed");
  }
  return rows;
}

const service = createEditorialArticleService({
  requireImage: requirePublishableEditorialImage,
  findArticlesBySlug(slug: string) {
    return fetchSupabaseAdminTable<ArticleIdRow>(
      `editorial_articles?select=id&slug=eq.${encodeURIComponent(slug)}&limit=2`,
    );
  },

  async readArticleStatus(articleId: string) {
    const rows = await fetchSupabaseAdminTable<ArticleStatusRow>(
      `editorial_articles?select=id,status,matchday_id,slug,image_url&id=eq.${encodeURIComponent(articleId)}&limit=1`,
    );
    return rows[0] ?? null;
  },

  async readCompetition(competitionId: string) {
    const rows = await fetchSupabaseAdminTable<CompetitionContextRow>(
      `competitions?select=id&id=eq.${encodeURIComponent(competitionId)}&limit=1`,
    );
    return rows[0] ?? null;
  },

  async readSeason(seasonId: string) {
    const rows = await fetchSupabaseAdminTable<SeasonContextRow>(
      `seasons?select=id,competition_id&id=eq.${encodeURIComponent(seasonId)}&limit=1`,
    );
    return rows[0] ?? null;
  },

  async readMatchday(matchdayId: string) {
    const rows = await fetchSupabaseAdminTable<MatchdayContextRow>(
      `matchdays?select=id,season_id&id=eq.${encodeURIComponent(matchdayId)}&limit=1`,
    );
    return rows[0] ?? null;
  },

  insertArticle(payload, chronicle) {
    if (chronicle) return writeChronicle(payload, chronicle);
    return writeSupabaseAdminReturning<CreatedArticleRow>(
      "editorial_articles?select=id,slug",
      {
        method: "POST",
        headers: articleResponsibilityHeaders(),
        body: JSON.stringify(payload),
      },
    );
  },

  async updateArticle(articleId, payload, chronicle, previousClubs) {
    if (chronicle) {
      await writeChronicle({ ...payload, id: articleId }, chronicle, previousClubs);
      return;
    }
    await writeSupabaseAdmin(
      `editorial_articles?id=eq.${encodeURIComponent(articleId)}`,
      {
        method: "PATCH",
        headers: writeHeaders(previousClubs),
        body: JSON.stringify(payload),
      },
    );
  },

  async syncPublishedArticleLiveSnapshots({ articleId, previousSlug, article }) {
    await syncEditorialArticleLiveSnapshots({
      previousSlug,
      article: {
        id: articleId,
        slug: article.slug,
        label: article.label,
        title: article.title,
        subtitle: article.subtitle,
        image_url: article.image_url,
        author: article.author,
        published_at: article.published_at,
      },
    });
  },

  placePublishedArticleInitially,

  randomUuid() {
    return randomUUID();
  },

  now() {
    return new Date().toISOString();
  },
});

export function resolveCanonicalArticleContext(input: EditorialArticleContextInput) {
  return service.resolveCanonicalContext(input);
}

export function createEditorialArticle(
  input: EditorialArticleInput,
  options: EditorialArticleWriteOptions,
) {
  return service.createArticle(input, options);
}

export function updateEditorialArticle(
  articleId: string,
  input: EditorialArticleInput,
  options: EditorialArticleWriteOptions,
) {
  return service.updateArticle(articleId, input, options);
}
