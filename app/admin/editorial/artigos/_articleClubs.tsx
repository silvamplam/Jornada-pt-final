"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createClubScope, type ClubIdentity } from "@/lib/public-club-scope";
import styles from "./_articleClubs.module.css";

type Club = ClubIdentity & { id: string; label: string; league: string; name: string };

function normalize(value: string) {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ").trim();
}

async function loadClubs(): Promise<Club[]> {
  const response = await fetch("/api/admin/editorial/artigos/clubes", { cache: "no-store" });
  if (!response.ok) throw new Error("Clubes indisponíveis");
  const { clubs } = await response.json() as { clubs: Club[] };
  if (!Array.isArray(clubs) || !clubs.length) throw new Error("Lista de clubes indisponível");
  return clubs;
}

export default function ArticleClubs({ initialClubIds }: { initialClubIds?: string[] | null }) {
  const field = useRef<HTMLInputElement>(null);
  const request = useRef<Promise<Club[]> | null>(null);
  // The saved IDs stay independent of the current list, even after relegation
  // or if the directory cannot be reached. Only an editorial action changes them.
  const [ids, setIds] = useState<string[] | null>(initialClubIds ?? null);
  const [clubs, setClubs] = useState<Club[]>([]);
  const [failed, setFailed] = useState(false);
  const [story, setStory] = useState({ title: "", label: "" });
  const [query, setQuery] = useState("");
  const [league, setLeague] = useState("");

  useEffect(() => {
    let active = true;
    request.current ??= loadClubs();
    request.current.then(list => { if (active) setClubs(list); }, () => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const form = field.current?.form;
    if (!form) return;
    const title = form.querySelector<HTMLInputElement>('[name="title"]');
    const label = form.querySelector<HTMLInputElement>('[name="label"]');
    function refresh() {
      setStory({ title: title?.value ?? "", label: label?.value ?? "" });
    }
    refresh();
    for (const input of [title, label]) {
      input?.addEventListener("input", refresh);
      input?.addEventListener("change", refresh);
    }
    return () => {
      for (const input of [title, label]) {
        input?.removeEventListener("input", refresh);
        input?.removeEventListener("change", refresh);
      }
    };
  }, []);

  const directory = useMemo(() => {
    const labels = new Map<string, number>();
    for (const club of clubs) labels.set(club.label, (labels.get(club.label) ?? 0) + 1);
    return clubs.map(club => ({
      ...club,
      text: [(labels.get(club.label) ?? 0) > 1 ? club.name : club.label || club.name, club.league]
        .filter(Boolean).join(" · "),
      search: normalize([club.name, club.label, club.public_name, club.short_name, club.code, club.slug].join(" ")),
      matches: createClubScope([club]),
    })).sort((a, b) => a.text.localeCompare(b.text, "pt-PT"));
  }, [clubs]);
  const leagues = useMemo(() => [...new Set(clubs.map(c => c.league).filter(Boolean))], [clubs]);
  const selected = new Set(ids ?? []);
  const suggestions = useMemo(() => directory.filter(club => club.matches(story)), [directory, story]);
  const terms = normalize(query).split(" ").filter(Boolean);
  const searching = Boolean(terms.length || league);
  const pending = suggestions.filter(c => !selected.has(c.id));
  const results = searching ? directory.filter(c => !selected.has(c.id) &&
    (!league || c.league === league) && terms.every(term => c.search.includes(term))) : [];

  function add(id: string) {
    setIds(previous => [...new Set([...(previous ?? []), id])]);
    setQuery("");
  }

  return (
    <fieldset className={`article-admin-full ${styles.panel}`}>
      <legend>Clubes da peça</legend>
      <input type="hidden" name="previous_club_ids" value={JSON.stringify(initialClubIds ?? null)} />
      <input ref={field} type="hidden" name="club_ids" value={JSON.stringify(ids)} />
      <div className={styles.row}>
        <button type="button" aria-pressed={ids === null} onClick={() => setIds(null)}>Automático</button>
        <button type="button" aria-pressed={ids?.length === 0} onClick={() => setIds([])}>Nenhum clube</button>
        <span role="status">{ids === null
          ? "O título e o antetítulo sugerem os clubes. Se escolher algum, só contam os que marcar."
          : ids.length === 0 ? "A peça fica sem associação a clubes."
          : ids.length === 1 ? "1 clube escolhido" : `${ids.length} clubes escolhidos`}</span>
      </div>
      {ids && ids.length > 0 && (
        <div className={styles.row} role="group" aria-label="Clubes escolhidos">
          {ids.map((id, index) => {
            const club = directory.find(c => c.id === id);
            const text = club?.text ?? (failed || clubs.length
              ? `Clube guardado · ${id.slice(-8)}` : `Clube ${index + 1}`);
            return (
              <button key={id} type="button" className={styles.chip} title={club?.name || id}
                aria-label={`Remover ${text}`}
                onClick={() => setIds(ids.filter(value => value !== id))}>
                {text} <span aria-hidden="true">×</span>
              </button>
            );
          })}
        </div>
      )}
      {!clubs.length ? (
        <span role="status">{failed
          ? "Não foi possível obter a lista de clubes. A escolha guardada mantém-se."
          : "A carregar clubes…"}</span>
      ) : (
        <>
          {!searching && ids?.length !== 0 && pending.length > 0 && (
            <div className={styles.row} role="group" aria-label="Sugestões de clubes">
              <strong>Sugestões</strong>
              {pending.map(c => (
                <button key={c.id} type="button" aria-label={`Adicionar ${c.text}`} title={c.name}
                  onClick={() => add(c.id)}>+ {c.text}</button>
              ))}
              {ids === null && pending.length > 1 && (
                <button type="button" onClick={() => setIds(pending.map(c => c.id))}>Confirmar todos</button>
              )}
            </div>
          )}
          <div className={styles.filters}>
            <label>
              <span>Procurar clube</span>
              <input type="search" autoComplete="off" placeholder="Nome ou sigla" value={query}
                onChange={event => setQuery(event.target.value)}
                onKeyDown={event => {
                  if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                  event.preventDefault();
                  if (results.length === 1) add(results[0].id);
                }} />
            </label>
            <label>
              <span>Filtrar por liga</span>
              <select value={league} onChange={event => setLeague(event.target.value)}>
                <option value="">Todas as ligas</option>
                {leagues.map(name => <option key={name}>{name}</option>)}
              </select>
            </label>
          </div>
          {searching && (
            <div className={styles.results} role="group" aria-label="Resultados da pesquisa">
              {results.map(c => (
                <button key={c.id} type="button" aria-label={`Adicionar ${c.text}`} title={c.name}
                  onClick={() => add(c.id)}>+ {c.text}</button>
              ))}
              {!results.length && <span role="status">Nenhum clube por adicionar nesta pesquisa.</span>}
            </div>
          )}
        </>
      )}
    </fieldset>
  );
}
