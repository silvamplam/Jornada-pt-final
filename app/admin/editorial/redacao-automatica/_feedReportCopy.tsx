"use client";

import { useState } from "react";
import styles from "./feed-report.module.css";

export default function FeedReportCopy({ text }: { text: string }) {
  const [state, setState] = useState<"ready" | "copied" | "manual">("ready");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("manual");
    }
  }
  return <div className={styles.copy}>
    <button type="button" onClick={copy}>Copiar relatório</button>
    <span role="status">{state === "copied" ? "Copiado" : null}</span>
    {state === "manual" && <label>Seleciona e copia o texto
      <textarea readOnly value={text} onFocus={(event) => event.target.select()} />
    </label>}
  </div>;
}
