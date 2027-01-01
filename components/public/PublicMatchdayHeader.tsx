import PublicCoverNavigation from "./PublicCoverNavigation";
import PublicWordmark from "./PublicWordmark";
import coverStyles from "./PublicCoverNavigation.module.css";
import { competitionEdition, coverLeagues, type RoundLink } from "@/lib/public-cover";
import type { CSSProperties } from "react";
import type { PublicCompetitionMenuItem } from "@/lib/public-competition-menu";
import { buildPublicMatchdayHeaderModel, type PublicMatchdayHeaderContext } from "@/lib/public-matchday-header";
import PublicSeasonNavigation from "@/components/public/PublicSeasonNavigation";
import type { LiveSectionLink } from "@/lib/public-live-sections";
import PublicZoneShortcuts from "@/components/public/PublicZoneShortcuts";
import PublicMasthead from "@/components/public/PublicMasthead";
import { publicTopNavigationStyles } from "@/components/public/publicEditorialStyles";

type PublicMatchdayHeaderProps = {
  context: PublicMatchdayHeaderContext;
  competitions: PublicCompetitionMenuItem[];
  classificationHref?: string;
  sectionLinks?: readonly LiveSectionLink[];
  edition?: { general:boolean; round:RoundLink; highlights:boolean };
};

export default function PublicMatchdayHeader({
  context, competitions, sectionLinks, edition, classificationHref = "#classificacao",
}: PublicMatchdayHeaderProps) {
  const {
    competitionBarColor, publicCompetitionMenu,
    seasonOptions, currentSeasonHref, shouldSplitMatchdayNav, activeMatchdayLeg,
    visibleMatchdays, firstLegHref, secondLegHref, matchdayHref, selectedMatchdayDateContext,
  } = buildPublicMatchdayHeaderModel(context, competitions);

  const links = sectionLinks ?? [];
  const leagues = [...coverLeagues].flatMap(([slug,label]) => {
    const item = publicCompetitionMenu.find(entry=>entry.slug===slug);
    if(!item) return [];
    // The active menu entry points at the selected round. Other leagues
    // need their season entry to resolve the current round on a second click.
    const href = slug === "liga-portugal" ? competitionEdition(item.href)
      : competitions.find(entry => entry.slug === slug)?.href ?? item.href;
    return [{slug,label,href}];
  });
  const navigation=edition && <PublicCoverNavigation {...edition} leagues={leagues} links={links}>
    {edition.general && <PublicWordmark />}
  </PublicCoverNavigation>;
  if (edition?.general) return <>
    <style>{publicTopNavigationStyles}</style>
    <div className={`public-top-stack ${coverStyles.cover}`}>{navigation}</div>
  </>;
  const toRound=(href:string)=>edition?competitionEdition(href):href;

  return (
    <>
      <style>{publicTopNavigationStyles}</style>
      <PublicMasthead
        competitions={edition ? publicCompetitionMenu.map(item => ({...item,href:toRound(item.href)})) : publicCompetitionMenu}
        activeCompetitionSlug={context.competition.slug}
        classificationHref={classificationHref}
        matchdayNumber={context.matchday.number}
        dateLabel={selectedMatchdayDateContext}
      >
        {navigation ?? (classificationHref === "#classificacao" && sectionLinks?.length ? <PublicZoneShortcuts links={sectionLinks} /> : null)}
        <section className="public-season-nav-bar" aria-label="Navegacao de jornadas" style={{ "--public-season-accent": competitionBarColor } as CSSProperties}>
          <div className="public-hidden-heading">
            <h2>Jornadas</h2>
            <p>Navegação principal da época {context.season.label}.</p>
          </div>
          <PublicSeasonNavigation matchdayNumber={context.matchday.number}>
            <div className="public-season-context-card" aria-label="Contexto da competição">
              <label className="public-season-select-wrap">
                <span>Época</span>
                <select className="public-season-select" data-season-select defaultValue={toRound(currentSeasonHref)}>
                  {seasonOptions.map((season) => (
                    <option key={season.id} value={toRound(season.href)}>
                      {season.label}
                    </option>
                  ))}
                </select>
              </label>
              {shouldSplitMatchdayNav ? (
                <nav className="public-matchday-leg-nav" aria-label="Voltas da época">
                  <a aria-current={activeMatchdayLeg === "first" ? "true" : undefined} href={toRound(firstLegHref)}>
                    1.ª volta
                  </a>
                  <a aria-current={activeMatchdayLeg === "second" ? "true" : undefined} href={toRound(secondLegHref)}>
                    2.ª volta
                  </a>
                </nav>
              ) : null}
            </div>
            <nav className="public-matchday-nav-compact" aria-label="Jornadas da época">
              {visibleMatchdays.map((matchday) => (
                <a
                  aria-current={matchday.id === context.matchday.id ? "page" : undefined}
                  href={toRound(matchdayHref(matchday.number))}
                  key={matchday.id}
                >
                  J{String(matchday.number).padStart(2, "0")}
                </a>
              ))}
            </nav>
          </PublicSeasonNavigation>
        </section>
      </PublicMasthead>
    </>
  );
}
