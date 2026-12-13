import PublicMasthead from "@/components/public/PublicMasthead";
import { getCompetitions, type CompetitionContext } from "@/lib/jornada";

type SiteHeaderProps = {
  context: Pick<CompetitionContext, "competition" | "matchday">;
};

export function SiteHeader({ context }: SiteHeaderProps) {
  const competitions = getCompetitions().map(({ name, slug, logo }) => ({
    label: name,
    slug,
    href: `/competicao/${slug}`,
    logoUrl: logo ?? null
  }));

  return (
    <PublicMasthead
      competitions={competitions}
      activeCompetitionSlug={context.competition.slug}
      matchdayNumber={context.matchday.number}
      dateLabel={context.matchday.dateLabel}
    />
  );
}
