import type { ReactNode } from "react";
import type { PublicCompetitionMenuItem } from "@/lib/public-competition-menu";
import {
  resolveActivePublicCompetition,
  resolvePublicCompetitionMastheadLogoPresentation
} from "@/lib/public-competition-navigation";
import PublicCompetitionNavigation from "@/components/public/PublicCompetitionNavigation";
import PublicWordmark from "@/components/public/PublicWordmark";
import headerStyles from "@/components/public/PublicLeagueNewsHeader.module.css";

type PublicMastheadProps = {
  competitions: PublicCompetitionMenuItem[];
  activeCompetitionSlug?: string | null;
  classificationHref?: string | null;
  dateLabel?: string | null;
  matchdayNumber?: number | null;
  actions?: ReactNode;
  children?: ReactNode;
};

export default function PublicMasthead({
  competitions, activeCompetitionSlug, classificationHref, dateLabel, matchdayNumber, actions, children
}: PublicMastheadProps) {
  const competition = resolveActivePublicCompetition(competitions, activeCompetitionSlug);
  const competitionLogo = resolvePublicCompetitionMastheadLogoPresentation(competition);

  return (
    <div
      className={`public-top-stack ${headerStyles.topStack} ${matchdayNumber && children ? "" : headerStyles.simpleTopStack}`}
      data-competition={activeCompetitionSlug || undefined}
    >
      <header className="public-site-topbar" aria-label="Topo do Jornada.pt">
        <div className={headerStyles.context}>
          {competition ? (
            <a className={headerStyles.competitionIdentity} href={competition.href} aria-label={competition.label}>
              {competitionLogo ? (
                <img
                  alt=""
                  data-variant={competitionLogo.variant}
                  height={competitionLogo.intrinsicHeight}
                  src={competitionLogo.logoUrl}
                  width={competitionLogo.intrinsicWidth}
                />
              ) : competition.label}
            </a>
          ) : null}
          {dateLabel ? <span className={headerStyles.date}>{dateLabel.replace(/^(\d+)–(\d+)/, "$1 a $2")}</span> : null}
          {actions ? <div className="public-site-actions" aria-label="Ações">{actions}</div> : null}
        </div>
        <PublicWordmark
          className={headerStyles.matchdayBrand}
          matchdayNumber={matchdayNumber}
          leadingNumberClassName={headerStyles.number}
        />
        <PublicCompetitionNavigation
          competitions={competitions}
          activeCompetitionSlug={activeCompetitionSlug}
          classificationHref={classificationHref}
          showMessageTicker={false}
          showCompetitionEmblem={false}
        />
      </header>
      {children}
    </div>
  );
}
