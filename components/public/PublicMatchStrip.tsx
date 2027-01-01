"use client";

import { conferencePhase, type PressLink } from "@/lib/match-press-links";
import { coverBoard, coverLeagues, withAnnouncements, type CalendarMatch, type RoundLink } from "@/lib/public-cover";
import MatchConference from "./MatchConference";
import PublicMatchMeta from "@/components/public/PublicMatchMeta";
import PublicMatchStripCarousel from "@/components/public/PublicMatchStripCarousel";
import PublicMatchSummaryDialog from "@/components/public/PublicMatchSummaryDialog";
import PublicTeamBadge from "@/components/public/PublicTeamBadge";
import { publicTeamBadgeAsset } from "@/lib/public-team-badge-asset";
import PublicMatchStripProvider, { useMatchStripSnapshot } from "./PublicMatchStripProvider";
import { formatKickoffTime, getPublicMatchStripLivePhase, getPublicMatchStripPresentation, lastScoreConfirmation } from "@/lib/public-match-strip-presentation";
import type { PublicMatchSummary } from "@/lib/public-match-summary-links";
import { getPublicMatchStripTheme } from "@/lib/public-match-strip-theme";
import { getPublicTeamName } from "@/lib/public-team-name";
import {
  useCallback,
  useRef,
  useState,
  type CSSProperties
} from "react";
import styles from "./PublicMatchStrip.module.css";

export type PublicMatchStripTeam = {
  name?: string | null;
  public_name?: string | null;
  short_name?: string | null;
  code?: string | null;
  slug?: string | null;
  logo_url?: string | null;
};

export type PublicMatchStripBroadcastChannel = {
  name?: string | null;
  logo_url?: string | null;
};

export type PublicMatchStripMatch = import("@/lib/match-coverage").CoverageFields & {
  id: string;
  scheduled_date: string | null;
  kickoff_at?: string | null;
  matchdayNumber: number | null;
  status?: string | null;
  minute?: number | string | null;
  live_revision?: number;
  live_started_at?: string | null;
  live_base_minute?: number | string | null;
  is_clock_running?: boolean | null;
  home_score?: number | null;
  away_score?: number | null;
  homeTeam?: PublicMatchStripTeam | null;
  awayTeam?: PublicMatchStripTeam | null;
  broadcastChannel?: PublicMatchStripBroadcastChannel | null;
  match_press_links?: readonly PressLink[] | null;
  summary?: PublicMatchSummary | null;
};

const compactMonthNames = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
const accessibleMonthNames = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

function parseCivilDate(value?: string | null) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? "");
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const validationDate = new Date(Date.UTC(year, month - 1, day));
  if (
    validationDate.getUTCFullYear() !== year ||
    validationDate.getUTCMonth() !== month - 1 ||
    validationDate.getUTCDate() !== day
  ) {
    return null;
  }

  return { year, month, day };
}

function compactCivilDate(date: { month: number; day: number }) {
  return `${String(date.day).padStart(2, "0")} ${compactMonthNames[date.month - 1]}`;
}

function accessibleCivilDate(date: { year: number; month: number; day: number }) {
  return `${date.day} de ${accessibleMonthNames[date.month - 1]} de ${date.year}`;
}

function kickoffCivilDate(value?: string | null) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;

  const parts = new Intl.DateTimeFormat("en-CA", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Europe/Lisbon"
  }).formatToParts(date);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const day = Number(parts.find((part) => part.type === "day")?.value);

  return year && month && day ? { year, month, day } : null;
}

