"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import type { CoverFixture } from "@/lib/public-cover";
import { coverHour, coverSignal } from "@/lib/public-cover-signal";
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

function CountryLink({ games, more = false }: { games: CoverFixture[]; more?: boolean }) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [opened, setOpened] = useState(false);
  const countries = [...new Set(games.map(game => game.country))];
  const title = more ? "Outros países" : countries[0];
  const tip = more ? countries.join(" · ") : games.map(fixtureLabel).join(" / ");
  if (!more && games.length === 1) {
    return <a className={styles.link} href={games[0].href} title={tip} aria-label={title + " · " + tip}>{title}</a>;
  }
  return (
    <div className={styles.group}>
      <button type="button" className={styles.link} data-more={more || undefined} aria-haspopup="dialog"
        title={tip} aria-label={more ? "Mais " + countries.length + (countries.length === 1 ? " país" : " países") : title + " · " + games.length + " jogos"}
        onClick={() => { setOpened(true); dialog.current?.showModal(); }}>
        {more ? "+" + countries.length : title}
      </button>
      <dialog ref={dialog} className={styles.dialog} aria-labelledby={titleId} onClose={() => setOpened(false)}>
        <button type="button" className={styles.close} onClick={() => dialog.current?.close()}>Fechar</button>
        <strong id={titleId}>{title}</strong>
        {opened && games.map(match => (
          <a key={match.country+match.id} href={match.href} onClick={() => dialog.current?.close()}>
            <small>{more && match.country + " · "}{match.league}</small>
            {fixtureLabel(match)}
          </a>
        ))}
      </dialog>
    </div>
  );
}

export default function PublicCoverSignal({ matches, nowMs, children, highlights = true }: {
  matches: readonly CoverFixture[]; nowMs: number; children: ReactNode; highlights?: boolean;
}) {
  const { period, games, caption, weekday, firstHour, severalHours, date } = coverSignal(matches, nowMs);
  // Both countries can lead to the same card. The live counter counts the game just once.
  const entries = games.flatMap(game => game.countries?.map(country => ({...game, country})) ?? [game]);
  const countries = [...new Set(entries.map(match => match.country))];
  const shown = countries.slice(0, period === "live" && countries.length === 3 ? 3 : 2);
  const rest = entries.filter(game => !shown.includes(game.country));

  return (
    <header className={styles.header} aria-label="Topo do Jornada.pt">
      <div className={styles.signal} data-period={period}>
        <div className={styles.caption}>
          <SignalIcon period={period} />
          <span>{weekday && <span className={styles.weekday}>{weekday}, </span>}{caption}</span>
          {firstHour && (
            <span className={styles.slot}>
              {severalHours && <span>a partir das </span>}
              <time dateTime={firstHour}>{firstHour}</time>
            </span>
          )}
        </div>
        <div className={styles.countries}>
          {shown.map(country => <CountryLink key={country} games={entries.filter(game => game.country === country)} />)}
          {rest.length > 0 && <CountryLink more games={rest} />}
          {period === "editorial" && (
            <a className={styles.link} href={highlights ? "#destaques-na-hora" : "#classificacao"}>
              {highlights ? "Destaques na hora" : "Classificação"}
            </a>
          )}
        </div>
      </div>
      {children}
      <time className={styles.date} dateTime={date.iso}><span>{date.title}</span>{date.detail}</time>
    </header>
  );
}
