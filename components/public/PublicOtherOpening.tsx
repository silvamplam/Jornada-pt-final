"use client";

import { confirmedScorers, showLeagueCall, type AnnouncementCall } from "@/lib/public-announcement-opening";
import { formatKickoffTime, getPublicMatchStripPresentation, lastScoreConfirmation } from "@/lib/public-match-strip-presentation";
import { getPublicTeamName } from "@/lib/public-team-name";
import { openingScore } from "@/lib/public-opening-score";
import type { PublicMatchStripTeam } from "./PublicMatchStrip";
import { useMatchStripSnapshot } from "./PublicMatchStripProvider";
import PublicEditorialImage from "./PublicEditorialImage";
import PublicOpeningScore from "./PublicOpeningScore";
import styles from "./PublicOtherOpening.module.css";

const day = new Intl.DateTimeFormat("sv-SE", {timeZone:"Europe/Lisbon",year:"numeric",month:"2-digit",day:"2-digit"});
function club(team:PublicMatchStripTeam) {
  return getPublicTeamName({name:team.name,publicName:team.public_name,shortName:team.short_name}, "compact");
}

function matchDate(date: string|null, now: number) {
  if (!date) return "";
  const today = day.format(now);
  if (date === today) return "Hoje";
  if (Date.parse(date) - Date.parse(today) === 86400000) return "Amanhã";
  return date.slice(8,10) + "/" + date.slice(5,7);
}

// Use the existing photo when the desk has already placed the game. A league
// can feature the same public report without consuming a second editorial slot.
export default function PublicOtherOpening({ calls }: {calls: readonly AnnouncementCall[]}) {
  const snapshot = useMatchStripSnapshot();
  if (!snapshot) return null;
  const items = calls.flatMap(({id, league, href, title, onPhoto, lineups, imageUrl, subtitle}) => {
    const m = snapshot.calendar.find(game=>game.id===id);
    if (!m?.homeTeam || !m.awayTeam || m.coverage_override === false) return [];
    const competition = m.announcement?.competition ?? league;
    if (!competition || (league && !showLeagueCall(m, snapshot.nowMs))) return [];
    const stopped = snapshot.interruptedAt?.[id];
    const now = new Date(stopped ?? snapshot.nowMs);
    const fixture = {id, lineups:!!lineups};
    const placard = openingScore(fixture,m,now);
    if (onPhoto && placard) return [];
    const {kind, status, center, finishedScore, showChannel} = getPublicMatchStripPresentation(m,now);
    const live = kind==="live" || kind==="halftime";
    const score = finishedScore ? finishedScore.left+"–"+finishedScore.right
      : live && center.kind==="score" ? m.home_score+"–"+m.away_score : "–";
    const channel = showChannel && !league ? m.broadcastChannel?.name : null;
    const scorers = league ? confirmedScorers(m) : [];
    const report = league ? m.chronicleHref ?? href : href;
    const destination = report && /^\/noticias\/[^/\\?#\s]+$/.test(report) ? report : undefined;
    const when = stopped != null && live ? "Às "+lastScoreConfirmation(stopped)
      : kind==="halftime" ? "Intervalo"
      : kind==="live" ? placard?.time || "Em direto"
      : kind==="finished" ? "Final"
      : kind==="scheduled" ? [matchDate(m.scheduled_date,snapshot.nowMs),formatKickoffTime(m.kickoff_at)].filter(Boolean).join(" · ")
      : status.kind==="label" ? status.label : "";
    const content = <>
      {imageUrl && <div className={styles.media}>
        <PublicEditorialImage src={imageUrl} imageSize="half" alt="" loading="lazy" />
        <PublicOpeningScore fixture={fixture} />
      </div>}
      <div className={styles.copy}>
        {(!imageUrl || !placard) && <>
          <span className={styles.meta}>{competition} <b>{when}</b></span>
          <strong>{club(m.homeTeam)} {score} {club(m.awayTeam)}</strong>
        </>}
        {scorers.length > 0 && <span className={styles.scorers}>Golos · {scorers.join(", ")}</span>}
        {league && destination && kind==="finished" && <span className={styles.report}>Crónica</span>}
        {title ? <span className={styles.title}>{title}</span> : channel ? <span>{channel}</span> : null}
        {imageUrl && subtitle && <span className={styles.lead}>{subtitle}</span>}
      </div>
    </>;
    return [<div className={styles.call} key={id} id={"abertura-jogo-"+id} data-announcement={id}
      data-live={live && stopped == null || undefined} data-photo={imageUrl ? true : undefined}>
      {destination ? <a href={destination}>{content}</a> : <div>{content}</div>}
    </div>];
  });
  return items.length ? <section className={styles.calls} aria-label="Jogos em destaque">{items}</section> : null;
}
