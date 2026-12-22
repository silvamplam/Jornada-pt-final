"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import PublicWordmark from "@/components/public/PublicWordmark";
import {
  agendaView,
  frequentNames,
  media,
  occurrence,
  periods,
  type AgendaFilter,
  type AgendaSnapshot,
  type AgendaTopic,
  type Feed,
  type Medium,
  type View,
} from "@/lib/redacao-automatica/agenda/model";
import {
  groupIds,
  groupLabels,
  groupMembers,
  isOfficial,
  scopeMembers,
} from "@/lib/redacao-automatica/agenda/catalog";
import { CoverBoard } from "./CoverBoard";
import styles from "./agenda.module.css";

const endpoint = "/api/admin/editorial/redacao-automatica/mesa/agenda";
const titles = { current: "Atualidade", edits: "Atualizações", context: "Contexto", covers: "Capas" };
const defaults: AgendaFilter = { query: "", source: "", sector: "", order: "recent" };
const formats = {
  day: new Intl.DateTimeFormat("pt-PT", { timeZone: "Europe/Lisbon", day: "2-digit", month: "2-digit" }),
  time: new Intl.DateTimeFormat("pt-PT", {
    timeZone: "Europe/Lisbon",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }),
};
function time(date: string | number, day = false) {
  const d = new Date(date);
  return (day ? formats.day.format(d) + " · " : "") + formats.time.format(d).replace(":", "h");
}
function count(n: number, singular: string, plural: string) {
  return n + " " + (n === 1 ? singular : plural);
}
const feeds = (Object.keys(media) as Medium[]).filter((k): k is Feed => k !== "record");
type Action = "read" | "enable" | "pause" | "collect" | "record";
type Selection = Pick<AgendaSnapshot, "view" | "minutes" | "scope">;
const shortcuts = [
  ["", "Todos os meios"],
  ["portugal", "Portugal"],
  ["regional", "Regionais"],
  ["foreign", "Internacionais"],
  ["official", "Fontes oficiais"],
] as const;
function sourcesLabel(n: number, official: boolean) {
  return official ? count(n, "fonte", "fontes") : count(n, "meio", "meios");
}

export default function Agenda() {
  const [snapshot, setSnapshot] = useState<AgendaSnapshot>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const loading = useRef(false);
  const selection = useRef<Selection>({ view: "current", minutes: 60 });
  const load = useCallback(async (next: Selection, action: Action = "read") => {
    if (loading.current) return;
    loading.current = true;
    setPending(true);
    setError("");
    setMessage("");
    try {
      const params = new URLSearchParams({ view: next.view, minutes: String(next.minutes) });
      if (next.scope) params.set("scope", next.scope);
      const response = await fetch(endpoint + "?" + params, {
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(55000),
        ...(action === "read"
          ? {}
          : {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action }),
            }),
      });
      if (!response.ok) throw new Error();
      const { snapshot, busy, skipped } = await response.json();
      selection.current = next;
      setSnapshot(snapshot);
      if (busy) setMessage("Há uma recolha em curso. A lista mostra o último resultado guardado.");
      else if (action === "record" && skipped)
        setMessage("A consulta do Record está indisponível neste momento. Mantém-se a última leitura guardada.");
      else if (action === "record" && !snapshot.status.cover_record?.error)
        setMessage("Capa do Record consultada. A atualização é manual.");
      else if (action === "collect")
        setMessage("Consulta concluída. Cada canal respeita o seu intervalo de atualização.");
    } catch {
      setError(
        "A Agenda não respondeu. Verifica a sessão e tenta novamente. Os dados visíveis são da última consulta concluída.",
      );
    } finally {
      loading.current = false;
      setPending(false);
    }
  }, []);
  useEffect(() => {
    void load(selection.current);
  }, [load]);
  useEffect(() => {
    if (!snapshot || snapshot.view === "context") return;
    const refresh = () => {
      if (!document.hidden && Date.now() - Date.parse(snapshot.at) >= 60000) void load(selection.current);
    };
    const timer = setInterval(refresh, 300000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load, snapshot]);

  return (
    <>
      {error && (
        <div role="alert" className={styles.error}>
          {error} <button onClick={() => load(selection.current)}>Tentar de novo</button>
        </div>
      )}
      {snapshot ? (
        <AgendaBoard data={snapshot} load={load} pending={pending} message={message} />
      ) : (
        !error && (
          <p role="status" className={styles.note}>
            A abrir a atualidade…
          </p>
        )
      )}
    </>
  );
}

