"use client";

import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";

import {
  publicCompetitionCountry,
  resolveActivePublicCompetition,
  resolvePublicCompetitionLogoPresentation
} from "@/lib/public-competition-navigation";
import type { PublicCompetitionMenuItem } from "@/lib/public-competition-menu";

import styles from "./PublicCompetitionNavigation.module.css";

type PublicCompetitionNavigationProps = {
  competitions: PublicCompetitionMenuItem[];
  activeCompetitionSlug?: string | null;
  classificationHref?: string | null;
  showMessageTicker?: boolean;
  showCompetitionEmblem?: boolean;
  competitionIdentity?: ReactNode;
};

function isCurrentClassificationHash(href: string | null | undefined) {
  if (!href || typeof window === "undefined") {
    return false;
  }

  const target = new URL(href, window.location.href);
  return (
    target.pathname === window.location.pathname &&
    target.search === window.location.search &&
    target.hash === "#classificacao" &&
    window.location.hash === target.hash
  );
}

function searchText(value: string) {
  return value
    .toLocaleLowerCase("pt-PT")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function LeagueSelector({
  competitions,
  activeCompetition
}: {
  competitions: PublicCompetitionMenuItem[];
  activeCompetition: PublicCompetitionMenuItem | null;
}) {
  const panelId = useId();
  const selector = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const searchable = competitions.length > 6;
  const label = activeCompetition?.label ?? "Ligas";
  const term = searchable ? searchText(query) : "";
  const options = competitions
    .map((competition) => ({ ...competition, country: publicCompetitionCountry(competition.slug) }))
    .filter(({ label, country }) => !term || searchText(`${label} ${country ?? ""}`).includes(term));

  let heading = "Escolher liga";
  if (searchable) {
    heading = `${competitions.length} ligas`;
    if (term) heading = options.length === 1 ? "1 resultado" : `${options.length} resultados`;
  }

  useEffect(() => {
    if (!open) return;
    const container = panel.current;
    const target = container?.querySelector<HTMLElement>('input, a[aria-current="page"]')
      ?? container?.querySelector("a");
    target?.focus({ preventScroll: true });

    const closeOutside = (event: Event) => {
      if (event.target instanceof Node && !selector.current?.contains(event.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
    };
  }, [open]);

  function show() {
    setQuery("");
    setOpen(true);
  }

  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.nativeEvent.isComposing) return;
    const { key, target } = event;
    if (key === "Escape" && open) {
      event.preventDefault();
      close();
      return;
    }
    const arrows = key === "ArrowDown" || key === "ArrowUp";
    if (!open) {
      if (arrows) {
        event.preventDefault();
        show();
      }
      return;
    }

    const links = Array.from(panel.current?.querySelectorAll("a") ?? []);
    if (key === "Enter" && target instanceof HTMLInputElement) {
      event.preventDefault();
      links[0]?.click();
      return;
    }
    const index = links.findIndex((link) => link === target);
    if (index >= 0 && (key === "Home" || key === "End")) {
      event.preventDefault();
      links[key === "Home" ? 0 : links.length - 1].focus();
    } else if (arrows && links.length) {
      event.preventDefault();
      if (key === "ArrowDown") links[(index + 1) % links.length].focus();
      else if (index === 0 && searchable) panel.current?.querySelector("input")?.focus();
      else links[index > 0 ? index - 1 : links.length - 1].focus();
    }
  }

  return (
    <div className={styles.selector} ref={selector} onKeyDown={handleKey}>
      <button
        type="button"
        ref={trigger}
        className={styles.trigger}
        aria-controls={panelId}
        aria-expanded={open}
        aria-label={`${label} · Escolher liga`}
        onClick={open ? close : show}
      >
        <span className={styles.triggerLabel}>{label}</span>
        <svg aria-hidden="true" viewBox="0 0 13 8" fill="none" stroke="currentColor"
          strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M1 1.4 6.5 6.5 12 1.4" />
        </svg>
      </button>
      <div
        ref={panel}
        id={panelId}
        className={styles.competitionGroup}
        data-searchable={searchable}
        role="group"
        aria-label="Competições"
        hidden={!open}
      >
        <div className={styles.tools}>
          <span aria-live="polite">{heading}</span>
          <button type="button" className={styles.close} aria-label="Fechar lista de ligas" onClick={close}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
              <path d="M5 5L19 19M19 5L5 19" />
            </svg>
          </button>
        </div>
        {searchable ? (
          <label className={styles.search}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <circle cx="10" cy="10" r="7" />
              <path d="M15 15L22 22" />
            </svg>
            <input
              type="search"
              aria-label="Procurar liga ou país"
              placeholder="Procurar liga ou país"
              autoComplete="off"
              spellCheck={false}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
        ) : null}
        <div className={styles.options}>
          {options.map((competition) => (
            <Link
              className={`${styles.link} ${styles.competitionLink}`}
              aria-current={competition.slug === activeCompetition?.slug ? "page" : undefined}
              href={competition.href}
              prefetch={false}
              key={competition.slug}
              onClick={close}
            >
              <span className={styles.tick} aria-hidden="true">
                {competition.slug === activeCompetition?.slug ? (
                  <svg viewBox="0 0 18 16" fill="none" stroke="currentColor" strokeWidth="2.3">
                    <path d="M1 8L6.5 13.5L17 2" />
                  </svg>
                ) : null}
              </span>
              {competition.label}
              {competition.country ? <span className={styles.country}>{competition.country}</span> : null}
            </Link>
          ))}
        </div>
        {!options.length ? <p role="status">Nenhuma liga encontrada.</p> : null}
      </div>
    </div>
  );
}

export default function PublicCompetitionNavigation({
  competitions,
  activeCompetitionSlug,
  classificationHref,
  showMessageTicker = true,
  showCompetitionEmblem = true,
  competitionIdentity
}: PublicCompetitionNavigationProps) {
  const [classificationHashIsActive, setClassificationHashIsActive] = useState(false);

  useEffect(() => {
    const syncClassificationHash = () => {
      setClassificationHashIsActive(isCurrentClassificationHash(classificationHref));
    };

    syncClassificationHash();
    window.addEventListener("hashchange", syncClassificationHash);
    window.addEventListener("popstate", syncClassificationHash);

    return () => {
      window.removeEventListener("hashchange", syncClassificationHash);
      window.removeEventListener("popstate", syncClassificationHash);
    };
  }, [classificationHref]);

  const activeCompetition = resolveActivePublicCompetition(
    competitions,
    activeCompetitionSlug
  );
  const activeCompetitionLogo =
    resolvePublicCompetitionLogoPresentation(activeCompetition);

  return (
    <nav
      aria-label="Navegação pública"
      className={styles.navigation}
      data-message-ticker={showMessageTicker ? "true" : "false"}
    >
      {competitions.length > 0 ? (
        <LeagueSelector competitions={competitions} activeCompetition={activeCompetition} />
      ) : null}
      {showMessageTicker ? (
        <>
          {/* JORNADA-LED-TICKER-INICIO */}
          <div
            aria-label={"Toda a informa\u00e7\u00e3o. Qualquer competi\u00e7\u00e3o. Qualquer momento."}
            className={styles.messageTicker}
            role="note"
          >
            <div aria-hidden="true" className={styles.messageViewport}>
              <div className={styles.messageTrack}>
                <span className={styles.messageText}>
                  {"TODA A INFORMA\u00c7\u00c3O. QUALQUER COMPETI\u00c7\u00c3O. QUALQUER MOMENTO."}
                </span>
                <span className={styles.messageText}>
                  {"TODA A INFORMA\u00c7\u00c3O. QUALQUER COMPETI\u00c7\u00c3O. QUALQUER MOMENTO."}
                </span>
              </div>
            </div>
          </div>
          {/* JORNADA-LED-TICKER-FIM */}
        </>
      ) : null}
      {competitionIdentity}
      {classificationHref && activeCompetition ? (
        <Link
          aria-current={classificationHashIsActive ? "page" : undefined}
          aria-label={`Classificação da ${activeCompetition.label}`}
          className={`${styles.link} ${styles.classificationLink}`}
          href={classificationHref}
          prefetch={false}
        >
          {showCompetitionEmblem && activeCompetitionLogo ? (
            <img
              alt=""
              aria-hidden="true"
              className={styles.competitionEmblem}
              data-variant={activeCompetitionLogo.variant}
              decoding="async"
              height={activeCompetitionLogo.intrinsicHeight}
              key={activeCompetitionLogo.logoUrl}
              onError={(event) => {
                event.currentTarget.hidden = true;
              }}
              src={activeCompetitionLogo.logoUrl}
              width={activeCompetitionLogo.intrinsicWidth}
            />
          ) : null}
          <span>Classificação</span>
        </Link>
      ) : null}
    </nav>
  );
}
