"use client";

import { useEffect } from "react";
import { openingScore, type OpeningFixture } from "@/lib/public-opening-score";
import { lastScoreConfirmation } from "@/lib/public-match-strip-presentation";
import { getPublicTeamName } from "@/lib/public-team-name";
import type { PublicMatchStripTeam } from "./PublicMatchStrip";
import { useMatchStripSnapshot } from "./PublicMatchStripProvider";
import PublicTeamBadge from "./PublicTeamBadge";
import styles from "./PublicOpeningScore.module.css";

function club(team: PublicMatchStripTeam) {
  const identity = {
    name: team.name, publicName: team.public_name, shortName: team.short_name, code: team.code
  };
  return {
    name: getPublicTeamName(identity, "compact"),
    code: getPublicTeamName(identity, "badge").slice(0, 3).toUpperCase(),
    logoUrl: team.logo_url, slug: team.slug
  };
}

function TeamRow({ team, goals }: { team: ReturnType<typeof club>; goals: number }) {
  return (
    <div className={styles.row}>
      <PublicTeamBadge fallbackLabel={team.code} altLabel={team.name}
        logoUrl={team.logoUrl} slug={team.slug} />
      <span className={styles.name} data-long={team.name.length >= 10 || undefined}>
        <span>{team.name}</span>
        <span>{team.code}</span>
      </span>
      <span className={styles.goals} data-double={goals > 9 || undefined}>{goals}</span>
    </div>
  );
}

export default function PublicOpeningScore({ fixture }: { fixture: OpeningFixture }) {
  const snapshot = useMatchStripSnapshot();
  const watchPhoto = snapshot?.watchPhoto;
  const match = snapshot?.calendar.find(item => item.id === fixture.id);
  const competition = match?.announcement?.competition;
  useEffect(() => competition ? undefined : watchPhoto?.(fixture.id), [watchPhoto,fixture.id,competition]);
  if (!snapshot || !match?.homeTeam || !match.awayTeam) return null;
  const interruptedAt = snapshot.interruptedAt?.[match.id];
  const score = openingScore(fixture, match, new Date(interruptedAt ?? snapshot.nowMs));
  if (!score) return null;
  const home = club(match.homeTeam);
  const away = club(match.awayTeam);
  const live = score.phase === "live";
  const halftime = score.phase === "halftime";
  const confirmed = live || halftime ? lastScoreConfirmation(interruptedAt) : null;
  const description = confirmed
    ? ["Atualização interrompida. Resultado às", confirmed, home.name, score.home, away.name, score.away].join(" ")
    : live || halftime
    ? [halftime ? "Intervalo" : "Em direto", score.time, home.name, score.home, away.name, score.away]
      .filter(value => value !== "").join(" ")
    : [home.name, "e", away.name, "com início às", score.time].join(" ");
  return (
    <div className={styles.board} data-match-score={fixture.id}
      data-live={live && !confirmed} data-interrupted={confirmed ? "true" : undefined} role="img" aria-label={competition ? competition + " · " + description : description}>
      <div className={styles.panel} aria-hidden="true">
        {competition && <div className={styles.competition}>{competition}</div>}
        <div className={styles.clock}>
          {confirmed ? <><span>Às</span><span>{confirmed}</span></> : halftime ? "Intervalo" : (
            <>
              <span>{live ? "Direto" : "Início"}</span>
              <span>{score.time}</span>
            </>
          )}
        </div>
        <TeamRow team={home} goals={score.home} />
        <TeamRow team={away} goals={score.away} />
      </div>
    </div>
  );
}

