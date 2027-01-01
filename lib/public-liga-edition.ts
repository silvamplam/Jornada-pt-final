import { createClubScope, type ClubIdentity } from "./public-club-scope";
import { composePublicEditorialColumnRuns } from "./public-editorial-column-runs";
import { materializeEditorialVisualFamilySlots } from "./editorial-visual-families";
import { publicEditorialLinkKey } from "./public-four-news-latest-dedup";
import { openingMatchForLabel } from "./public-opening-score";
import {
  projectedHeadlineSettings,
  type PublicMatchdayPhysicalItem as Item,
  type PublicMatchdayPhysicalSnapshot as Layout,
  type PublicMatchdayPhysicalZone as Zone,
} from "./public-matchday-physical";
import type { PublicSeasonMatch } from "./public-matchday";

type Match = Pick<PublicSeasonMatch, "id" | "homeTeam" | "awayTeam">;
type Slot = { position: number; item: Item | null };
type Link = { title: string; linkUrl?: string | null; clubIds?: string[] | null };
const plain = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").trim().toLowerCase();
const liga = /^(?:1\.?\s*a? liga|primeira liga|liga portugal(?: betclic)?|liga betclic)$/;

// News distribution is independent of fixture attribution. Never use a club
// mention to attach a score, a report or a conference to a match.
function leagueScope(matches: readonly Match[], teams: readonly ClubIdentity[], league?: string) {
  const members = teams.length ? teams : matches.flatMap(m => [m.homeTeam, m.awayTeam].flatMap(t => t ? [t] : []));
  const memberIds = new Set(members.flatMap(team => team.id ? [team.id] : []));
  const aboutClub = createClubScope(members);
  const heading = league && plain(league);
  const isHeading = (part: string) => !heading ? liga.test(part) : heading === "2a liga"
    ? /^(?:2\.?\s*a? liga|segunda liga|liga portugal 2)$/.test(part) : part === heading;
  const domestic = (section: string) => liga.test(section) || aboutClub({ label: section });
  function accept(item: Link & { label?: string | null; timeLabel?: string; ligaEligible?: boolean }, section = "") {
    // A confirmed list is exhaustive, even when a headline names a rival.
    // "No club" still permits a story explicitly about the league itself.
    if (item.clubIds?.length) return item.clubIds.some(id => memberIds.has(id));
    const label = plain(item.label ?? item.timeLabel ?? "").replace(/^\d{1,2}[:h]\d{2}\s*[·|–—-]?\s*/, "");
    if (label.split(/\s*[|·]\s*/).some(isHeading)) return true;
    if (item.clubIds != null) return false;
    // Older round previews sometimes put the competition in the title.
    // "Liga" acting as the Portuguese organiser concerns both divisions.
    if ((!heading || heading === "2a liga") && /^liga\s*[|·]/.test(label)
        && /^liga\s/.test(plain(item.title))) return true;
    if (heading && /\bjornada\b/.test(label)) {
      const title = " " + plain(item.title).replace(/[^a-z0-9]+/g, " ") + " ";
      if (title.includes(" " + heading + " ")) return true;
    }
    if (league) return aboutClub(item);
    if (item.ligaEligible || aboutClub(item)) return true;
    // A placed club story may name only the player. A section is not
    // sufficient evidence for a generic news item classified elsewhere.
    return !!section && domestic(section) && (!liga.test(section) || item.ligaEligible !== false);
  }
  return { accept, domestic, members };
}

// Reuse the same visibility check as the cover. An unfinished or disabled
// group must never be published indirectly by a league page.
function visibleZones(layout: Layout): readonly Zone[] {
  const byId = new Map(layout.zones.map(zone => [zone.zoneId, zone]));
  const blocks = composePublicEditorialColumnRuns(layout.blocks, block => {
    const zone = block.kind === "zone" ? byId.get(block.zoneId) : undefined;
    return zone && { ...zone, key: zone.zoneId, visualFamily: zone.layoutId };
  });
  return blocks.flatMap<Zone>(block => block.kind === "column_run"
    ? block.zones : block.kind === "zone" ? byId.get(block.zoneId) ?? [] : []);
}

function uniqueLinks() {
  const seen = new Set<string>();
  return ({ title, linkUrl }: Link) => {
    const href = publicEditorialLinkKey(linkUrl);
    const name = title.trim().replace(/\s+/gu, " ").toLowerCase();
    if (!href || !name || seen.has(href) || seen.has(name)) return false;
    seen.add(href);
    seen.add(name);
    return true;
  };
}

function fill<T extends Slot>(slots: readonly T[], items: Item[]): T[] {
  return slots.map((slot, i) => ({ ...slot, item: items[i] ? { ...items[i], sortOrder: slot.position } : null }));
}

