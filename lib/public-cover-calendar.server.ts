import { unstable_cache } from "next/cache";
import { coverLeagues, competitionEdition, selected, type CalendarMatch } from "./public-cover";
import { lisbonDay as civil } from "./public-cover-signal";
import { preferredSeasonForCompetition } from "./public-competition-menu";
import { fetchSupabaseAdminTable, getSupabaseServiceConfig, type SupabaseCompetition, type SupabaseSeason } from "./supabase";
import type { PublicMatchStripTeam } from "@/components/public/PublicMatchStrip";

type Row = Pick<CalendarMatch,"id"|"scheduled_date"|"kickoff_at"|"status"|"home_score"|"away_score"|"minute"|"live_revision"|"live_started_at"|"live_base_minute"|"is_clock_running"|"broadcastChannel"|"match_press_links"|"coverage_override"|"coverage_auto"|"premier_goals">
  & {season_id:string; round:{number:number}|null; homeTeam:PublicMatchStripTeam|null; awayTeam:PublicMatchStripTeam|null};
type SeasonLink = {id:string;slug:string;base:string};
// One small, shared timetable per project, day and set of public seasons.
// The matchday reader and its normal score refresh always own the local games.
export async function calendarWindow(seasons:SeasonLink[],day:string,read=fetchSupabaseAdminTable<Row>):Promise<CalendarMatch[]> {
  if (!seasons.length) return [];
  const start = Date.parse(day);
  // UTC+1 at most in Lisbon, plus six hours for a match spanning midnight.
  const from = new Date(start-7*3600000).toISOString();
  const to = new Date(start+8*86400000).toISOString();
  const teams="name,public_name,short_name,code,slug,logo_url";
  const rows = await read(
    "matches?select=id,season_id,scheduled_date,kickoff_at,status,minute,live_revision,home_score,away_score,coverage_override,coverage_auto,premier_goals,match_press_links,"+
    "live_started_at,live_base_minute,is_clock_running,broadcastChannel:broadcast_channels!broadcast_channel_id(name,logo_url),"+
    "round:matchdays!matchday_id(number),homeTeam:teams!home_team_id("+teams+"),awayTeam:teams!away_team_id("+teams+")"+
    "&season_id=in.("+seasons.map(s=>encodeURIComponent(s.id)).join(",")+")&matchday_id=not.is.null"+
    "&status=in.(live,halftime,scheduled,finished)&kickoff_at=gte."+from+"&kickoff_at=lt."+to+
    "&order=kickoff_at.asc,id.asc&limit=100",
    AbortSignal.timeout(1100),
  );
  return rows.flatMap(row=>{
    const ref=seasons.find(s=>s.id===row.season_id);
    const number=row.round?.number;
    if (!ref || !number || !Number.isInteger(number) || number<1 || !row.homeTeam || !row.awayTeam) return [];
    const {round,season_id,...game}=row;
    return [{...game,match_press_links:ref.slug === "liga-portugal" && game.match_press_links?.length
      ? game.match_press_links : undefined,matchdayNumber:number,otherRound:{slug:ref.slug,number,dates:"",
      href:competitionEdition(ref.base+"/jornadas/"+number)}}];
  });
}
const cachedWindow=unstable_cache(
  async (_scope:string, seasons:SeasonLink[], day:string) => calendarWindow(seasons,day),
  ["public-cover-window-v4"],{revalidate:300,tags:["match-coverage"]}
);

export async function coverCalendar(menu:{competitions():Promise<SupabaseCompetition[]>;seasons():Promise<SupabaseSeason[]>},
  selectedIds:ReadonlySet<string>,nowMs:number):Promise<CalendarMatch[]> {
  try {
    const scope=getSupabaseServiceConfig()?.url;
    if (!scope) return [];
    const [competitions,seasons]=await Promise.all([menu.competitions(),menu.seasons()]);
    const links:SeasonLink[]=[];
    for(const slug of coverLeagues.keys()){
      const competition=competitions.find(c=>c.slug===slug && c.is_active);
      if(!competition) continue;
      const season=preferredSeasonForCompetition(seasons.filter(s=>s.competition_id===competition.id),new Date(nowMs));
      if(!season || !/^[0-9a-f-]{36}$/i.test(season.id)) continue;
      links.push({id:season.id,slug,base:"/competicoes/"+slug+"/"+season.label.trim().toLowerCase().replaceAll("/","-")});
    }
    if(!links.length) return [];
    const games=await cachedWindow(scope,links,civil.format(nowMs));
    return nearbyCalendar(games,selectedIds,nowMs);
  } catch {
    // The local matchday and all editorial content remain usable on their own.
    return [];
  }
}

// Keep the full civil day, including early results from completed rounds.
// The next country programme may have no selected game. In that case also
// retain the first date with coverage, without loading another timetable.
export function nearbyCalendar(games:CalendarMatch[], selectedIds:ReadonlySet<string>, nowMs:number) {
  const today = civil.format(nowMs);
  let next = "", covered = "";
  const visible = games.filter(game => {
    if (selectedIds.has(game.id) || !game.otherRound) return false;
    const time = Date.parse(game.kickoff_at ?? "");
    if (!Number.isFinite(time)) return false;
    const day = civil.format(time);
    if (game.status === "finished") {
      // Keep a recent overnight final available to the opening, not the strip.
      return time <= nowMs && (day === today || (nowMs-time <= 4*3600000 &&
        game.coverage_override !== false && selected(game,game.otherRound)));
    }
    if (game.status === "live" || game.status === "halftime")
      return time <= nowMs && nowMs-time < 6*3600000;
    if (game.status !== "scheduled" || day < today || time < nowMs - 10*60000) return false;
    if (day > today && game.coverage_override !== false) {
      if (!next || day < next) next = day;
      if ((!covered || day < covered) && selected(game,game.otherRound)) covered = day;
    }
    return true;
  });
  return visible.filter(game => {
    const day = civil.format(Date.parse(game.kickoff_at!));
    return day <= today || day === next || day === covered;
  });
}
