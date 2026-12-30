"use client";

import { useEffect, useId, useRef, useState } from "react";
import { conferenceChoices, type PressLink } from "@/lib/match-press-links";
import styles from "./MatchConference.module.css";

type Props = { textLabel?: boolean; links: readonly PressLink[]; home: string; away: string };

export default function MatchConference({ links, home, away, textLabel }: Props) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const choices = conferenceChoices(links, home, away);
  useEffect(() => {
    if (!open) return;
    const close = () => dialog.current?.close();
    window.addEventListener("resize", close);
    return () => window.removeEventListener("resize", close);
  }, [open]);
  if (!choices.length) return null;
  const trigger = textLabel ? <span data-press-label>Pré-jogo</span> : (
    <svg aria-hidden="true" focusable="false" width="19" height="19" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
      <rect x="8.5" y="2.65" width="7" height="11.9" rx="3.5" />
      <path d="M5.35 10.8v.4a6.65 6.65 0 0 0 13.3 0v-.4M12 17.85v3.35M8.6 21.2h6.8" />
    </svg>
  );
  if (choices.length === 1) {
    const label = "Ler a conferência de imprensa de " + choices[0].coach;
    return (
      <a className={styles.trigger} data-public-conference="single" href={choices[0].href}
        title={label} aria-label={label + " (abre num novo separador)"} target="_blank" rel="noopener">
        {trigger}
      </a>
    );
  }

  function show(button: HTMLButtonElement) {
    const panel = dialog.current;
    if (!panel || panel.open) return;
    button.focus({ preventScroll: true });
    const target = button.getBoundingClientRect();
    // The top layer keeps the choices outside the carousel's clipping area.
    panel.showModal();
    const center = target.left + target.width / 2;
    const left = Math.max(8, Math.min(center - 24, window.innerWidth - panel.offsetWidth - 8));
    const below = target.bottom + 10;
    const above = target.top - panel.offsetHeight - 10;
    const up = below + panel.offsetHeight > window.innerHeight - 8 && above > 8;
    panel.style.left = left + "px";
    panel.style.top = (up ? above : Math.max(8, Math.min(below, window.innerHeight - panel.offsetHeight - 8))) + "px";
    panel.style.setProperty("--pointer", Math.max(12, Math.min(center - left, panel.offsetWidth - 14)) + "px");
    panel.dataset.up = String(up);
    panel.querySelector("a")?.focus({ preventScroll: true });
    setOpen(true);
  }

  const label = "Escolher a conferência de imprensa de " + home + " ou " + away;
  return (
    <>
      <button className={styles.trigger} type="button" data-public-conference="choice"
        title={label} aria-label={label} aria-expanded={open} aria-haspopup="dialog"
        onClick={event => show(event.currentTarget)}>
        {trigger}
      </button>
      <dialog className={styles.choices} ref={dialog} aria-labelledby={titleId}
        onClose={() => setOpen(false)}
        onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
        <div className={styles.contents}>
          <div className={styles.heading}>
            <strong id={titleId}>Ler a conferência</strong>
            <button type="button" aria-label="Fechar" onClick={() => dialog.current?.close()}>×</button>
          </div>
          {choices.map(({ coach, club, href }) => (
            <a key={href} href={href} target="_blank" rel="noopener"
              aria-label={coach + ", " + club + " (abre num novo separador)"}
              onClick={() => dialog.current?.close()}>
              {coach}<small>{club}</small>
            </a>
          ))}
        </div>
      </dialog>
    </>
  );
}