function Details({ topic, view }: { topic: AgendaTopic; view: View }) {
  return (
    <section className={styles.details}>
      <span className={styles.small}>{topic.sector}</span>
      <h2>{topic.label}</h2>
      <strong>
        {count(topic.items.length, "peça", "peças")} ·{" "}
        {sourcesLabel(topic.outlets, isOfficial(topic.items[0].source))}
      </strong>
      {topic.items.length > 1 && (
        <p>
          Primeira {time(topic.first, true)} · Última {time(topic.last, true)}
        </p>
      )}
      <h3>{view === "edits" ? "Alterações observadas" : "Publicações"}</h3>
      {topic.items.map((item) => (
        <article key={item.url}>
          <time>
            {time(occurrence(item, view))}
            <small>{formats.day.format(occurrence(item, view))}</small>
          </time>
          <div>
            <strong>{media[item.source]}</strong>
            <a href={item.url} target="_blank" rel="noopener noreferrer">
              {item.title}{" "}
              <svg
                aria-hidden="true"
                width="12"
                height="12"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
              >
                <path d="M6 3H3v10h10v-3M8 2h6v6M14 2 7 9" />
              </svg>
            </a>
            {item.previous && view === "edits" && <p>Título anterior · {item.previous}</p>}
            {view === "edits" && (
              <small>
                {item.published ? "Publicada em " + time(item.published, true) : "Sem hora de publicação"}
              </small>
            )}
            {view === "current" && item.revised && <small>Atualizada às {time(item.revised)}</small>}
            <small>Detetada em {time(item.first, true)}</small>
          </div>
        </article>
      ))}
    </section>
  );
}

type BoardProps = {
  data: AgendaSnapshot;
  load: (selection: Selection, action?: Action) => void;
  pending?: boolean;
  message?: string;
  offline?: boolean;
};

