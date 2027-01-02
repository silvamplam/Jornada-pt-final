"use client";

import { OPENING_HIGHLIGHTS_TITLE } from "@/lib/public-opening-highlights";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { CoverFixture } from "@/lib/public-cover";
import { coverHour, coverSignal, lisbonDay } from "@/lib/public-cover-signal";
import { agendaGames, agendaGroups, agendaLabel, type AgendaScope } from "@/lib/public-cover-agenda";
import { getPublicMatchStripPresentation } from "@/lib/public-match-strip-presentation";
import styles from "./PublicCoverSignal.module.css";

function SignalIcon({ period }: { period: string }) {
  if (period === "editorial") return null;
  const live = period === "live";
  return (
    <svg aria-hidden="true" className={styles.icon} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeLinecap="round" strokeLinejoin="round" strokeWidth={period === "later" ? 1.55 : 1.65}>
      {period === "later" ? (
        <><circle cx="12" cy="12" r="9.35"/><path d="M12 5.85V12L16.5 14.4"/></>
      ) : (
        <>
          <circle cx="12" cy="12" r={live ? 2.45 : 2.85} fill={live ? "currentColor" : "#ffcb6b"} stroke="none"/>
          <path stroke={live ? "currentColor" : "#abbfd0"} d="M7.9 7.6a6.05 6.05 0 0 0 0 8.8m8.2-8.8a6.05 6.05 0 0 1 0 8.8"/>
          <path stroke={live ? "currentColor" : "#7998b5"} d="M5 4.6a10.1 10.1 0 0 0 0 14.8M19 4.6a10.1 10.1 0 0 1 0 14.8"/>
        </>
      )}
    </svg>
  );
}

function fixtureLabel(match: CoverFixture) {
  const live = match.status === "live" || match.status === "halftime";
  const score = live && match.home_score != null && match.away_score != null
    ? match.home_score + "–" + match.away_score : "–";
  return [live ? "" : coverHour(match), match.home, score, match.away].filter(Boolean).join(" ");
}

function countLabel(count: number) {
  return count + (count === 1 ? " jogo" : " jogos");
}

export function CoverAgenda({ games, allGames=games, shown, initial, title, nowMs, onClose }: {
  games: CoverFixture[]; allGames?: CoverFixture[]; shown: string[]; initial: AgendaScope;
  title: string; nowMs: number; onClose: () => void;
}) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [scope, setScope] = useState(initial);
  const [byTime, setByTime] = useState(false);

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    if (!allGames.length) dialog.current?.close();
  }, [allGames.length]);
  // The live snapshot can change the set of countries while the dialog is open.
  const selected = agendaGames(games, scope, shown);
  const all = scope === "all" || !selected.length;
  const rows = all ? agendaGames(allGames, "all", shown) : selected;
  const groups = agendaGroups(rows);
  const several = groups.length > 1;
  const sortable = several || groups[0]?.leagues.length > 1;
  const timeline = byTime && sortable;
  const competitions = rows.some(game => game.leagues?.length);
  const labelOrder = !several ? "Por liga" : competitions ? "Por competição" : "Por país e liga";
  const name = !rows.length ? "Sem jogos" : all ? title : !several ? groups[0].label
    : competitions ? "Outras competições" : "Outros países";
  const close = () => dialog.current?.close();
  const sort = (time: boolean) => {
    setByTime(time);
    if (list.current) list.current.scrollTop = 0;
  };
  const now = new Date(nowMs);
  function fixture(match: CoverFixture) {
    const { center, status, kind, finishedScore } = getPublicMatchStripPresentation(match, now);
    const live = kind === "live" || kind === "halftime";
    const score = finishedScore ? finishedScore.left+"–"+finishedScore.right
      : center.kind === "score" ? center.text : "";
    const hour = coverHour(match);
    const clock = status.kind === "live" ? (status.minute == null ? "Direto" : status.minute + "′")
      : kind === "halftime" ? "Int." : kind === "finished" ? "Final" : hour || "A definir";
    return (
      <a key={match.id} href={match.href} onClick={close} className={styles.fixture}
        data-time={timeline || undefined} data-live={live || undefined}>
        <span>{match.home} {score ? <b>{score}</b> : "–"} {match.away}</span>
        {live || kind === "finished" || !hour ? <span className={styles.clock} aria-label={status.kind === "label" ? status.label : undefined}>{clock}</span>
          : <time className={styles.clock} dateTime={hour}>{hour}</time>}
        {timeline && <small>{!match.leagues?.length && <>{match.country}<span> · </span></>}<span>{match.league}</span></small>}
      </a>
    );
  }
  return (
    <dialog ref={dialog} className={styles.dialog} aria-labelledby={titleId} onClose={onClose}
      onClick={event => {
        if (event.target !== event.currentTarget) return;
        const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
        if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) close();
      }}>
      <div className={styles.heading}>
        <h2 tabIndex={-1} ref={heading} id={titleId}>{name}</h2>
        <button type="button" className={styles.close} onClick={close} aria-label="Fechar">
          <span>Fechar</span><svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M2 2l12 12M14 2 2 14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
          </svg>
        </button>
      </div>
      {sortable && <div className={styles.sort}>
        <div role="group" aria-label="Organizar os jogos">
          <button type="button" aria-pressed={!timeline} onClick={() => sort(false)}>
            {labelOrder}
          </button>
          <button type="button" aria-pressed={timeline} onClick={() => sort(true)}>Por hora</button>
        </div>
        <span aria-live="polite">{countLabel(rows.length)}</span>
      </div>}
      <div ref={list} className={styles.list} role="region" aria-label="Jogos" tabIndex={0}>
        {timeline ? rows.map(fixture) : groups.map(({ label, leagues, count }) => (
          <section key={label} aria-label={label}>
            {several && <h3>
              <span>{label}{leagues.length === 1 && label !== leagues[0][0] && <small> · {leagues[0][0]}</small>}</span>
              <span>{countLabel(count)}</span>
            </h3>}
            {leagues.map(([league, fixtures]) => (
              <div key={league}>
                {(!several || leagues.length > 1) && <h4>
                  {league === name ? countLabel(fixtures.length) : <>{league}<span>{countLabel(fixtures.length)}</span></>}
                </h4>}
                {fixtures.map(fixture)}
              </div>
            ))}
          </section>
        ))}
      </div>
      <div className={styles.foot}>
        <span>Hora de Lisboa</span>
        {!all && <button type="button" onClick={() => {
          setScope("all");
          if (list.current) list.current.scrollTop = 0;
          heading.current?.focus({ preventScroll: true });
        }}>Todos os jogos <span aria-hidden="true">→</span></button>}
      </div>
    </dialog>
  );
}

