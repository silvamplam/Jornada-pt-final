import type { ReactNode } from "react";
import type { PublicCompetitionMenuItem } from "@/lib/public-competition-menu";
import {
  resolveActivePublicCompetition,
  resolvePublicCompetitionMastheadLogoPresentation
} from "@/lib/public-competition-navigation";
import PublicCompetitionNavigation from "@/components/public/PublicCompetitionNavigation";
import PublicHeaderProjection from "@/components/public/PublicHeaderProjection";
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

function EditionDate({ label }: { label: string }) {
  const range = label.match(/^(\d{1,2}) de (\p{L}+)(?: de (\d{4}))?\s*[–-]\s*(\d{1,2}) de (\p{L}+) de (\d{4})$/u);
  if (range) {
    const [, first, from, startYear, last, to, endYear] = range;
    const years = startYear && startYear !== endYear ? startYear + "–" + endYear : endYear;
    return (
      <span className={headerStyles.date} title={label}>
        <span className={headerStyles.joiner}>{label}</span>
        <span aria-hidden="true" className={headerStyles.range}>{first} {from.slice(0, 3)}. a {last} {to.slice(0, 3)}.</span>
        <span aria-hidden="true">{years}</span>
      </span>
    );
  }
  const dates = label.match(/^(\d{1,2})(?:\s*(?:–|-|a)\s*(\d{1,2}))? de (\p{L}+ de \d{4})$/u);
  if (!dates) {
    return <span className={headerStyles.fullDate}>{label.replace(/\s*–\s*/g, " – ")}</span>;
  }
  const [, start, end, month] = dates;
  return (
    <span className={headerStyles.date}>
      <span className={headerStyles.days}>{start}{end && <> <i>a</i> {end}</>}</span>
      <span className={headerStyles.joiner}> de </span>
      <span>{month}</span>
    </span>
  );
}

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
        <PublicHeaderProjection className={headerStyles.projection} />
        {competitions.length > 0 && (
          <PublicCompetitionNavigation
            competitions={competitions}
            activeCompetitionSlug={activeCompetitionSlug}
            classificationHref={classificationHref}
            showMessageTicker={false}
            showCompetitionEmblem={false}
            competitionIdentity={competition ? (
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
          />
        )}
        <PublicWordmark
          className={headerStyles.matchdayBrand}
          matchdayNumber={matchdayNumber}
          leadingNumberClassName={headerStyles.number}
        />
        {(dateLabel || actions) && (
          <div className={headerStyles.context}>
            {dateLabel && <span data-projection="date"><EditionDate label={dateLabel} /></span>}
            {actions ? <div className="public-site-actions" aria-label="Ações">{actions}</div> : null}
          </div>
        )}
      </header>
      {children}
    </div>
  );
}
