import { coverageSelected, fixedCoverage } from "@/lib/match-coverage";
import { coverLeagues } from "@/lib/public-cover";
import { fetchSupabaseAdminTable, writeSupabaseAdminReturning } from "@/lib/supabase";

const timeZone = "Europe/Lisbon";
const civil = new Intl.DateTimeFormat("sv-SE", { timeZone, year:"numeric", month:"2-digit", day:"2-digit" });
const hour = new Intl.DateTimeFormat("pt-PT", { timeZone, hour:"2-digit", minute:"2-digit", hourCycle:"h23" });

export function deskDate(date:unknown, now=Date.now()) {
  const today = civil.format(now);
  const day = typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)
    && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10) === date ? date : today;
  return { day, today, tomorrow: new Date(Date.parse(today) + 86400000).toISOString().slice(0,10) };
}

type Team = { id:string; name:string; public_name:string|null; slug:string };
type Row = {
  id:string; scheduled_date:string; kickoff_at:string|null; status:string;
  coverage_override:boolean|null; coverage_auto?:boolean|null; competition:{id:string;slug:string}; round:{id:string;number:number};
  home: Team; away: Team;
};

export type Pick = boolean|null;
export type Game = {
  id:string; league:string; round:number; home:string; away:string; time:string;
  auto:boolean; rule:string; choice:Pick; locked:string;
};
export type SaveResult = { saved: Pick } | { error:string };

const team = "(id,name,public_name,slug)";
const select = "id,scheduled_date,kickoff_at,status,coverage_override,coverage_auto," +
  "competition:competitions!competition_id!inner(id,slug),round:matchdays!matchday_id!inner(id,number)," +
  "home:teams!home_team_id" + team + ",away:teams!away_team_id" + team;

export async function dayMatches(day:string) {
  const leagues = Array.from(coverLeagues.keys()).join(",");
  const rows = await fetchSupabaseAdminTable<Row>("matches?select="+select+
    "&competition.slug=in.("+leagues+")&competition.is_active=eq.true&scheduled_date=eq."+encodeURIComponent(day)+
    "&order=kickoff_at.asc.nullslast,id.asc&limit=100");
  return rows.filter(row => row.scheduled_date === day && row.round && row.home && row.away &&
    coverLeagues.has(row.competition?.slug));
}

function lock(row: Row, now:number) {
  if (row.status === "live" || row.status === "halftime") return "Em direto";
  if (row.status === "finished") return "Terminado";
  if (row.status === "postponed") return "Adiado";
  if (row.status !== "scheduled") return "Indisponível";
  if (row.scheduled_date < civil.format(now) || (row.kickoff_at && Date.parse(row.kickoff_at) <= now)) {
    return "Hora de início ultrapassada";
  }
  return "";
}

export function gameCard(row:Row, now:number):Game {
  const { competition, home, away } = row;
  const auto = coverageSelected(competition.slug, home.slug, away.slug, null, row.coverage_auto);
  const rule = competition.slug === "liga-portugal" ? "Toda a liga"
    : fixedCoverage(competition.slug,home.slug,away.slug) ? "Clube fixo"
    : auto ? "Classificação" : "Regra da liga";
  return {
    id:row.id, league:coverLeagues.get(competition.slug)!, round:row.round.number,
    home:home.public_name || home.name, away:away.public_name || away.name,
    time:row.kickoff_at ? hour.format(Date.parse(row.kickoff_at)) : "",
    auto, rule, choice:row.coverage_override,
    locked:lock(row,now),
  };
}

const stale = "O jogo ou a escolha mudou. Atualiza a lista para veres a decisão em vigor.";

export async function saveChoice(rows:Row[], id:string, previous:Pick, next:Pick):Promise<SaveResult> {
  const row = rows.find(m => m.id === id);
  if (!row || row.coverage_override !== previous || lock(row,Date.now())) return {error:stale};
  if (next === previous || (next !== null && typeof next !== "boolean")) return {error:"Escolha inválida."};

  // The snapshot is bound by the server action. Recheck mutable fields on the
  // same UPDATE so a competing editor or the start of play wins over a stale tab.
  const filters = new URLSearchParams({
    select:"id,coverage_override", id:"eq."+row.id, competition_id:"eq."+row.competition.id,
    matchday_id:"eq."+row.round.id, home_team_id:"eq."+row.home.id, away_team_id:"eq."+row.away.id,
    scheduled_date:"eq."+row.scheduled_date, status:"eq.scheduled",
    kickoff_at:row.kickoff_at ? "eq."+row.kickoff_at : "is.null",
    coverage_override:previous === null ? "is.null" : "eq."+previous,
  });
  const result = await writeSupabaseAdminReturning<{id:string;coverage_override:Pick}>("matches?"+filters, {
    method:"PATCH", body:JSON.stringify({coverage_override:next}),
  });
  return result.length === 1 && result[0].id === id && result[0].coverage_override === next
    ? {saved:next} : {error:stale};
}