export function AgendaBoard({ data, load, pending = false, message, offline = false }: BoardProps) {
  const [filter, setFilter] = useState(defaults);
  const [selected, setSelected] = useState("");
  const [page, setPage] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const sources = useRef<HTMLDialogElement>(null);
  const rows = useRef<HTMLDivElement>(null);
  const { view, minutes, at, status } = data;
  const scope = filter.source || data.scope || "";
  const official = isOfficial(scope);
  const available = scopeMembers(scope);
  const active = feeds.filter((f) => available.includes(f) && (f !== "abola" || data.coversEnabled));
  const { topics, total, outlets, edits, since } = useMemo(() => agendaView(data, filter), [data, filter]);
  const names = useMemo(() => (!filter.query ? frequentNames(topics) : []), [topics, filter.query]);
  const max = Math.max(1, ...topics.map((t) => t.items.length));
  const pages = Math.ceil(topics.length / 10);
  const offset = Math.max(0, Math.min(page, pages - 1)) * 10;
  const visible = topics.slice(offset, offset + 10);
  const choice = visible.find((t) => t.items.some((x) => x.url === selected)) ?? visible[0];
  const failed = active.filter((f) => status[f]?.error);
  const good = active.filter((f) => status[f]?.okAt && !status[f]?.error);
  const late = active.filter((f) => status[f] && Date.parse(status[f]!.due) < Date.parse(at) - 6 * 60000);
  const context = view === "context";
  const covers = view === "covers";
  const multiple = official ? "em várias fontes" : "em vários meios";
  function change(patch: Partial<AgendaFilter>) {
    setFilter({ ...filter, ...patch });
    setPage(0);
    setSelected("");
  }
  function navigate(target: Selection) {
    setPage(0);
    setSelected("");
    load({ scope, ...target });
  }
  function switchView(target: View) {
    if (target === "covers" || covers) {
      change(defaults);
      navigate({ view: target, minutes, scope: "" });
    } else navigate({ view: target, minutes });
  }
  function choose(topic: AgendaTopic) {
    setSelected(topic.items[0].url);
    if (window.matchMedia("(max-width: 900px)").matches) dialog.current?.showModal();
  }
  function chooseScope(next: string) {
    if (pending || scope === next) return;
    if (offline) {
      change({ source: next });
      return;
    }
    navigate({ view, minutes, scope: next });
  }
  const action = (name: Action) => load({ view, minutes, scope: covers ? "" : scope }, name);
  const metric = (n: number, one: string, many: string) => (
    <div>
      <b>{n}</b>
      <span>{n === 1 ? one : many}</span>
    </div>
  );
  return (
    <main className={styles.shell} aria-busy={pending}>
      <header className={styles.header}>
        <div className={styles.wrap}>
          {offline ? (
            <strong>Mesa da Redação</strong>
          ) : (
            <a href="/admin/editorial/redacao-automatica/mesa">‹ Mesa da Redação</a>
          )}
          <button onClick={() => sources.current?.showModal()}>Fontes e critérios</button>
          <PublicWordmark className={styles.mark} />
        </div>
      </header>
      <div className={styles.wrap}>
        <section className={styles.intro}>
          <div>
            <div className={styles.stamp}>
              <span className={styles.badge}>
                {offline ? "Amostra" : data.enabled ? "Automática" : "Manual"}
              </span>
              {time(at, true)} · Lisboa
            </div>
            <h1>Agenda mediática</h1>
          </div>
          {!offline && (
            <div className={styles.buttons}>
              <button className={styles.btn} disabled={pending} onClick={() => sources.current?.showModal()}>
                Gerir recolha
              </button>
              <button className={styles.primary} disabled={pending} onClick={() => action("collect")}>
                {pending ? "A consultar…" : "Atualizar"}
              </button>
            </div>
          )}
        </section>
        <nav className={styles.tabs} aria-label="Tipo de consulta">
          {(Object.keys(titles) as View[]).filter(k=> k!=="covers" || data.coversEnabled).map((k) => (
            <button
              key={k}
              disabled={pending}
              aria-pressed={k === view}
              onClick={() => switchView(k)}
            >
              {titles[k]}
            </button>
          ))}
        </nav>
        {covers ? (
          <>
            {message && <p role="status" className={styles.note}>{message}</p>}
            <CoverBoard data={data} busy={pending} consultRecord={offline ? undefined : () => action("record")} time={time} />
          </>
        ) : (
          <>
        <nav className={styles.scopes} aria-label="Cobertura">
          {shortcuts.map(([id, label]) => (
            <button
              type="button"
              key={id}
              aria-pressed={scope === id}
              disabled={pending}
              onClick={() => chooseScope(id)}
            >
              {label}
            </button>
          ))}
        </nav>
        <section className={styles.stats}>
          <div className={styles.numbers} aria-live="polite">
            {metric(topics.length, "tema", "temas")}
            {metric(total, "peça", "peças")}
            {official ? metric(outlets, "fonte", "fontes") : metric(outlets, "meio", "meios")}
            {view === "current"
              ? metric(edits, "com alteração", "com alterações")
              : metric(topics.filter((t) => t.outlets > 1).length, multiple, multiple)}
          </div>
          <div className={styles.period} aria-label={context ? "Excluir as últimas horas" : "Período"}>
            {context && <small>Excluir</small>}
            {periods.map((n) => (
              <button
                key={n}
                disabled={pending}
                aria-pressed={n === minutes}
                onClick={() => navigate({ view, minutes: n })}
              >
                {n < 60 ? n + " min" : n / 60 + " h"}
              </button>
            ))}
          </div>
        </section>
        <div className={styles.caption}>
          <span>
            {context
              ? "Peças das últimas 48 horas publicadas antes de " + time(since, true) + "."
              : view === "edits"
                ? "Peças anteriores com alterações desde " + time(since, true) + "."
                : "Publicadas das " + time(since) + " às " + time(at) + "."}
          </span>
          <button onClick={() => sources.current?.showModal()}>
            {active.length ? good.length + "/" + active.length + " canais automáticos" : "Recolha manual"} ·
            Fontes
          </button>
        </div>
        {official && (
          <p className={styles.note}>
            Os comunicados e notícias das instituições ficam fora da contagem de meios.
          </p>
        )}
        {message && (
          <p role="status" className={styles.note}>
            {message}
          </p>
        )}
        {failed.length > 0 && (
          <p role="status" className={styles.warning}>
            Cobertura parcial. Falhou a última consulta a {failed.map((f) => media[f]).join(", ")}.
          </p>
        )}
        {!offline && late.length > 0 && (
          <p role="status" className={styles.warning}>
            Dados por atualizar em {late.map((f) => media[f]).join(", ")}.
          </p>
        )}
        {data.truncated && (
          <p className={styles.warning}>
            A consulta atingiu o limite de 600 peças. Seleciona um grupo ou uma fonte para consultar o
            respetivo período.
          </p>
        )}
        {names.length > 0 && (
          <div className={styles.names}>
            <strong>Em comum</strong>
            {names.map((t) => (
              <button
                key={t.name}
                onClick={() => change({ query: t.name })}
                title={count(t.count, "peça", "peças") + " · " + sourcesLabel(t.outlets, official)}
              >
                {t.name} <b>{t.count}</b>
              </button>
            ))}
          </div>
        )}
        <div className={styles.filters}>
          <input
            type="search"
            aria-label="Pesquisar títulos"
            placeholder="Pesquisar nomes, clubes ou assuntos"
            value={filter.query}
            onChange={(e) => change({ query: e.target.value })}
          />
          <select
            aria-label="Setor"
            value={filter.sector}
            onChange={(e) => change({ sector: e.target.value })}
          >
            <option value="">Todos os setores</option>
            {["Futebol português", "Futebol internacional", "Modalidades", "Outros"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <select
            aria-label="Meio"
            disabled={pending}
            value={scope}
            onChange={(e) => chooseScope(e.target.value)}
          >
            <option value="">Todos os meios</option>
            <option value="portugal">Portugal</option>
            {groupIds.map((id) => (
              <optgroup key={id} label={groupLabels[id]}>
                <option value={id}>
                  {groupLabels[id]} ({groupMembers(id).length})
                </option>
                {groupMembers(id).map((code) => (
                  <option key={code} value={code}>
                    {media[code]}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <select
            aria-label="Ordem"
            value={filter.order}
            onChange={(e) => change({ order: e.target.value as AgendaFilter["order"] })}
          >
            <option value="recent">Mais recentes</option>
            <option value="mentions">Mais peças</option>
            <option value="outlets">{official ? "Mais fontes" : "Mais meios"}</option>
            <option value="single">{official ? "Só uma fonte" : "Só um meio"}</option>
          </select>
        </div>
        <div className={styles.caption}>
          <span>Os agrupamentos são sugestões. Uma menção já conta.</span>
          <button
            disabled={pending}
            onClick={() => {
              change(defaults);
              chooseScope("");
            }}
          >
            Limpar filtros
          </button>
        </div>
        <div ref={rows} className={styles.layout}>
          <section>
            <div className={styles.head}>
              <span>Tema</span>
              <span>Peças</span>
              <span>{official ? "Fontes" : "Meios"}</span>
              <span>Última</span>
            </div>
            {visible.map((t) => (
              <button
                type="button"
                className={styles.row}
                key={t.items[0].url}
                aria-pressed={choice === t}
                onClick={() => choose(t)}
              >
                <span>
                  <small>{t.sector}</small>
                  {t.label}
                </span>
                <span>
                  <i style={{ width: Math.round((t.items.length / max) * 54) + "px" }} />
                  {t.items.length}
                </span>
                <span>{t.outlets}</span>
                <time>
                  {time(t.last)}
                  {formats.day.format(t.last) !== formats.day.format(Date.parse(at)) && (
                    <small>{formats.day.format(t.last)}</small>
                  )}
                </time>
              </button>
            ))}
            {!choice && (
              <div className={styles.empty}>
                <h2>
                  {view === "edits"
                    ? "Sem atualizações de peças anteriores"
                    : "Sem publicações nesta seleção"}
                </h2>
                <p>
                  {!Object.keys(status).length
                    ? "Ainda não houve recolhas. Usa Atualizar para a primeira consulta."
                    : "Podes mudar o período ou limpar os filtros."}
                </p>
              </div>
            )}
            {pages > 1 && (
              <div className={styles.pager}>
                <span>
                  {offset + 1}–{offset + visible.length} de {topics.length} temas
                </span>
                {[-1, 1].map((n) => (
                  <button
                    className={styles.btn}
                    key={n}
                    disabled={n === -1 ? offset === 0 : offset + 10 >= topics.length}
                    onClick={() => {
                      setPage(offset / 10 + n);
                      setSelected("");
                      rows.current?.scrollIntoView({ block: "start" });
                    }}
                  >
                    {n === 1 ? "Seguinte ›" : "‹ Anterior"}
                  </button>
                ))}
              </div>
            )}
          </section>
          {choice && (
            <aside>
              <Details topic={choice} view={view} />
            </aside>
          )}
        </div>
          </>
        )}
        <footer>
          {offline
            ? "Amostra fixa. Cada ligação abre a publicação original."
            : "A leitura da Agenda não publica notícias nem altera a seleção editorial."}
        </footer>
      </div>
      <dialog className={styles.dialog} ref={dialog} aria-label="Publicações do tema">
        <button className={styles.close} onClick={() => dialog.current?.close()} aria-label="Fechar tema">
          ×
        </button>
        {choice && <Details topic={choice} view={view} />}
      </dialog>
      <dialog className={styles.dialog} ref={sources} aria-label="Fontes e critérios">
        <button className={styles.close} onClick={() => sources.current?.close()} aria-label="Fechar fontes">
          ×
        </button>
        <section className={styles.sources}>
          <h2>Fontes e critérios</h2>
          {!offline && (
            <>
              <p>
                O agendador consulta os canais em intervalos de 5 a 60 minutos, mesmo com a Mesa fechada.
                Atualizar respeita o intervalo de cada canal.
              </p>
              <button
                className={styles.primary}
                disabled={pending}
                onClick={() => {
                  sources.current?.close();
                  action(data.enabled ? "pause" : "enable");
                }}
              >
                {data.enabled ? "Pausar recolha automática" : "Ativar recolha automática"}
              </button>
            </>
          )}
          <h3>Última leitura bem-sucedida</h3>
          <p>
            {scopeMembers("").length} meios configurados e {scopeMembers("official").length} fontes oficiais.
            Uma leitura pode não trazer notícias novas.
          </p>
          {groupIds.map((id) => (
            <details
              key={id}
              className={styles.group}
              open={groupMembers(id).some((code) => failed.includes(code as Feed))}
            >
              <summary>
                {groupLabels[id]} · {groupMembers(id).length}
              </summary>
              {groupMembers(id).map((code) => {
                if (code === "record" || (code === "abola" && !data.coversEnabled))
                  return (
                    <div key={code}>
                      <strong>{media[code]}</strong>
                      <span>Manual</span>
                    </div>
                  );
                const health = status[code];
                return (
                  <div key={code}>
                    <strong>{media[code]}</strong>
                    <span>{health?.okAt ? time(health.okAt, true) : "Sem leitura"}</span>
                    {health?.error && <small>Falha · {health.error}</small>}
                  </div>
                );
              })}
            </details>
          ))}
          <p>
            {offline
              ? "Amostra de leituras guardadas."
              : data.coversEnabled
                ? "A Agenda lê o mapa XML de A BOLA e o RSS do Maisfutebol. A importação de artigos de A BOLA e do Record na Mesa continua manual. A consulta de capas não importa artigos."
                : "A BOLA e Record entram através das peças já recolhidas manualmente na Mesa."}
          </p>
          <h3>O que entra em cada contagem</h3>
          <p>
            As fontes oficiais têm uma consulta própria. Nos canais generalistas procuramos notícias de
            desporto. Filtramos anúncios, passatempos, apostas e chamadas sem informação.
          </p>
          <p>
            A Atualidade exige hora de publicação dentro do período escolhido. Cada endereço de um meio conta
            uma vez. Uma revisão ou repetição do mesmo título no mesmo meio conta uma única vez.
          </p>
          <p>
            Atualizações reúne alterações a títulos, versões ou horas de modificação de peças anteriores. Uma
            alteração pode ser uma correção de forma. O RSS pode omitir alterações no corpo da notícia. O
            Contexto usa a data de publicação e exclui a janela da Atualidade.
          </p>
          <p>
            Os temas agrupam títulos por equipas e palavras partilhadas. Vários meios podem citar a mesma
            origem. A pesquisa procura palavras completas. Os setores são estimados a partir dos títulos.
          </p>
        </section>
      </dialog>
    </main>
  );
}
