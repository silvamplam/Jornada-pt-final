import { currentClubSeason } from "./public-club-scope";
import { readPublicHomeSeason } from "./public-home-entry";
import {
  readPublicMatchdayPhysicalSnapshot,
  type PublicMatchdayPhysicalSnapshot,
} from "./public-matchday-physical";
import { fetchSupabaseAdminTable } from "./supabase";
import type { LeagueArchiveRow } from "./public-liga-edition";
import { readVersionedRpc } from "./supabase-versioned-read";

export async function readLeagueArchive(
  roundId: string, read = fetchSupabaseAdminTable, signal = AbortSignal.timeout(1500),
): Promise<readonly LeagueArchiveRow[]> {
  if (signal.aborted) return [];
  try {
    const result = await readVersionedRpc<LeagueArchiveRow[]>(
      "rpc/read_public_league_archive_v1?p_matchday_id=" + encodeURIComponent(roundId),
      <T>(path: string) => read<T>(path, signal),
    );
    return result?.payload ?? [];
  } catch {
    // An unavailable archive must not hide a valid edition or revive stale data.
    return [];
  }
}

// Suplemento opcional. A jornada de destino conserva a sua própria edição e barra.
export async function readLeagueSource(
  read = fetchSupabaseAdminTable,
  snapshot = readPublicMatchdayPhysicalSnapshot,
  signal = AbortSignal.timeout(1500),
  readArchive = readLeagueArchive,
): Promise<(PublicMatchdayPhysicalSnapshot & { archive?: readonly LeagueArchiveRow[] }) | null> {
  if (signal.aborted) return null;
  const load = async () => {
    const season = await readPublicHomeSeason(path => read(path, signal), true);
    if (signal.aborted || !season) return null;
    // O menu usa a janela de calendário quando nenhuma época está marcada como atual.
    if (!currentClubSeason(season)) return null;
    const round = season.managed[0];
    if (!round?.id ||
        !Number.isInteger(round.number) || round.number <= 0) return null;

    // Both projections use this exact source round, even during a change of edition.
    const archive = readArchive(round.id, read, AbortSignal.any([signal, AbortSignal.timeout(1200)]));
    const layout = await snapshot(round.id, {
      fetchTable: <T>(path: string) => {
        // Sem a projeção pública, não recorrer ao banco de trabalho da redação.
        if (signal.aborted || !path.startsWith("rpc/read_public_layout_v1?")) return Promise.resolve<T[]>([]);
        return read<T>(path, signal);
      },
    });
    if (signal.aborted || layout.kind !== "physical") return null;
    const rows = await archive;
    return rows.length ? { ...layout, archive: rows } : layout;
  };

  const deadline = new Promise<null>(resolve => signal.addEventListener("abort", () => resolve(null), { once: true }));
  try {
    return await Promise.race([load(), deadline]);
  } catch {
    return null;
  }
}