// Only the separate 1ª Liga tab receives this view. The desk and the cover
// keep all their placements. Never promote stories from disabled column runs.
export function ligaEdition(layout: Layout, matches: readonly Match[], teams: readonly ClubIdentity[] = [],
  fixtures: Parameters<typeof openingMatchForLabel>[1] = matches): Layout {
  const { accept, domestic, members } = leagueScope(matches, teams);
  const unique = uniqueLinks();
  const clubCalls = new Map(layout.clubCalls);
  // Remember excluded stories as well. A stale mention in a text call
  // must not bring a story back after the director changed its clubs.
  function remember(item: Item) {
    if (item.clubIds == null) return;
    const key = publicEditorialLinkKey(item.linkUrl);
    if (key) clubCalls.set(key, { label: item.label, clubIds: item.clubIds });
  }
  const select = (slots: readonly Slot[], section = "") => slots.flatMap(({ item }) => {
    if (!item) return [];
    remember(item);
    return accept(item, section) && unique(item) ? [item] : [];
  });
  const central = select(layout.opening.slots.slice(0, 4));
  let side: Item | undefined = select(layout.opening.slots.slice(4))[0];
  const faixa = select(layout.faixa.slots);
  const visible = visibleZones(layout);
  const primary = (z: Zone) => !z.columnGroup && (domestic(plain(z.publicTitle)) || plain(z.publicTitle) === "atualidade");
  const sections = visible.filter(primary).map(zone => ({zone, items: select(zone.slots, plain(zone.publicTitle))}));
  // A European match, a cup story or an academy signing may be outside the
  // club's own section on Hoje. Keep the primary placements ahead of repeats.
  const extras = visible.filter(z => !primary(z)).flatMap(z => select(z.slots));
  // Fill the opening in reading order. Prefer keeping a pair in each
  // section, and never take its last story merely to fill a vacancy.
  function promote(items: Item[], reserve: number) {
    const available = Math.max(0, items.length - reserve);
    central.push(...items.splice(0, Math.min(available, 4 - central.length)));
    if (!side && items.length > reserve && !openingMatchForLabel(items[0].label, fixtures)) side = items.shift();
  }
  promote(faixa, 0);
  for (const reserve of [2, 1]) {
    for (const { items } of sections) promote(items, reserve);
  }
  promote(extras, 0);
  if (!central.length && side) { central.push(side); side = undefined; }
  if (!central.length) {
    // At the start of a round there may be only single-story sections.
    const first = sections.find(s => s.items.length && plain(s.zone.publicTitle) !== "atualidade")
      ?? sections.find(s => s.items.length);
    if (first) central.push(...first.items.splice(0, 1));
  }
  // Fill vacancies from other parts of this same public edition, never
  // from previously removed stories. Do not copy the main calls below.
  for (const { zone, items } of sections) {
    const name = plain(zone.publicTitle);
    if (!extras.length || items.length >= zone.slots.length || name === "atualidade" || liga.test(name)) continue;
    const inClub = createClubScope([{ name: zone.publicTitle }]);
    const zoneIds = new Set(extras.some(item => item.clubIds?.length) ? members.flatMap(member =>
      member.id && createClubScope([member])({label: zone.publicTitle}) ? [member.id] : []) : []);
    for (let i=0; i<extras.length && items.length < zone.slots.length;) {
      const item = extras[i];
      if (item.clubIds == null ? inClub(item) : item.clubIds.some(id => zoneIds.has(id))) {
        items.push(...extras.splice(i,1));
      } else i++;
    }
  }
  const current = sections.find(s => plain(s.zone.publicTitle) === "atualidade");
  if (current) current.items.push(...extras.splice(0, current.zone.slots.length - current.items.length));
  const slots = fill(layout.opening.slots.slice(0, 4), central);
  slots.push(...fill(layout.opening.slots.slice(4), side ? [side] : []));
  const zones = sections.flatMap<Zone>(({ zone, items }) => {
    if (!items.length) return [];
    if (items.length < zone.slots.length && items.length <= 5) {
      const layoutId = items.length <= 4 ? "four_news" : "five_news_balanced";
      const result = materializeEditorialVisualFamilySlots(layoutId, items.map((item, index) => ({
        position: index + 1, item: { ...item, sortOrder: index + 1 },
      })));
      if (result.ok) return [{ ...zone, layoutId, slots: result.slots }];
    }
    return [{ ...zone, slots: fill(zone.slots, items) }];
  });
  const retained = new Set(zones.map(z => z.zoneId));
  const blocks = layout.blocks.filter(b => b.kind !== "zone" || retained.has(b.zoneId));
  // Complete the projection without reviving the source sections or
  // truncating a selection that exceeds the capacity of Atualidade.
  const additions = leagueGroups(extras, current?.items.length ? "Mais notícias" : "Atualidade");
  for (const zone of additions) {
    zones.push(zone);
    const video = blocks.findIndex(b => b.kind === "video");
    blocks.splice(video < 0 ? blocks.length : video, 0,
      {kind:"zone", zoneId:zone.zoneId, blockId:zone.zoneId, sortOrder:blocks.length});
  }
  const { destination } = layout.latest;
  const { highlight } = layout.video;
  // The desk assigns the story directly to this round's video block.
  // A generic heading is valid there. Only the story can be filtered out.
  const active = layout.video.active && layout.blocks.some(block => block.kind === "video");
  if (active && highlight) remember(highlight);
  const keepHighlight = active && highlight && (highlight.clubIds == null || accept(highlight)) && unique(highlight);
  return {
    ...layout, opening: { slots }, settings: projectedHeadlineSettings(slots),
    ...(clubCalls.size ? {clubCalls} : {}),
    faixa: { ...layout.faixa, slots: fill(layout.faixa.slots, faixa) },
    zones, blocks,
    latest: destination.kind === "zone" && !retained.has(destination.zoneId)
      ? { ...layout.latest, destination: { kind: "headline" } } : layout.latest,
    video: { ...layout.video, active, highlight: keepHighlight ? highlight : null },
  };
}

