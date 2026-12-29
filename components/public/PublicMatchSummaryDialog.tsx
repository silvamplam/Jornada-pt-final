"use client";

import { useEffect, useId, useRef } from "react";

import styles from "./PublicMatchSummaryDialog.module.css";

type Props = {
  summary: { title: string; embedUrl: string };
  goal?: boolean;
  clip?: boolean;
  onClose: () => void;
};

export default function PublicMatchSummaryDialog({ summary, onClose, goal, clip }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const title = goal || clip ? summary.title : `Resumo de ${summary.title}`;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const trigger = document.activeElement;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) {
        trigger.focus({ preventScroll: true });
      }
    };
  }, []);

  return (
    <dialog
      aria-labelledby={headingId}
      className={styles.dialog}
      ref={dialogRef}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={styles.content}>
        <header className={styles.header}>
          <h2 className={styles.title} id={headingId}>{title}</h2>
          <button className={styles.close} type="button" onClick={onClose}>
            Fechar
          </button>
        </header>
        <iframe
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          className={styles.player}
          src={summary.embedUrl}
          title={title}
        />
      </div>
    </dialog>
  );
}
