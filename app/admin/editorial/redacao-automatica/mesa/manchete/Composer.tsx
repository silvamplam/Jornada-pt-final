"use client";

import { useState, type CSSProperties } from "react";
import { HEADLINE_FORMATS, headlineTone, type HeadlineFormat } from "@/lib/live-headline-fusion";
import { fusionMask, headlinePalette, headlineWash } from "@/components/public/headlinePalette";
import PublicOpeningTitle from "@/components/public/PublicOpeningTitle";
import PublicEditorialImage from "@/components/public/PublicEditorialImage";
import { editorialImageFramingProps } from "@/lib/editorial-image-framing";
import { publishHeadline } from "./actions";
import type { HeadlineDesk } from "./desk";
import s from "./headline.module.css";

export default function Composer({ desk }: { desk: HeadlineDesk }) {
  const [selected, select] = useState(desk.format);
  const [saved, save] = useState({ format: desk.format, revision: desk.stamp.revision });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const changed = selected !== saved.format;
  const { imageUrl, title } = desk.stamp;
  const paper = selected === "paper";
  const tone = headlineTone(desk.paperColor);
  const surface = paper ? "paper" : tone;

  function choose(value: HeadlineFormat) {
    select(value);
    setError("");
  }
  async function publish() {
    if (!changed || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await publishHeadline({ ...desk.stamp, revision: saved.revision }, selected);
      if ("error" in result) setError(result.error);
      else save({ format: selected, revision: result.revision });
    } catch {
      setError("A ligação foi interrompida. Confirma a publicação na viva.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <fieldset className={s.options} disabled={busy}>
      <legend>Formato da manchete</legend>
      {HEADLINE_FORMATS.map(value => {
        const onPaper = value === "paper";
        return <label key={value}>
          <input type="radio" name="aparencia" value={value}
            checked={selected === value} onChange={() => choose(value)} />
          <span className={s.choice}>
            <span className={s.swatch} style={{
              background: headlineWash(onPaper ? "paper" : tone),
              color: onPaper ? desk.paperColor ?? "#10151b" : "#fffdfa",
            }} aria-hidden="true">Aa</span>
            <span>{onPaper ? "Papel" : "Fusão"}<small>{onPaper ? "Cor no título" : "Cor no fundo"}</small></span>
          </span>
        </label>;
      })}
    </fieldset>
    <div className={s.caption}>
      <span>{changed ? "Pré-visualização" : "Na viva"} · {paper ? "Papel" : "Fusão"}</span>
      <span>Cor automática · {headlinePalette[tone].label}</span>
    </div>
    <article aria-label="Pré-visualização da manchete" className={s.preview} data-paper={paper}
      style={{ background: headlineWash(surface), "--mask": fusionMask } as CSSProperties}>
      <div className={s.copy}>
        <PublicOpeningTitle tag="h2" title={title} color={paper ? desk.paperColor : "#fffdfa"} />
        {desk.author && <small style={{ color: headlinePalette[surface].byline }}>{desk.author}</small>}
        {desk.subtitle && <p>{desk.subtitle}</p>}
      </div>
      <div className={s.photo}>
        <PublicEditorialImage src={imageUrl} imageSize="card" alt="" {...editorialImageFramingProps("wide")} />
      </div>
    </article>
    <div className={s.actions}>
      <div>
        <strong role="status">{busy ? "A publicar…" : "Na viva · " + (saved.format === "paper" ? "Papel" : "Fusão")}</strong>
        <p>A escolha vale só para esta notícia. Cada nova manchete começa em Papel.</p>
      </div>
      {changed && <button type="button" disabled={busy} onClick={() => choose(saved.format)}>Repor</button>}
      <button type="button" className={s.publish} disabled={busy || !changed} onClick={publish}>Publicar na viva</button>
    </div>
    {error && <p className={s.error} role="alert">{error} <a href="/admin/editorial/redacao-automatica/mesa/manchete">Atualizar página</a></p>}
  </>;
}
