"use client";

import { useState } from "react";
import type { Highlights } from "./desk";
import { orderedOpening, validFive } from "@/lib/live-opening-picks";
import { publishHighlights } from "./actions";
import ui from "../direita/right.module.css";
import s from "./editor.module.css";

function normal(text: string) {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

export default function Editor({ desk }: { desk: Highlights }) {
  const [stored, setStored] = useState({ ids: desk.slots, revision: desk.revision });
  const [ids, setIds] = useState(desk.slots);
  const [target, setTarget] = useState(Math.max(0, desk.slots.indexOf("")));
  const [query, setQuery] = useState("");
  const [goals, setGoals] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const byId = new Map(desk.choices.map(row => [row.id, row]));
  const selected = ids.flatMap(id => byId.get(id) ?? []);
  const available = desk.choices.filter(row => !ids.includes(row.id) &&
    normal([row.title, row.label, row.zone].join(" ")).includes(normal(query.trim())));
  const changed = ids.some((id, i) => id !== stored.ids[i]);
  const complete = validFive(ids) && orderedOpening(selected, []).length === 5;
  const count = ids.filter(Boolean).length;

  function edit(next: string[], position: number) {
    setIds(next);
    setTarget(position);
    setMessage("");
    setError("");
  }
  function replace(id: string) {
    const next = ids.slice();
    next[target] = id;
    edit(next, next.includes("") ? next.indexOf("") : Math.min(target + 1, 4));
    setQuery("");
  }
  function move(i: number, j: number) {
    const next = ids.slice();
    [next[i], next[j]] = [next[j], next[i]];
    edit(next, j);
  }
  async function publish() {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const result = await publishHighlights(desk.matchdayId, stored.revision, ids);
      if ("error" in result) return setError(result.error);
      setStored({ revision: result.revision, ids });
      setMessage("Os cinco destaques foram publicados na viva.");
    } catch {
      setError("A ligação foi interrompida. Confirma a viva antes de voltares a publicar.");
    } finally { setBusy(false); }
  }

  return <section className={s.editor}>
    <header className={s.head}>
      <div><small>{desk.label} · Abertura</small><h1>Cinco destaques</h1></div>
      <div className={s.actions}>
        <button disabled={busy || !changed} onClick={() => edit(stored.ids, Math.max(0, stored.ids.indexOf("")))}>Repor</button>
        <button className={ui.primary} onClick={publish} disabled={busy || !complete || (!!stored.revision && !changed)}>
          {busy ? "A publicar…" : "Publicar os cinco"}
        </button>
      </div>
    </header>
    <div role="status" className={s.status}>
      {error ? <strong>{error}</strong> : message ||
        (count === 5 && !complete ? "Há títulos repetidos. Substitui uma das chamadas." :
        changed ? "Tens alterações por publicar." :
        !stored.revision ? "Proposta inicial a partir da abertura. A ordem só fica fixa quando publicares." :
        count < 5 ? "Há escolhas indisponíveis. Preenche as posições em falta para voltares a publicar." :
        "Ordem publicada. Os golos ocupam temporariamente os primeiros lugares.")}
    </div>
    <div className={s.columns}>
      <div>
        <h2>Ordem editorial <small>{count} de 5</small></h2>
        <p>Seleciona uma posição para trocar a notícia ou usa as setas para mudar a ordem.</p>
        <ol className={s.list}>
          {ids.map((id, i) => {
            const row = byId.get(id);
            return <li key={i} data-active={target === i}>
              <button type="button" className={s.position} aria-pressed={i === target}
                disabled={busy} onClick={() => setTarget(i)}>
                <span>{i + 1}</span>
                <span>{row && <small><time>{row.time}</time> {row.label}</small>}
                  {row?.title || "Escolher notícia"}
                  {!!goals && row && <em>{i + goals > 4 ? "Em espera" : "Na posição " + (i + goals + 1)}</em>}
                </span>
              </button>
              <div className={s.actions}>
                <button aria-label={"Subir posição " + (i + 1)} disabled={busy || !row || !i} onClick={() => move(i, i - 1)}>↑</button>
                <button aria-label={"Descer posição " + (i + 1)} disabled={busy || !row || i === 4} onClick={() => move(i, i + 1)}>↓</button>
                <button aria-label={"Retirar posição " + (i + 1)} disabled={busy || !row} onClick={() => edit(ids.map((x,j)=>j===i ? "" : x),i)}>×</button>
              </div>
            </li>;
          })}
        </ol>
        <label className={s.sim}>Simular golos
          <select value={goals} onChange={event => setGoals(Number(event.target.value))}>
            {[0,1,2,3,4,5].map(n => <option value={n} key={n}>{n}</option>)}
          </select>
        </label>
        <p>A simulação só é visível aqui. Quando os vídeos saem, as notícias regressam pela ordem escolhida.</p>
      </div>
      <div>
        <h2>Escolher para a posição {target + 1} <small>{available.length} disponíveis</small></h2>
        <p>As peças de outras zonas podem entrar aqui. As que já estão na abertura ficam de fora.</p>
        <input type="search" aria-label="Pesquisar notícias" placeholder="Pesquisar por título, secção ou zona" value={query} onChange={event=>setQuery(event.target.value)} />
        <div className={s.pool}>
          {available.map(row => <button key={row.id} disabled={busy} onClick={() => replace(row.id)}>
            <span><small><time>{row.time}</time> {row.label} {row.zone && " · " + row.zone}</small>{row.title}</span>
            <span aria-hidden="true">+</span>
          </button>)}
          {!available.length && <p>Não há notícias para esta pesquisa.</p>}
        </div>
      </div>
    </div>
  </section>;
}
