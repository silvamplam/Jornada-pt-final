import { canonicalAgendaChannelKey, type AgendaTvChannelDecision } from "./matchday-agenda-tv-sync";
import { isGenericAgendaTvChannel } from "./matchday-agenda-tv-sources";

export type ChannelReport = Readonly<{ channel: string; label: string }>;
type CatalogueChannel = Readonly<{ id: string; name: string }>;

function isSpecificChannelOf(channel: string, operator: string) {
  const key = canonicalAgendaChannelKey(channel);
  const family = canonicalAgendaChannelKey(operator);
  return isGenericAgendaTvChannel(operator)
    && key.startsWith(family)
    && /^(?:\d+|plus)$/.test(key.slice(family.length));
}

export function resolveAgendaChannel(input: Readonly<{
  official: ChannelReport | null;
  guides: readonly (ChannelReport | null)[];
  channels: ReadonlyMap<string, CatalogueChannel>;
  currentChannel: string | null;
}>): AgendaTvChannelDecision {
  const { official, currentChannel, channels } = input;
  const guides = input.guides.filter((report) => report !== null);
  let selected = official;
  if (!official || isGenericAgendaTvChannel(official.channel)) {
    const specific = guides.filter((report) =>
      !isGenericAgendaTvChannel(report.channel)
      && (!official || isSpecificChannelOf(report.channel, official.channel)),
    );
    const keys = new Set(specific.map((report) => canonicalAgendaChannelKey(report.channel)));
    if (keys.size === 1) selected = specific[0];
    if (!selected && keys.size === 0) selected = guides[0] ?? null;
  }

  // A guide may lose the numbered listing after matchday. Keep a previously
  // identified channel when the only new evidence is its parent broadcaster.
  const preserveSpecific = selected && currentChannel && isSpecificChannelOf(currentChannel, selected.channel);
  const channel = selected && !preserveSpecific ? channels.get(canonicalAgendaChannelKey(selected.channel)) : null;
  return {
    channelId: channel?.id ?? null,
    channelName: channel?.name ?? null,
    sourceLabel: selected?.label ?? null,
    reportedChannel: preserveSpecific ? null : selected?.channel ?? null,
  };
}
