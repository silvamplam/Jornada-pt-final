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
type Link = { title: string; linkUrl?: string | null };
const plain = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").trim().toLowerCase();
const liga = /^(?:1\.?\s*a? liga|primeira liga|liga portugal(?: betclic)?|liga betclic)$/;
const other = /\b(?:feminino|feminina|futsal|andebol|basquetebol|hoquei|voleibol|modalidades|internacional|selecao|sub[ -]?\d+|juniores|formacao|taca|supertaca|champions|liga dos campeoes|liga europa|liga conferencia|liga bpi|mundial|uefa|premier league|la liga|serie a|bundesliga|ligue 1|liga (?:portugal )?2|segunda liga|(?:2\.?\s*a?|ii) liga|(?:benfica|sporting|porto|braga) b)\b/;

function leagueScope(matches: readonly Match[]) {
  const clubs = new Set(["benfica", "sporting", "porto", "fc porto"]);
  for (const match of matches) {
    for (const team of [match.homeTeam, match.awayTeam]) {
      for (const name of [team?.name, team?.public_name, team?.short_name]) {
        if (name?.trim()) clubs.add(plain(name));
      }
    }
  }
  const domestic = (s: string) => liga.test(s) || clubs.has(s);
  function accept(label: string | null, eligible?: boolean, zone = "") {
    const text = plain(label ?? "").replace(/^\d{1,2}[:h]\d{2}\s*[·|–—-]?\s*/, "");
    if (other.test(text)) return false;
    // A club name in the headline alone is never evidence of a fixture.
    const parts = text.split(/\s*[|·]\s*/);
    if (parts.some(part => openingMatchForLabel("ONZES | " + part.replace(/^antevisao d[oa] /, ""), matches))) return true;
    return eligible ?? (domestic(parts[0]) || domestic(zone));
  }
  return { accept, domestic };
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
export function ligaEdition(layout: Layout, matches: readonly Match[]): Layout {
  const { accept, domestic } = leagueScope(matches);
  const unique = uniqueLinks();
  const select = (slots: readonly Slot[], section = "") => slots.flatMap(({ item }) =>
    item && accept(item.label, item.ligaEligible, section) && unique(item) ? [item] : []);
  const central = select(layout.opening.slots.slice(0, 4));
  let side: Item | undefined = select(layout.opening.slots.slice(4))[0];
  const faixa = select(layout.faixa.slots);
  const byId = new Map(layout.zones.map(zone => [zone.zoneId, zone]));
  const sections = layout.blocks.flatMap(block => {
    const zone = block.kind === "zone" && byId.get(block.zoneId);
    if (!zone || zone.columnGroup) return [];
    const section = plain(zone.publicTitle);
    if (!domestic(section) && section !== "atualidade") return [];
    return [{ zone, items: select(zone.slots, section) }];
  });
  // Fill the opening in reading order. Prefer keeping a pair in each
  // section, and never take its last story merely to fill a vacancy.
  function promote(items: Item[], reserve: number) {
    const available = Math.max(0, items.length - reserve);
    central.push(...items.splice(0, Math.min(available, 4 - central.length)));
    if (!side && items.length > reserve && !openingMatchForLabel(items[0].label, matches)) side = items.shift();
  }
  promote(faixa, 0);
  for (const reserve of [2, 1]) {
    for (const { items } of sections) promote(items, reserve);
  }
  if (!central.length && side) { central.push(side); side = undefined; }
  if (!central.length) {
    // At the start of a round there may be only single-story sections.
    const first = sections.find(s => s.items.length && plain(s.zone.publicTitle) !== "atualidade")
      ?? sections.find(s => s.items.length);
    if (first) central.push(...first.items.splice(0, 1));
  }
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
  const { destination } = layout.latest;
  const { highlight } = layout.video;
  // The desk assigns the story directly to this round's video block.
  // A generic heading is valid there. Only the story can be filtered out.
  const active = layout.video.active && layout.blocks.some(block => block.kind === "video");
  const keepHighlight = active && highlight && !other.test(plain(highlight.label ?? "")) && unique(highlight);
  return {
    ...layout, opening: { slots }, settings: projectedHeadlineSettings(slots),
    faixa: { ...layout.faixa, slots: fill(layout.faixa.slots, faixa) },
    zones, blocks: layout.blocks.filter(b => b.kind !== "zone" || retained.has(b.zoneId)),
    latest: destination.kind === "zone" && !retained.has(destination.zoneId)
      ? { ...layout.latest, destination: { kind: "headline" } } : layout.latest,
    video: { ...layout.video, active, highlight: keepHighlight ? highlight : null },
  };
}

export function ligaLatest<T extends Link & { timeLabel: string }>(
  items: readonly T[], layout: Layout, matches: readonly Match[],
): T[] {
  const { accept } = leagueScope(matches);
  const unique = uniqueLinks();
  for (const section of [layout.opening, layout.faixa, ...layout.zones]) {
    for (const { item } of section.slots) if (item) unique(item);
  }
  if (layout.video.highlight) unique(layout.video.highlight);
  return items.filter(item => accept(item.timeLabel) && unique(item));
}
