import { currentClubSeason } from "./public-club-scope";
import { readPublicHomeSeason } from "./public-home-entry";
import {
  readPublicMatchdayPhysicalSnapshot,
  type PublicMatchdayPhysicalSnapshot,
} from "./public-matchday-physical";
import { fetchSupabaseAdminTable } from "./supabase";

// Suplemento opcional. A jornada de destino conserva a sua própria edição e barra.
export async function readLeagueSource(
  read = fetchSupabaseAdminTable,
  snapshot = readPublicMatchdayPhysicalSnapshot,
  signal = AbortSignal.timeout(1500),
): Promise<PublicMatchdayPhysicalSnapshot | null> {
  if (signal.aborted) return null;
  const load = async () => {
    const season = await readPublicHomeSeason(path => read(path, signal), true);
    if (signal.aborted || !season) return null;
    // O menu usa a janela de calendário quando nenhuma época está marcada como atual.
    if (!currentClubSeason(season)) return null;
    const round = season.managed[0];
    if (!round?.id ||
        !Number.isInteger(round.number) || round.number <= 0) return null;

    const layout = await snapshot(round.id, {
      fetchTable: <T>(path: string) => {
        // Sem a projeção pública, não recorrer ao banco de trabalho da redação.
        if (signal.aborted || !path.startsWith("rpc/read_public_layout_v1?")) return Promise.resolve<T[]>([]);
        return read<T>(path, signal);
      },
    });
    return !signal.aborted && layout.kind === "physical" ? layout : null;
  };

  const deadline = new Promise<null>(resolve => signal.addEventListener("abort", () => resolve(null), { once: true }));
  try {
    return await Promise.race([load(), deadline]);
  } catch {
    return null;
  }
}
