export type PressLink = { slug: string; home?: string; away?: string };

export const CONFERENCE_PHASES = ["scheduled", "live", "halftime"] as const;

export function conferencePhase(status?: string | null) {
  return CONFERENCE_PHASES.some(phase => phase === status);
}

export function conferenceChoices(
  links: readonly PressLink[] | null | undefined, home: string, away: string
) {
  // A shared preview is a single destination. Do not infer a link from a headline.
  const choices = new Map<string, { href: string; coach: string; club: string }>();
  for (const link of links ?? []) {
    const slug = link.slug?.trim();
    if (!slug || /^\.{1,2}$|[/?#\\]/.test(slug)) continue;
    const hosts = link.home?.trim();
    const visitors = link.away?.trim();
    if (!hosts && !visitors) continue;
    const coach = [hosts, visitors].filter(Boolean).join(" e ");
    const club = [hosts && home, visitors && away].filter(Boolean).join(" e ");
    choices.set(slug, { href: "/noticias/" + encodeURIComponent(slug), coach, club });
  }
  return [...choices.values()];
}
