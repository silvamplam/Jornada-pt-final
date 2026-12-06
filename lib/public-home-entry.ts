import { preferredSeasonForCompetition } from "@/lib/public-competition-menu";
import { seasonLabelToUrlSegment } from "@/lib/public-matchday";
import { fetchSupabaseAdminTable, type SupabaseSeason } from "@/lib/supabase";

type EntrySeason = Pick<SupabaseSeason, "label" | "starts_on" | "ends_on" | "is_current"> & {
  managed: { number: number }[];
};

export async function readPublicHomeEntry(readSeasons = fetchSupabaseAdminTable<EntrySeason>) {
  // Left-embed managed rounds so a season with no editorial desk remains eligible.
  // Returning one number per season bounds the response as past rounds accumulate.
  const seasons = await readSeasons(
    "seasons?select=label,starts_on,ends_on,is_current,competitions!inner(),managed:matchdays(number,desk:matchday_editorial_desk_control!matchday_editorial_desk_control_matchday_id_fkey!inner())" +
    "&competitions.slug=eq.liga-portugal&competitions.is_active=is.true&managed.desk.is_managed=is.true" +
    "&managed.order=number.desc.nullslast&managed.limit=1&order=label.desc&limit=500"
  );
  const season = preferredSeasonForCompetition(seasons);
  if (!season) return null;

  const seasonHref = `/competicoes/liga-portugal/${seasonLabelToUrlSegment(season.label)}`;
  const number = season.managed[0]?.number;
  return number && Number.isInteger(number) ? `${seasonHref}/jornadas/${number}` : seasonHref;
}