function miniCardSchedule(match: PublicMatchStripMatch) {
  const scheduledDate = parseCivilDate(match.scheduled_date);
  const kickoffTime = formatKickoffTime(match.kickoff_at);

  if (kickoffTime) {
    const civilDate = scheduledDate ?? kickoffCivilDate(match.kickoff_at);
    if (civilDate) {
      return {
        visual: `${compactCivilDate(civilDate)} \u00b7 ${kickoffTime}`,
        accessible: `${accessibleCivilDate(civilDate)}, às ${kickoffTime.replace(":", "h")}`,
        dateTime: match.kickoff_at ?? null
      };
    }
  }

  if (scheduledDate) {
    return {
      visual: `${compactCivilDate(scheduledDate)} \u00b7 A DEFINIR`,
      accessible: `${accessibleCivilDate(scheduledDate)}, hora por definir`,
      dateTime: match.scheduled_date
    };
  }

  return match.matchdayNumber !== null
    ? {
        visual: `J${match.matchdayNumber} \u00b7 A DEFINIR`,
        accessible: `Jornada ${match.matchdayNumber}, data e hora por definir`,
        dateTime: null
      }
    : {
        visual: "A DEFINIR",
        accessible: "Data e hora por definir",
        dateTime: null
      };
}

function toCardDisplayCase(value: string) {
  const lowerWords = new Set(["de", "da", "do", "das", "dos", "e"]);
  const source = value
    .trim()
    .replace(/\s+/g, " ")
    .replace(/\s*-\s*/g, "-");

  if (/^FC Porto$/i.test(source)) return "Porto";
  if (/^Vitória SC$/i.test(source)) return "Vitória SC";

  return source
    .split(" ")
    .map((word, wordIndex) => {
      if (!word) return word;

      return word
        .split("-")
        .map((part, partIndex) => {
          if (!part) return part;
          if (/^(?:AC|AS|AVS|FC|PSG|RB)$/.test(part)) return part;

          if (/^[A-Za-zÀ-ÿ]\.$/.test(part)) {
            const letter = part.slice(0, 1).toLocaleUpperCase("pt-PT");
            return `${letter}.`;
          }

          const normalized = part.toLocaleLowerCase("pt-PT");

          if ((wordIndex > 0 || partIndex > 0) && lowerWords.has(normalized)) {
            return normalized;
          }

          return normalized.slice(0, 1).toLocaleUpperCase("pt-PT") + normalized.slice(1);
        })
        .join("-");
    })
    .join(" ");
}

function cardDisplayTeamName(team?: PublicMatchStripTeam | null) {
  const candidates = [
    team?.public_name,
    team?.name,
    team?.short_name,
    team?.code
  ];

  for (const candidate of candidates) {
    const value = candidate?.trim();
    if (!value) continue;

    const normalized = toCardDisplayCase(value);
    if (normalized) return normalized;
  }

  return "—";
}

function TeamBadge({ team }: { team?: PublicMatchStripTeam | null }) {
  const label = getPublicTeamName(
    { name: team?.name, publicName: team?.public_name, shortName: team?.short_name, code: team?.code },
    "badge"
  );

  return (
    <PublicTeamBadge
      altLabel={getPublicTeamName(
        { name: team?.name, publicName: team?.public_name, shortName: team?.short_name, code: team?.code },
        "full"
      )}
      fallbackLabel={label}
      logoUrl={team?.logo_url}
      slug={team?.slug}
      variant="compact"
    />
  );
}

function LivePulseDots() {
  return (
    <span className={`${styles.livePulseDots} home-live-pulse-dots`} aria-hidden="true">
      <span />
      <span />
    </span>
  );
}

type PublicMatchStripVariant = "default" | "home" | "clean";
type PublicMatchStripCarouselLayout = "fixed" | "fluid-peek";

type PublicMatchStripCardStyle = CSSProperties & {
  "--public-match-home-backdrop-image": string;
  "--public-match-away-backdrop-image": string;
};

function matchBackdropImage(value?: string | null): string {
  const url = value?.trim();
  return url ? `url(${JSON.stringify(publicTeamBadgeAsset(url))})` : "none";
}

