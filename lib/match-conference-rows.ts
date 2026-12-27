import { conferencePhase, type PressLink } from "./match-press-links";
import { fetchSupabaseAdminTable } from "./supabase";

// A barra usa as associações publicadas mesmo em instalações nas quais o
// campo calculado deixa de as devolver à saída dos onzes. Um só pedido para
// todos os cartões. Não enviar a ficha do artigo nem as chaves ao cliente.
const fields = "ci:match_press_conferences(home_id,away_id,home_coach,away_coach,"
  + "article:editorial_articles(slug,competition_id,season_id,matchday_id,report:match_chronicles(match_id)))";
const filters = "&ci.article.status=eq.published&ci.article.image_url=match.%5CS";
type Scope = { competition_id: string; season_id: string; matchday_id: string | null };
type Row = Scope & {
  home_team_id: string;
  away_team_id: string;
  status: string | null;
  ci?: {
    home_id: string;
    away_id: string;
    home_coach: string | null;
    away_coach: string | null;
    article: (Scope & { slug: string | null; report: {match_id:string} | {match_id:string}[] | null }) | null;
  }[];
};

export function linkedPreviews(m: Row): PressLink[] | null {
  if (!m.matchday_id || !conferencePhase(m.status)) return null;
  const links: PressLink[] = [];
  for (const p of m.ci ?? []) {
    const a = p.article;
    if (p.home_id !== m.home_team_id || p.away_id !== m.away_team_id ||
        !a?.slug?.trim() || (Array.isArray(a.report) ? a.report.length : a.report) || a.matchday_id !== m.matchday_id ||
        a.season_id !== m.season_id || a.competition_id !== m.competition_id) continue;
    const home = p.home_coach?.trim(), away = p.away_coach?.trim();
    if (home) links.unshift({ slug:a.slug, home, ...(away ? {away} : {}) });
    else if (away) links.push({ slug:a.slug, away });
  }
  return links.length ? links : null;
}

export async function fetchStripRows<T>(path: string): Promise<T[]> {
  const request = path.replace(",match_press_links&", "," + fields + "&") + filters;
  try {
    const rows = await fetchSupabaseAdminTable<T & Row>(request);
    return rows.map(row => {
      const match_press_links = linkedPreviews(row);
      const { ci: _private, ...publicRow } = row;
      return { ...publicRow, match_press_links } as T;
    });
  } catch (error) {
    // Uma versão antiga do catálogo de relações não deve impedir a leitura dos jogos.
    if (error instanceof Error && /PGRST(?:100|108|200|201)/.test(error.message))
      return fetchSupabaseAdminTable<T>(path);
    throw error;
  }
}
