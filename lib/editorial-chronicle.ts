type Team = { public_name: string | null; short_name: string; name: string };
type Assignment = { article_id: string; article: { title: string; status: string } };
type One<T> = T | T[] | null;

export type ArticleChronicle = { match_id: string; game: { matchday_id: string } };
export type ChronicleFixture = {
  id: string;
  home: Team;
  away: Team;
  home_score: number | null;
  away_score: number | null;
  status: string;
  link: One<Assignment>;
};

export type ChronicleOption = {
  id: string;
  label: string;
  articleId: string | null;
  title: string | null;
  draft: boolean;
};

// Depending on the PostgREST version a unique reverse FK can be a row or a list.
export function singleLink<T>(link: One<T>) {
  return Array.isArray(link) ? link[0] ?? null : link;
}

export function chronicleOption(game: ChronicleFixture): ChronicleOption {
  const name = (team: Team) => team.public_name?.trim() || team.short_name?.trim() || team.name;
  const score = game.home_score != null && game.away_score != null
    ? `${game.home_score}-${game.away_score}`
    : 'x';
  const phase: Record<string, string> = {
    scheduled: "agendado", postponed: "adiado", live: "em direto", halftime: "intervalo",
    interrupted: "interrompido", cancelled: "cancelado",
  };
  const suffix = phase[game.status] ? ` · ${phase[game.status]}` : "";
  const link = singleLink(game.link);
  return {
    id: game.id,
    label: `${name(game.home)} ${score} ${name(game.away)}${suffix}`,
    articleId: link?.article_id ?? null,
    title: link?.article.title ?? null,
    draft: link?.article.status === "draft",
  };
}