function MatchSummaryAction({ summary, label }: {
  summary: PublicMatchSummary;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const gesture = useRef<{ x: number; y: number } | "dragged" | null>(null);
  const close = useCallback(() => setOpen(false), []);

  return (
    <>
      <button
        aria-haspopup="dialog"
        aria-label={label}
        className={styles.summaryAction}
        onPointerDown={(event) => {
          gesture.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerMove={(event) => {
          const start = gesture.current;
          if (start && start !== "dragged" && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) {
            gesture.current = "dragged";
          }
        }}
        onPointerCancel={() => { gesture.current = "dragged"; }}
        onClick={(event) => {
          const dragged = gesture.current === "dragged";
          gesture.current = null;
          if (event.detail > 0 && dragged) return;
          event.currentTarget.focus({ preventScroll: true });
          setOpen(true);
        }}
        type="button"
      >
        <span className={styles.summaryLabel}>Resumo</span>
      </button>
      {open ? <PublicMatchSummaryDialog summary={summary} onClose={close} /> : null}
    </>
  );
}

type StripOptions = {
  coverRound?: RoundLink;
  leagueTab?: string;
  chronicleLinks?: Readonly<Record<string, string>>;
  coverageLinks?: Readonly<Record<string, string>>;
  competitionSlug?: string | null;
  currentMatchday?: boolean;
  carouselLayout?: PublicMatchStripCarouselLayout;
  variant?: PublicMatchStripVariant;
};

function CompactMatchCard({
  upcoming,
  league,
  match,
  chronicleHref,
  coverageHref,
  currentMatchday,
  interruptedAt,
  now,
  visualVariant
}: {
  match: CalendarMatch;
  chronicleHref?: string | null;
  league?:string;
  upcoming?:boolean;
  coverageHref?: string;
  currentMatchday?: boolean;
  interruptedAt?: number;
  now: Date;
  visualVariant: PublicMatchStripVariant;
}) {
  const presentation = getPublicMatchStripPresentation(match, interruptedAt == null ? now : new Date(interruptedAt));
  const kind = presentation.kind;
  const playing = kind === "live" || kind === "halftime";
  const confirmed = playing ? lastScoreConfirmation(interruptedAt) : null;
  const preview = upcoming && kind === "scheduled" && match.otherRound;
  const cardLink = visualVariant === "clean" && (playing || preview) && coverageHref;
  const showReports = kind === "finished" || !match.status;
  const splitFinal = currentMatchday && visualVariant === "clean" && kind === "finished" && Boolean(chronicleHref);
  // A página aberta pode ainda ter as ligações recebidas antes do apito.
  // O estado do próprio encontro decide, mesmo nos descontos.
  const conferences = match.coverage_override !== false && visualVariant === "clean" && conferencePhase(match.status)
    && match.match_press_links?.length ? match.match_press_links : null;
  const broadcastChannelName = match.broadcastChannel?.name?.trim();
  const schedule = miniCardSchedule(match);
  const homeTeamName = {
    name: match.homeTeam?.name,
    publicName: match.homeTeam?.public_name,
    shortName: match.homeTeam?.short_name,
    code: match.homeTeam?.code
  };
  const awayTeamName = {
    name: match.awayTeam?.name,
    publicName: match.awayTeam?.public_name,
    shortName: match.awayTeam?.short_name,
    code: match.awayTeam?.code
  };
  const homeFullName = getPublicTeamName(homeTeamName, "full");
  const awayFullName = getPublicTeamName(awayTeamName, "full");
  const homeCompactName = cardDisplayTeamName(match.homeTeam);
  const awayCompactName = cardDisplayTeamName(match.awayTeam);
  const activeScore = presentation.center.kind === "score"
    ? presentation.center.text
    : null;
  const finishedScoreText = presentation.finishedScore !== null
    ? `${presentation.finishedScore.left}–${presentation.finishedScore.right}`
    : null;
  const visualStyle: PublicMatchStripCardStyle | undefined = visualVariant === "home"
    ? {
        "--public-match-home-backdrop-image": matchBackdropImage(match.homeTeam?.logo_url),
        "--public-match-away-backdrop-image": matchBackdropImage(match.awayTeam?.logo_url)
      }
    : undefined;
  const scheduleContent = schedule.dateTime ? (
    <time className="public-matchday-mini-time" dateTime={schedule.dateTime} aria-label={schedule.accessible}>
      {schedule.visual}
    </time>
  ) : (
    <span className="public-matchday-mini-time" aria-label={schedule.accessible}>{schedule.visual}</span>
  );
  const scheduledDateTimeMatch = presentation.kind === "scheduled"
    ? /^(.*) · (\d{2}:\d{2})$/.exec(schedule.visual)
    : null;
  const scheduledCivilDate = parseCivilDate(match.scheduled_date)
    ?? kickoffCivilDate(match.kickoff_at);
  const todayCivilDate = kickoffCivilDate(now.toISOString());
  const scheduleIsToday = Boolean(
    scheduledCivilDate
      && todayCivilDate
      && scheduledCivilDate.year === todayCivilDate.year
      && scheduledCivilDate.month === todayCivilDate.month
      && scheduledCivilDate.day === todayCivilDate.day
  );
  const scheduleDateVisual = scheduledDateTimeMatch?.[1]
    ? scheduleIsToday
      ? "HOJE"
      : scheduledDateTimeMatch[1]
    : null;
  const scheduleTimeVisual = scheduledDateTimeMatch?.[2] ?? null;
  // In mixed strips the TV row must accommodate both Pré-jogo and the channel.
  const dateBesideTime = league && conferences && scheduledCivilDate && scheduleDateVisual
    ? scheduleIsToday
      ? "HOJE"
      : [scheduledCivilDate.day, scheduledCivilDate.month].map(n => String(n).padStart(2, "0")).join("/")
    : null;
  const hasScheduledHeaderTime = Boolean(
    visualVariant === "clean"
      && kind === "scheduled"
      && scheduleTimeVisual
  );
  const scheduleDateOnlyContent = scheduleDateVisual
    ? schedule.dateTime
      ? (
        <time className="public-matchday-mini-time" dateTime={schedule.dateTime} aria-label={schedule.accessible}>
          {scheduleDateVisual}
        </time>
      )
      : (
        <span className="public-matchday-mini-time" aria-label={schedule.accessible}>{scheduleDateVisual}</span>
      )
    : scheduleContent;
  const statusContent = presentation.status.kind === "live" ? (
    <span
      aria-label={`${presentation.statusLabel}${activeScore ? `. Resultado ${match.home_score} a ${match.away_score}` : ""}${presentation.status.minute !== null ? `. Minuto ${presentation.status.minute}` : ""}`}
      className={styles.liveStatus}
    >
      {activeScore ? (
        <strong aria-hidden="true" className={styles.statusScore}>{activeScore}</strong>
      ) : null}
      {presentation.status.minute !== null ? (
        <span aria-hidden="true" className="public-matchday-live-minute">
          {presentation.status.minute}
          <span className={`${styles.livePrime} home-live-minute-prime home-live-minute-prime-active`}>{"'"}</span>
        </span>
      ) : null}
      <LivePulseDots />
    </span>
  ) : presentation.kind === "halftime" ? (
    <span
      aria-label={`${presentation.statusLabel}${activeScore ? `. Resultado ${match.home_score} a ${match.away_score}` : ""}`}
      className={styles.halftimeStatus}
    >
      {activeScore ? (
        <strong aria-hidden="true" className={styles.statusScore}>{activeScore}</strong>
      ) : null}
      <span aria-hidden="true" className={`${styles.stateLabel} public-matchday-live-minute`}>
        {presentation.statusLabel}
      </span>
    </span>
  ) : presentation.status.kind === "label" ? (
    <span className={styles.stateLabel}>{presentation.status.label}</span>
  ) : scheduleContent;
  const livePhase = kind === "live" ? getPublicMatchStripLivePhase(match) : null;
  const cleanStateLabel = livePhase
    ? livePhase.toUpperCase()
    : kind === "halftime"
      ? "INTERVALO"
      : kind === "postponed"
        ? "ADIADO"
        : kind === "cancelled" ? "CANCELADO" : null;
  const cleanStateLabelClass = kind === "live"
    ? styles.cleanStateBadgeLive
    : kind === "halftime"
      ? styles.cleanStateBadgeHalftime
      : styles.cleanStateBadgePostponed;
  // A base identifica a parte. No intervalo o relógio já parou.
  const phaseOnly = match.minute == null && !match.is_clock_running;
  const cleanMinute = !phaseOnly && presentation.status.kind === "live"
    ? presentation.status.minute
    : null;
  const cleanHeaderLead = cleanMinute !== null ? `${cleanMinute}'` : null;
  const cleanScheduledHeader = hasScheduledHeaderTime ? (
    <span className={styles.cleanScheduleHeader}>
      {scheduleDateOnlyContent}
      <span className={styles.cleanScheduleSeparator} aria-hidden="true">·</span>
      <span className={styles.cleanScheduleTime} aria-hidden="true">
        {scheduleTimeVisual}
      </span>
    </span>
  ) : scheduleContent;
  const cleanHeaderContent = league ? (
    <span className={styles.mixedStatus} data-with-date={dateBesideTime ? true : undefined}>
      <strong title={league}>{dateBesideTime ? league.replace(" · J"," J") : league}</strong>
      <span>{confirmed ? "ÀS "+confirmed : kind === "scheduled" && scheduleTimeVisual
        ? <time aria-label={schedule.accessible} dateTime={match.kickoff_at ?? undefined}>
            {dateBesideTime && <span className={styles.mixedDate}>{dateBesideTime}</span>}{scheduleTimeVisual}
          </time>
        : cleanHeaderLead ?? (kind==="finished" ? "FINAL" : kind==="halftime" ? "INT." : kind==="live" ? "DIRETO" : presentation.statusLabel.toUpperCase())}</span>
    </span>
  ) : confirmed ? (
    <strong className={styles.interrupted} title={`Atualização interrompida. Resultado confirmado às ${confirmed}`}>
      ÀS {confirmed}
    </strong>
  ) : kind === "finished" ? (
    <span className="public-matchday-mini-time" aria-label="Finalizado">FINAL</span>
  ) : cleanStateLabel ? (
    <span
      aria-label={kind === "live"
        ? `${cleanMinute !== null ? `Minuto ${cleanMinute}. ` : ""}${livePhase}`
        : kind === "halftime"
          ? "Intervalo"
          : presentation.statusLabel}
      className={styles.cleanStatusLine}
    >
      {cleanHeaderLead ? (
        <strong className={styles.cleanStatusLead} aria-hidden="true">
          {cleanHeaderLead}
        </strong>
      ) : null}
      <span
        aria-hidden="true"
        className={`${styles.cleanStateBadge} ${cleanStateLabelClass}`}
      >
        {cleanStateLabel}
      </span>
    </span>
  ) : cleanScheduledHeader;
  const cleanTeamScores = visualVariant === "clean"
    ? presentation.finishedScore ?? (activeScore
      ? { left: String(match.home_score), right: String(match.away_score) }
      : null)
    : null;
  const hasCleanBroadcast = Boolean(
    (kind === "live" || kind === "halftime")
      && presentation.showChannel
      && broadcastChannelName
  );

  return (
    <article
      className={`${styles.card} public-matchday-mini-card public-matchday-mini-card-${kind}`}
      id={"jogo-" + match.id}
      data-live-focus={kind === "live" || kind === "halftime" ? "true" : undefined}
      data-public-match-card
      data-upcoming-focus={upcoming && kind === "scheduled" || undefined}
      data-other-competition={match.announcement?.competition}
      data-interrupted={confirmed ? "true" : undefined}
      data-split-final={splitFinal || undefined}
      data-has-team-scores={cleanTeamScores ? "true" : undefined}
      data-visual-variant={visualVariant}
      style={visualStyle}
    >
      <span className={`${styles.team} public-matchday-mini-team`}>
        <TeamBadge team={match.homeTeam} />
      </span>
      <span className={`${styles.team} public-matchday-mini-team`}>
        <TeamBadge team={match.awayTeam} />
      </span>
      <span className={styles.teamNames} data-public-match-team-names="coordinated">
        <span className={styles.teamName} title={homeFullName}>{homeCompactName}</span>
        <span
          className={styles.teamName}
          data-public-match-away-name
          title={awayFullName}
        >
          {awayCompactName}
        </span>
      </span>
      {cleanTeamScores ? (
        <>
          <strong
            aria-label={`${homeFullName}: ${cleanTeamScores.left}`}
            className={styles.cleanTeamScore}
            data-public-match-team-score="home"
          >
            {cleanTeamScores.left}
          </strong>
          <strong
            aria-label={`${awayFullName}: ${cleanTeamScores.right}`}
            className={styles.cleanTeamScore}
            data-public-match-team-score="away"
          >
            {cleanTeamScores.right}
          </strong>
        </>
      ) : null}
      {presentation.center.kind === "placeholder" && visualVariant !== "home" ? (
        <span aria-label={presentation.statusLabel} className={styles.center}>
          <strong aria-hidden="true" className={`${styles.score} ${styles.scheduledSeparator}`}>
            {presentation.center.text}
          </strong>
        </span>
      ) : null}
      <span
        className={`${styles.status} public-matchday-mini-status`}
        data-public-match-schedule={visualVariant === "clean" ? "true" : undefined}
      >
        {visualVariant === "clean" ? (
          cleanHeaderContent
        ) : confirmed ? (
          <strong className={styles.interrupted}>{activeScore} · Às {confirmed}</strong>
        ) : presentation.kind === "finished" ? (
          <span
            aria-label={finishedScoreText
              ? `Finalizado. Resultado ${presentation.finishedScore?.left} a ${presentation.finishedScore?.right}`
              : "Finalizado"}
            className={styles.finishedMeta}
            data-public-match-meta
          >
            {finishedScoreText ? (
              <strong aria-hidden="true" className={styles.finishedScore}>
                {finishedScoreText}
              </strong>
            ) : null}
          </span>
        ) : (
          <PublicMatchMeta
            channelLogoUrl={presentation.showChannel ? match.broadcastChannel?.logo_url : null}
            channelName={presentation.showChannel ? broadcastChannelName : null}
            dateTime={statusContent}
          />
        )}
      </span>
      {visualVariant === "clean" && kind !== "finished" ? (
        <span className={styles.broadcast} data-public-match-broadcast>
          {league && !dateBesideTime && kind === "scheduled" && scheduleTimeVisual && scheduleDateVisual &&
            <span className={styles.mixedDate}>{scheduleDateVisual}</span>}
          {kind === "postponed" ? (
            <span className={styles.cleanScheduledTime}>Nova data por definir</span>
          ) : kind === "scheduled" ? (
            <PublicMatchMeta
              channelLogoUrl={presentation.showChannel ? match.broadcastChannel?.logo_url : null}
              channelName={presentation.showChannel ? broadcastChannelName : null}
              dateTime={<span aria-hidden="true" />}
              variant="compact"
            />
          ) : (
            <>
              {hasCleanBroadcast ? (
                <PublicMatchMeta
                  channelLogoUrl={match.broadcastChannel?.logo_url}
                  channelName={broadcastChannelName}
                  dateTime={<span aria-hidden="true" />}
                  variant="compact"
                />
              ) : null}
            </>
          )}
        </span>
      ) : null}
      {cardLink ? (
        <a data-coverage-link className={styles.coverageLink} href={cardLink}
          aria-label={preview
            ? `Ver ${homeFullName} – ${awayFullName} na ${preview.number}.ª jornada da ${league}`
            : `Acompanhar ${homeFullName} – ${awayFullName}`} />
      ) : null}
      {conferences ? (
        <MatchConference links={conferences} home={homeCompactName} away={awayCompactName} />
      ) : null}
      {showReports && match.summary ? (
        <MatchSummaryAction
          label={`Ver resumo de ${homeFullName} – ${awayFullName}`}
          summary={match.summary}
        />
      ) : null}
      {showReports && chronicleHref ? (
        <a
          aria-label={`Ler crónica de ${homeFullName} – ${awayFullName}`}
          className={styles.chronicleAction}
          href={chronicleHref}
        >
          <span>Crónica</span>
        </a>
      ) : null}
    </article>
  );
}

// Standalone strips (articles and home) still own a single local clock.
export default function PublicMatchStrip({ matches, initialNowMs, ...options }: StripOptions & {
  initialNowMs?: number;
  matches?: PublicMatchStripMatch[];
}) {
  const panel = <MatchStripPanel {...options} />;
  return matches
    ? <PublicMatchStripProvider initialNowMs={initialNowMs} matches={matches}>{panel}</PublicMatchStripProvider>
    : panel;
}

function MatchStripPanel({
  coverRound,
  leagueTab,
  competitionSlug,
  chronicleLinks,
  coverageLinks,
  currentMatchday,
  carouselLayout = "fixed",
  variant = "clean"
}: StripOptions) {
  const snapshot = useMatchStripSnapshot();
  if (!snapshot) return null;
  const { nowMs } = snapshot;
  const board = coverRound && coverBoard(snapshot.calendar,coverRound,nowMs);
  const currentMatches = board?.cards ?? (leagueTab ? withAnnouncements(snapshot.currentMatches,
    snapshot.calendar.filter(m => m.announcement?.leagues.includes(leagueTab))) : snapshot.currentMatches);
  const competitionTheme = getPublicMatchStripTheme(competitionSlug);
  const now = new Date(nowMs);

  if (currentMatches.length === 0) {
    return null;
  }

  return (
    <section
      className={`${styles.panel} public-matchday-panel public-matchday-scoreboard-panel`}
      style={board && (board.mixed || board.round !== coverRound)
        ? { "--cover-cards": Math.max(board.mixed ? 1 : 4, currentMatches.length) } as CSSProperties
        : undefined}
      data-competition-theme={competitionTheme ?? undefined}
      data-carousel-layout={variant === "clean" ? carouselLayout : undefined}
      data-visual-variant={variant}
      aria-label="Visão rápida dos jogos"
    >
      <div className={`${styles.shell} public-matchday-strip-shell`}>
        {variant === "clean" ? (
          <PublicMatchStripCarousel key={currentMatches[0]?.matchdayNumber} layout={carouselLayout}>
            {currentMatches.map((match) => (
              <CompactMatchCard
                chronicleHref={chronicleLinks?.[match.id] ?? match.chronicleHref}
                interruptedAt={snapshot.interruptedAt?.[match.id]}
                key={match.id}
                match={match}
                now={now}
                currentMatchday={currentMatchday || !!match.announcement}
                upcoming={board?.mixed && board.upcoming.has(match.id)}
                league={match.announcement?.competition ?? (board?.mixed && coverRound
                  ? match.otherRound?.slug === coverRound.slug
                    ? coverLeagues.get(coverRound.slug) + " · J" + match.otherRound.number
                    : coverLeagues.get((match.otherRound ?? coverRound).slug)
                  : undefined)}
                coverageHref={(match.status === "scheduled" && match.otherRound ? undefined : coverageLinks?.[match.id])
                  ?? (match.otherRound && match.otherRound.href+"#jogo-"+match.id)}
                visualVariant={variant}
              />
            ))}
          </PublicMatchStripCarousel>
        ) : (
          <div
            className={`${styles.row} public-matchday-strip`}
            data-matchday-strip
            style={{ "--public-match-strip-columns": currentMatches.length } as CSSProperties}
          >
            {currentMatches.map((match) => (
              <CompactMatchCard
                chronicleHref={chronicleLinks?.[match.id] ?? match.chronicleHref}
                interruptedAt={snapshot.interruptedAt?.[match.id]}
                key={match.id}
                match={match}
                now={now}
                visualVariant={variant}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
