"use client";

import { useState } from "react";
import styles from "./_matchConference.module.css";

const dateTime = new Intl.DateTimeFormat("pt-PT", {
  timeZone: "Europe/Lisbon", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
});

type Fixture = {
  round: number; kickoff: string | null;
  id: string; home: string; away: string; homeTaken: boolean; awayTaken: boolean;
  coachHome: string; coachAway: string; revision: string | null;
};

const url = "/api/admin/editorial/artigos/conferencias";
const messages: Record<string, string> = {
  invalid: "Confirma a jornada, a publicação, a fotografia e o nome do treinador.",
  closed: "O jogo já não admite ligações de antevisão.",
  occupied: "Já existe uma peça para esse treinador. Revê a ligação anterior.",
  changed: "Outro editor alterou esta ligação. Volta a consultar os jogos.",
  unavailable: "Não foi possível confirmar a ligação. Consulta os jogos antes de repetir.",
};

export default function MatchConferenceEditor({ article, day }: { article: string; day: string }) {
  const [fixtures, setFixtures] = useState<Fixture[]>([]);
  const [selection, setSelection] = useState("");
  const [home, setHome] = useState("");
  const [away, setAway] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const current = fixtures.find(f => f.revision);
  const game = fixtures.find(f => f.id === selection);

  function choose(f?: Fixture) {
    setSelection(f?.id ?? "");
    setHome(f?.coachHome ?? "");
    setAway(f?.coachAway ?? "");
    setMessage("");
  }

  async function load() {
    setBusy(true);
    try {
      const res = await fetch(url + "?day=" + encodeURIComponent(day) + "&article=" + encodeURIComponent(article), { cache: "no-store" });
      if (!res.ok) throw new Error();
      const items: Fixture[] = await res.json();
      if (!Array.isArray(items)) throw new Error();
      setFixtures(items);
      choose(items.find(f => f.revision));
      if (!items.length) setMessage("Sem jogos disponíveis nesta jornada ou nos próximos sete dias.");
    } catch { setMessage("Não foi possível carregar os jogos."); }
    finally { setBusy(false); }
  }

  async function save(remove: boolean) {
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch(url, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ day, article, match: remove ? null : selection, revision: current?.revision ?? null,
          home: remove ? "" : home, away: remove ? "" : away }),
      });
      const result = await res.json();
      if (!res.ok) { setMessage(messages[result.error] ?? messages.unavailable); return; }
      const updated = fixtures.map(f => f.id === selection && !remove
        ? { ...f, coachHome: home.trim(), coachAway: away.trim(), revision: result.revision }
        : { ...f, coachHome: "", coachAway: "", revision: null });
      setFixtures(updated);
      choose(updated.find(f => f.revision));
      setMessage(remove ? "Ligação retirada. A peça continua publicada." : "Conferência ligada à barra.");
    } catch { setMessage(messages.unavailable); }
    finally { setBusy(false); }
  }

  return (
    <details className={styles.box} onToggle={e => { if (e.currentTarget.open && !fixtures.length && !busy) void load(); }}>
      <summary>CI · Conferência de imprensa na barra</summary>
      <p>Escolhe o jogo da jornada da peça ou dos próximos sete dias, mesmo que seja de outra jornada. Publica uma peça por conferência e preenche apenas o nome do respetivo treinador. Com duas peças, o microfone permite escolher o treinador. O microfone fica disponível até ao apito final, incluindo o intervalo e os descontos.</p>
      <form onSubmit={e => { e.preventDefault(); if (!busy && game && (home.trim() || away.trim())) void save(false); }}>
        <fieldset disabled={busy}>
          {fixtures.length ? (
            <label>Jogo
              <select value={selection} onChange={e => choose(fixtures.find(f => f.id === e.target.value))}>
                <option value="">Escolher jogo</option>
                {fixtures.map(f => <option key={f.id} value={f.id}>
                  J{f.round} · {f.home} × {f.away}{f.kickoff ? " · " + dateTime.format(new Date(f.kickoff)) : ""}{f.revision ? " · ligado" : ""}
                </option>)}
              </select>
            </label>
          ) : null}
          {game ? (
            <div className={styles.names}>
              <label>{game.home}
                <input value={home} disabled={game.homeTaken} maxLength={80}
                  placeholder={game.homeTaken ? "Já tem outra peça" : "Treinador"} onChange={e => setHome(e.target.value)} />
              </label>
              <label>{game.away}
                <input value={away} disabled={game.awayTaken} maxLength={80}
                  placeholder={game.awayTaken ? "Já tem outra peça" : "Treinador"} onChange={e => setAway(e.target.value)} />
              </label>
            </div>
          ) : null}
          <div className={styles.actions}>
            <button type="submit" disabled={!game || !(home.trim() || away.trim())}>{current ? "Atualizar ligação" : "Ligar à barra"}</button>
            {current && current === game ? <button type="button" onClick={() => void save(true)}>Retirar ligação</button> : null}
            <button type="button" onClick={() => void load()}>Consultar jogos</button>
          </div>
        </fieldset>
        <div role="status">{busy ? "Aguarda…" : message}</div>
      </form>
    </details>
  );
}
