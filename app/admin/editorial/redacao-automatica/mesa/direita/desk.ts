import type { OpeningSelection } from "@/lib/live-opening-picks";
import { cookies } from "next/headers";
import { ADMIN_SESSION_COOKIE, verifyAdminSession } from "@/lib/admin-session";
import { resolveManagedMatchdayEditorialDesk } from "@/lib/editorial-managed-desk-entry";
import { projectLigaPreviews } from "@/lib/public-liga-preview-relevance";
import { openingMatchForLabel } from "@/lib/public-opening-score";
import { readPublicMatchdayPhysicalSnapshot } from "@/lib/public-matchday-physical";
import { fetchSupabaseAdminTable } from "@/lib/supabase";
import {
  isSideId, PORTRAIT, resolveSidePublication, SIDE_SELECT, storyHref,
  type SideArticle, type SideDraft, type SideRow, type SideStory,
} from "@/lib/live-side-composition";

type Match = Parameters<typeof projectLigaPreviews>[1][number];
type Control = {
  picks?: OpeningSelection | null;
  matchday_id: string;
  side: SideRow | null;
  day: {
    number: number;
    season: { label: string; competition: { slug: string } };
    fixtures: Match[];
  };
};
export type Desk = {
  matchdayId: string;
  label: string;
  path: string;
  revision: string | null;
  custom: boolean;
  story: SideStory & { imageUrl: string; author: string | null; linkUrl: string };
  draft: SideDraft;
  links: Record<string, string>;
};

export async function allowed() {
  return verifyAdminSession((await cookies()).get(ADMIN_SESSION_COOKIE)?.value);
}

export function linkMap(rows: (SideArticle | null)[]) {
  const links: Record<string, string> = {};
  for (const article of rows) {
    const href = storyHref(article);
    if (article && href && isSideId(article.id)) links[article.id] = href;
  }
  return links;
}

const team = "(id,name,public_name,short_name,slug,code)";
const fixtures = "fixtures:matches!matchday_id(id,status,home_score,away_score,homeTeam:teams!home_team_id" +
  team + ",awayTeam:teams!away_team_id" + team + ")";
const day = "day:matchdays!matchday_id(number,season:seasons!season_id(label,competition:competitions!competition_id(slug))," + fixtures + ")";

// Called on explicit entry into the editor and again on publication. The
// runtime opening can differ from raw placement 5 during a match.
export async function loadOpening(includePicks = false) {
  const controls = await fetchSupabaseAdminTable<Control>(
    "matchday_editorial_desk_control?select=matchday_id," + day + "," + SIDE_SELECT +
    (includePicks ? ",picks:live_opening_picks_v1" : "") + "&is_managed=eq.true&limit=2",
  );
  const target = resolveManagedMatchdayEditorialDesk(controls);
  if (target.kind !== "single") return "A Mesa precisa de uma única jornada viva.";
  const { day: active, side } = controls[0];
  const competition = active.season.competition.slug;
  const snapshot = await readPublicMatchdayPhysicalSnapshot(target.matchdayId);
  if (snapshot.kind !== "physical") return "Não foi possível confirmar a composição publicada da abertura.";
  const previews = competition === "liga-portugal" ? projectLigaPreviews(snapshot, active.fixtures) : null;
  const season = active.season.label.trim().replaceAll("/", "-");
  return {
    matchdayId: target.matchdayId,
    label: active.season.label + " · J" + active.number,
    path: "/competicoes/" + encodeURIComponent(competition) + "/" + encodeURIComponent(season) + "/jornadas/" + active.number,
    active, side, previews, layout: previews?.layout ?? snapshot, picks: controls[0].picks ?? null,
  };
}

export async function loadRightDesk(): Promise<Desk | string> {
  const opening = await loadOpening();
  if (typeof opening === "string") return opening;
  const { active, layout, side, matchdayId, label, path } = opening;
  const item = layout.opening.slots.find(slot => slot.position === 5)?.item;
  if (!item) return "Escolhe uma notícia para a direita da abertura na Mesa viva e aplica a alteração.";
  if (openingMatchForLabel(item.label, active.fixtures)) return "A direita está reservada ao jogo. O placar mantém a apresentação própria.";
  const publication = resolveSidePublication(side, item, true, false);
  const { title, subtitle, imageUrl, author, sourceId, linkUrl } = item;
  return {
    matchdayId, label, path,
    story: { sourceId, title, subtitle, imageUrl, author, linkUrl },
    revision: side?.revision ?? null,
    custom: !!publication,
    draft: publication?.draft ?? { ...PORTRAIT, title: null, intro: null, rules: true, fit: true, extras: [] },
    links: publication && side ? linkMap([side.one, side.two]) : {},
  };
}
