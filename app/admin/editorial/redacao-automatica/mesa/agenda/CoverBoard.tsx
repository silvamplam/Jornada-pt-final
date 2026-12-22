import { groupAgenda, media, type AgendaSnapshot } from "@/lib/redacao-automatica/agenda/model";
import type { Cover, Placement } from "@/lib/redacao-automatica/agenda/covers";
import styles from "./agenda.module.css";

type Props = {
  data: AgendaSnapshot;
  busy: boolean;
  consultRecord?: () => void;
  time: (value: string | number, day?: boolean) => string;
};

const papers: Cover[] = ["abola", "zerozero", "record"];

function commonTopics(items: Placement[]) {
  // For grouping only. Never use detection time as a publication date.
  const signals = items
    .filter((p) => p.published)
    .map((p) => ({
      source: p.source,
      title: p.title,
      url: p.url,
      published: p.published,
      first: p.since,
      revised: null,
      previous: null,
    }));
  return groupAgenda(signals, 0, "current").filter((topic) => topic.outlets > 1);
}

export function CoverBoard({ data, busy, consultRecord, time }: Props) {
  const at = Date.parse(data.at);
  const items = data.placements ?? [];
  const isStale = (source: Cover) => {
    const health = data.status[`cover_${source}`];
    return !health?.okAt || !!health.error || at - Date.parse(health.okAt) > 30 * 60000;
  };
  const shared = commonTopics(items.filter((p) => !p.ended && !isStale(p.source)));
  return (
    <section aria-label="Capas dos jornais">
      <div className={styles.caption}>
        <span>
          Ordem dos destaques na última leitura de cada capa. Uma mudança de posição mantém a data de
          publicação.
        </span>
      </div>
      {shared.length > 0 && (
        <div className={styles.shared}>
          <strong>Temas em comum nas capas · sugestões</strong>
          {shared.map((topic) => (
            <p key={topic.items[0].url}>
              {topic.label} · {[...new Set(topic.items.map((x) => media[x.source]))].join(" e ")}
            </p>
          ))}
        </div>
      )}
      <div className={styles.covers}>
        {papers.map((source) => {
          const health = data.status[`cover_${source}`];
          const list = items.filter((p) => p.source === source);
          const slots = list.filter((p) => !p.ended).sort((a, b) => a.rank - b.rank);
          const earlier = list
            .filter((p) => p.ended)
            .sort((a, b) => Date.parse(b.ended!) - Date.parse(a.ended!));
          const blocked = health && Date.parse(health.due) > at + 10000;
          return (
            <section className={styles.cover} key={source}>
              <header>
                <h2>{media[source]}</h2>
                <p>
                  {health?.okAt ? "Leitura de " + time(health.okAt, true) : "Sem leitura"}
                  {source === "record" && " · Manual"}
                </p>
              </header>
              {health?.error ? (
                <p className={styles.warning} role="status">
                  Falhou a leitura das {time(health.checked, true)}.{" "}
                  {slots.length > 0 && "Mantém-se a última capa confirmada."}
                </p>
              ) : (
                slots.length > 0 &&
                isStale(source) && <p className={styles.warning}>Leitura com mais de 30 minutos.</p>
              )}
              {!slots.length && (
                <p className={styles.coverHint}>
                  {source === "record"
                    ? "A capa do Record só é consultada a pedido."
                    : "Aguarda a primeira leitura da capa."}
                </p>
              )}
              <ol>
                {slots.map((p) => (
                  <li key={p.id} value={p.rank}>
                    <span className={styles.position}>{p.rank}</span>
                    <div>
                      <span className={styles.movement}>
                        {p.rank === 1 ? "Manchete" : "Destaque"}
                        {p.from && (
                          <b data-up={p.from > p.rank}>
                            {" "}
                            · {p.from > p.rank ? "Subiu" : "Desceu"} de {p.from}.º para {p.rank}.º às{" "}
                            {time(p.started)}
                          </b>
                        )}
                      </span>
                      <a href={p.url} target="_blank" rel="noopener noreferrer">
                        {p.title}
                      </a>
                      <small>
                        {p.published
                          ? "Publicação " + time(p.published, true)
                          : "Publicação sem hora confirmada"}
                      </small>
                      <small>Na capa desde a leitura de {time(p.since, true)}</small>
                    </div>
                  </li>
                ))}
              </ol>
              {source === "record" && consultRecord && (
                <div className={styles.manual}>
                  <button
                    type="button"
                    className={styles.btn}
                    disabled={busy || blocked}
                    onClick={consultRecord}
                  >
                    Consultar capa do Record
                  </button>
                  {blocked && <small>Nova consulta a partir das {time(health.due)}.</small>}
                </div>
              )}
              {earlier.length > 0 && (
                <details className={styles.movements}>
                  <summary>Posições anteriores · últimas 24 h</summary>
                  {earlier.map((p) => (
                    <p key={p.id + p.started}>
                      <b>
                        {p.rank}.º · {time(p.started, true)} a {time(p.ended!, true)}
                      </b>
                      <a href={p.url} target="_blank" rel="noopener noreferrer">
                        {p.title}
                      </a>
                    </p>
                  ))}
                </details>
              )}
            </section>
          );
        })}
      </div>
      <p className={styles.coverHint}>
        A posição corresponde à ordem observada no bloco principal de cada jornal. Os intervalos entre
        leituras são estimativas. As capas podem incluir peças antigas e não entram nas contagens da
        Atualidade.
      </p>
    </section>
  );
}