export default function PublicCoverSignal({ matches, nowMs, children, highlights = true }: {
  matches: readonly CoverFixture[]; nowMs: number; children: ReactNode; highlights?: boolean;
}) {
  const { period, games: signalGames, caption, weekday, firstHour, severalHours, date } = coverSignal(matches, nowMs);
  const [scope, setScope] = useState<AgendaScope | null>(null);
  // Scheduled fixtures are already sorted by the header's Lisbon day.
  const games = period === "live" ? agendaGames(signalGames, "all", []) : signalGames;
  const labels = [...new Set(games.map(agendaLabel))];
  const competitions = new Set(games.filter(game => game.leagues?.length).map(agendaLabel));
  const shown = labels.slice(0, period === "live" && labels.length === 3 && !competitions.size ? 3 : 2);
  const rest = labels.slice(shown.length);
  const moreText = rest.some(name => competitions.has(name))
    ? (rest.length === 1 ? " competição" : " competições") : (rest.length === 1 ? " país" : " países");
  // Country shortcuts refer to the current signal. “Todos os jogos” includes
  // earlier results and later starts on the same day as that signal.
  const allGames = scope && (period === "live" || period === "today")
    ? matches.filter(game=>{
        if (game.status === "live" || game.status === "halftime") return games.includes(game);
        const t = Date.parse(game.kickoff_at ?? "");
        if (!Number.isFinite(t)) return !game.kickoff_at && game.scheduled_date === date.iso && game.status === "scheduled";
        return lisbonDay.format(t) === date.iso && (game.status === "finished" ? t <= nowMs
          : (!game.status || game.status === "scheduled") && t >= nowMs-10*60000);
      }) : games;
  const title = period === "today" || period === "live" ? "Jogos de hoje"
    : caption === "Amanhã" ? "Jogos de amanhã" : "Jogos de " + caption;
  const label = <>
    <SignalIcon period={period} />
    <span>{weekday && <span className={styles.weekday}>{weekday}, </span>}{caption}</span>
    {firstHour && (
      <span className={styles.slot}>
        {severalHours && <span>a partir das </span>}
        <time dateTime={firstHour}>{firstHour}</time>
      </span>
    )}
  </>;

  return (
    <header className={styles.header} aria-label="Topo do Jornada.pt">
      <div className={styles.signal} data-period={period}>
        {games.length ? <button className={styles.caption} type="button" aria-haspopup="dialog"
          aria-label={caption + (firstHour ? " · " + firstHour : "") + " · Todos os jogos"}
          onClick={() => setScope("all")}>{label}</button> : <div className={styles.caption}>{label}</div>}
        <div className={styles.countries} data-competitions={shown.some(name => competitions.has(name)) || undefined}>
          {shown.map(name => {
            const local = games.filter(game => agendaLabel(game) === name);
            const tip = local.map(fixtureLabel).join(" / ");
            if (local.length === 1) {
              return <a key={name} className={styles.link} href={local[0].href} title={tip}
                aria-label={name + " · " + tip}>{name}</a>;
            }
            return <button key={name} type="button" className={styles.link} aria-haspopup="dialog"
              title={tip} aria-label={name + " · " + countLabel(local.length)}
              onClick={() => setScope({ label: name })}>{name}</button>;
          })}
          {rest.length > 0 && <button type="button" className={styles.link} data-more aria-haspopup="dialog"
            title={rest.join(" · ")} aria-label={"Mais " + rest.length + moreText}
            onClick={() => setScope("more")}>+{rest.length}</button>}
          {period === "editorial" && (
            <a className={styles.link} href={highlights ? "#destaques-na-hora" : "#classificacao"}>
              {highlights ? OPENING_HIGHLIGHTS_TITLE : "Classificação"}
            </a>
          )}
        </div>
      </div>
      {children}
      <time className={styles.date} dateTime={date.iso}><span>{date.title}</span>{date.detail}</time>
      {scope && <CoverAgenda games={games} allGames={allGames} shown={shown} initial={scope} title={title} nowMs={nowMs}
        onClose={() => setScope(null)} />}
    </header>
  );
}