export function ligaLatest<T extends Link & { timeLabel: string }>(
  items: readonly T[], layout: Layout, matches: readonly Match[], teams: readonly ClubIdentity[] = [],
): T[] {
  const { accept } = leagueScope(matches, teams);
  const unique = uniqueLinks();
  // Only the five principal positions are incompatible with text calls.
  for (const { item } of layout.opening.slots) if (item) unique(item);
  const known = new Set(layout.zones.flatMap(zone => zone.slots.flatMap(({item}) =>
    item ? [publicEditorialLinkKey(item.linkUrl)] : [])));
  return items.filter(item => {
    const key = publicEditorialLinkKey(item.linkUrl);
    if (!key) return false;
    const choice = layout.clubCalls?.get(key);
    if (choice) return accept({ ...item, clubIds: choice.clubIds, label: choice.label ?? "" }) && unique(item);
    return ((item.clubIds == null && known.has(key)) || accept(item)) && unique(item);
  });
}

const lisbon = new Intl.DateTimeFormat("pt-PT", {
  timeZone: "Europe/Lisbon", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

// Preserve the order selected by the desk. A league with fewer than five
// eligible calls can draw on the displayed stories with a verified time.
export function leagueReserve(layout: Layout) {
  return layout.zones.flatMap(zone => zone.slots.flatMap(({item}) => {
    const date = Date.parse(item?.publishedAt ?? "");
    if (!item || !Number.isFinite(date)) return [];
    return [{ id: item.sourceId, title: item.title, linkUrl: item.linkUrl,
      timeLabel: [lisbon.format(date), item.label].filter(Boolean).join(" · "),
      timeLabelColor: null, subtitle: "", imageUrl: null }];
  }));
}

export function leagueGroups(items: readonly Item[], title: string) {
  const groups: Zone[] = [];
  for (let offset=0; offset<items.length;) {
    const remaining = items.length - offset;
    const count = remaining <= 6 ? remaining : remaining <= 9 ? Math.ceil(remaining / 2) : 6;
    const layoutId = count <= 4 ? "four_news" : count === 5 ? "five_news_balanced" : "six_news";
    const result = materializeEditorialVisualFamilySlots(layoutId, items.slice(offset,offset+count)
      .map((item,i) => ({position:i+1,item:{...item,sortOrder:i+1}})));
    if (result.ok) groups.push({ zoneId: "league-stories-" + offset, layoutId,
      publicTitle: offset ? "Mais notícias" : title, slots: result.slots });
    offset += count;
  }
  return groups;
}

// On other league tabs the Portuguese desk's generic classification is
// irrelevant. Use only that season's clubs and the league's own heading.
export function storiesForLeague(layout: Layout, teams: readonly ClubIdentity[], league: string) {
  const { accept } = leagueScope([], teams, league);
  const unique = uniqueLinks();
  const select = (slots: readonly Slot[]) => slots.flatMap(({item}) =>
    item && accept(item) && unique(item) ? [item] : []);
  const {active,highlight} = layout.video;
  return [
    ...select(layout.opening.slots), ...select(layout.faixa.slots),
    ...visibleZones(layout).flatMap(zone => select(zone.slots)),
    ...(active && highlight && layout.blocks.some(b=>b.kind==="video") ? select([{position:1,item:highlight}]) : []),
  ];
}

// Compact rows from read_public_league_archive_v1, newest first. The server
// keeps the club IDs and sends only the selected public links to the reader.
export type LeagueArchiveRow = readonly [
  slug: string, title: string, label: string | null, publishedAt: string | null, clubIds: string[] | null,
];

export function remainingLeagueStories(
  rows: readonly LeagueArchiveRow[], teams: readonly ClubIdentity[], league: string,
  displayed: readonly (string | null | undefined)[],
) {
  if (!rows.length) return [];
  const { accept } = leagueScope([], teams, league === "1ª Liga" ? undefined : league);
  // A repeated title is not a repeated article. Deduplicate only against
  // links that actually appear in the target tab, never against all of Hoje.
  const seen = new Set(displayed.map(publicEditorialLinkKey));
  return rows.flatMap(([slug, title, label, publishedAt, clubIds]) => {
    const linkUrl = "/noticias/" + slug.trim();
    const key = publicEditorialLinkKey(linkUrl);
    if (!key || seen.has(key) || !accept({ title, label, clubIds })) return [];
    seen.add(key);
    return [{ linkUrl, title, label, publishedAt }];
  });
}
