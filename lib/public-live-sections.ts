// The index follows the published layout, including the same visibility gates
// as the video panel. Never sort the newsroom's own blocks or expose their IDs.
export type LiveSectionLink = Readonly<{ id: string; label: string }>;
type Stories = { slots: readonly { item: unknown | null }[] };
type Block =
  | { kind: "zone"; zoneId: string }
  | { kind: "column_run"; key: string; publicTitle?: string; zones: readonly Stories[] }
  | { kind: "latest" | "video" };

function key(text: string) {
  return text.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
}

const order = [
  "Atualidade", "1ª Liga", "Benfica", "Porto", "Sporting",
  "Futebol feminino", "Seleção", "Taça de Portugal", "2ª Liga",
  "Internacional", "Modalidades", "Na margem", "Do que se fala", "Resumos",
];
const known = new Map(order.map((label, index) => [key(label), { label, index }]));
const aliases = new Map([
  ["1-a-liga", "1a-liga"], ["2-a-liga", "2a-liga"], ["fc-porto", "porto"],
  ["futebol-internacional", "internacional"], ["selecao-nacional", "selecao"],
]);
const reserved = new Set(["capa", "classificacao", "outros-assuntos", "ultimas", "destaques-na-hora", "resumos"]);

export function liveSectionIndex(
  blocks: readonly Block[],
  zones: ReadonlyMap<string, Stories & { publicTitle: string }>,
  withSummaries: boolean,
  minimumStories: 1 | 4 = 4,
) {
  const anchors = new Map<string, string>();
  const entries = new Map<string, LiveSectionLink>();
  function add(block: string, title: string, video = false) {
    const name = title.trim().replace(/\s+/gu, " ");
    const raw = key(name);
    const slug = aliases.get(raw) ?? raw;
    if (!slug || entries.has(slug) || (!video && reserved.has(slug))) return;
    const id = "zona-" + slug;
    anchors.set(block, id);
    entries.set(slug, { id, label: known.get(slug)?.label ?? name });
  }

  for (const block of blocks) {
    if (block.kind === "video" && withSummaries) {
      add("video", "Resumos", true);
    } else if (block.kind === "column_run") {
      // Only the shared heading gets a link, never its individual columns.
      if (block.publicTitle && block.zones.some(zone => zone.slots.some(slot => slot.item))) {
        add(block.key, block.publicTitle);
      }
    } else if (block.kind === "zone") {
      const zone = zones.get(block.zoneId);
      if (zone && zone.slots.filter(slot => slot.item).length >= minimumStories) {
        add(block.zoneId, zone.publicTitle);
      }
    }
  }

  // Special editions can introduce their own named sections before the topics.
  const rank = (slug: string) => known.get(slug)?.index ?? order.indexOf("Do que se fala") - 0.5;
  const links = [...entries].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b, "pt"))
    .map(([, link]) => link);
  return { anchors, links };
}
